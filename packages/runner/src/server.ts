import { createReadStream, existsSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { MODES, type Adapter, type Mode } from "./adapter";
import { toAgUi, type AgUiFrame } from "./agui";
import { shotPath } from "./capture";
import { REPLAY_ID, isHarnessId, type HarnessCard } from "./harness";
import { Runner, type LogEntry } from "./runner";

export type AdapterFactory = () => Adapter;

const Start = z.object({ agent: z.string().min(1), mode: z.enum(MODES).optional() });
const Prompt = z.object({
  text: z.string().min(1).max(20000),
  images: z
    .array(z.object({ mimeType: z.string().regex(/^image\/(png|jpeg|gif|webp)$/), data: z.string().regex(/^[A-Za-z0-9+/=]+$/).max(2_800_000) }))
    .max(8)
    .default([]),
});
const Answer = z.object({ requestId: z.string().min(1), allow: z.boolean() });
const ModeBody = z.object({ mode: z.enum(MODES) });

// Room for a handoff plus up to eight board pictures.
const BODY_LIMIT = 24 * 1024 * 1024;

async function readJson(request: IncomingMessage): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += buffer.length;
    if (size > BODY_LIMIT) throw new Error("body too large");
    chunks.push(buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

export type RunnerRoutes = {
  handle(request: IncomingMessage, response: ServerResponse, path: string): Promise<boolean>;
  close(): Promise<void>;
  readonly runner: Runner | undefined;
};

export type RunnerCatalog = { harnesses?: () => Promise<readonly HarnessCard[]>; idleMs?: number };

const IDLE_MS = 10 * 60 * 1000;

export function listedAgents(names: readonly string[]): string[] {
  const listed = names.filter((name) => !isHarnessId(name) && name !== REPLAY_ID);
  const grokAt = listed.indexOf("grok");
  if (grokAt <= 0) return listed;
  return ["grok", ...listed.slice(0, grokAt), ...listed.slice(grokAt + 1)];
}

export function createRunnerRoutes(agents: Record<string, AdapterFactory>, log: (entry: LogEntry) => void = () => {}, catalog: RunnerCatalog = {}): RunnerRoutes {
  let runner: Runner | undefined;
  let agent: string | undefined;
  let threadId = "";
  let threads = 0;
  let idle: ReturnType<typeof setTimeout> | undefined;
  const idleMs = catalog.idleMs ?? IDLE_MS;
  const streams = new Set<ServerResponse>();

  function clearIdle(): void {
    if (!idle) return;
    clearTimeout(idle);
    idle = undefined;
  }

  function armIdle(current: Runner): void {
    clearIdle();
    idle = setTimeout(() => {
      void (async () => {
        if (runner !== current || current.session.status !== "finished" || !current.continues()) return;
        await current.stop();
        current.noteIdle();
        broadcast(stateFrame());
      })();
    }, idleMs);
  }

  function frameOf(payload: AgUiFrame): string {
    return `data: ${JSON.stringify(payload)}\n\n`;
  }

  function broadcast(...payloads: AgUiFrame[]): void {
    for (const payload of payloads) {
      const frame = frameOf(payload);
      for (const stream of streams) stream.write(frame);
    }
  }

  function state(): Record<string, unknown> {
    return runner
      ? { threadId, agent, label: runner.label, session: { ...runner.session, turns: runner.turns, thread: runner.follow() }, rejected: runner.rejected }
      : {};
  }

  // The stream carries AG-UI events. STATE_SNAPSHOT is the catch-up frame: sent on connect and after each event.
  function stateFrame(): AgUiFrame {
    return { type: "STATE_SNAPSHOT", snapshot: state() };
  }

  function snapshot() {
    return { type: "SNAPSHOT", ...state() };
  }

  async function post(path: string, body: unknown): Promise<[number, unknown]> {
    if (path === "/runner/start") {
      const input = Start.safeParse(body);
      if (!input.success) return [400, { error: "agent is required" }];
      const factory = agents[input.data.agent];
      if (!factory) return [404, { error: `No agent named ${input.data.agent}`, agents: Object.keys(agents) }];
      clearIdle();
      await runner?.stop();
      const next = new Runner(factory(), { mode: input.data.mode as Mode | undefined, log });
      const thread = `${input.data.agent}-${++threads}`;
      next.subscribe((event) => {
        if (runner !== next) return;
        if (event.type === "RUN_STARTED") clearIdle();
        broadcast(...toAgUi(event, thread), stateFrame());
        if (event.type === "RUN_FINISHED" && next.session.status === "finished" && next.continues()) armIdle(next);
      });
      runner = next;
      threadId = thread;
      agent = input.data.agent;
      try {
        await next.start();
      } catch (error) {
        if (runner === next) {
          runner = undefined;
          agent = undefined;
        }
        await next.stop();
        broadcast(stateFrame());
        return [502, { error: error instanceof Error ? error.message : "The agent did not start" }];
      }
      if (runner !== next) return [409, { error: "Another start replaced this one." }];
      broadcast(stateFrame());
      return [200, snapshot()];
    }
    if (path === "/runner/clear") {
      clearIdle();
      await runner?.stop();
      runner = undefined;
      agent = undefined;
      broadcast(stateFrame());
      return [200, snapshot()];
    }
    if (!runner) return [409, { error: "Start a session first" }];
    if (path === "/runner/prompt") {
      const input = Prompt.safeParse(body);
      if (!input.success) return [400, { error: "text is required" }];
      if (runner.session.status === "running") return [409, { error: "The agent is still working. Wait for it, or stop it." }];
      if (runner.session.status !== "idle") {
        if (runner.session.status === "finished" && runner.continues()) {
          runner.archive();
          clearIdle();
          broadcast(stateFrame());
        } else if (runner.follow() === "closed") {
          return [409, { error: "session ended, start new" }];
        } else {
          return [409, { error: "This run has ended. Run it again to send more." }];
        }
      }
      void runner.prompt(input.data.text, input.data.images).catch((error: unknown) => log({ level: "warn", msg: "prompt failed", detail: String(error) }));
      return [202, { ok: true }];
    }
    if (path === "/runner/answer") {
      const input = Answer.safeParse(body);
      if (!input.success) return [400, { error: "requestId and allow are required" }];
      return runner.answer(input.data.requestId, input.data.allow) ? [200, { ok: true }] : [409, { error: "No pending request with that id" }];
    }
    if (path === "/runner/mode") {
      const input = ModeBody.safeParse(body);
      if (!input.success) return [400, { error: "mode is required" }];
      if (runner.session.status !== "idle") return [409, { error: "Choose the mode before sending the handoff." }];
      const ok = runner.mode(input.data.mode);
      broadcast(stateFrame());
      return ok ? [200, snapshot()] : [409, { error: "This agent cannot enforce that mode", offered: runner.session.offered }];
    }
    if (path === "/runner/stop") {
      await runner.stop();
      return [200, snapshot()];
    }
    return [404, { error: "Unknown runner route" }];
  }

  return {
    get runner() {
      return runner;
    },
    async handle(request, response, path) {
      if (!path.startsWith("/runner/")) return false;
      if (request.method === "GET" && path === "/runner/events") {
        response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
        response.write(frameOf(stateFrame()));
        streams.add(response);
        request.on("close", () => streams.delete(response));
        return true;
      }
      if (request.method === "GET" && path === "/runner/agents") {
        const listed = listedAgents(Object.keys(agents));
        send(response, 200, { agents: listed, harnesses: (await catalog.harnesses?.()) ?? [] });
        return true;
      }
      if (request.method === "GET" && path.startsWith("/runner/shots/")) {
        const file = shotPath(path);
        if (!file || !existsSync(file)) {
          send(response, 404, { error: "No screenshot" });
          return true;
        }
        response.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" });
        createReadStream(file).pipe(response);
        return true;
      }
      if (request.method !== "POST") {
        send(response, 405, { error: "POST only" });
        return true;
      }
      let body: unknown;
      try {
        body = await readJson(request);
      } catch {
        send(response, 400, { error: "Body must be JSON under 24 MB" });
        return true;
      }
      const [status, payload] = await post(path, body);
      send(response, status, payload);
      return true;
    },
    async close() {
      clearIdle();
      await runner?.stop();
      for (const stream of streams) stream.end();
      streams.clear();
    },
  };
}
