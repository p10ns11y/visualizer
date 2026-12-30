// [SPIKE][journey] /runner/journey/* routes. `act` takes any id from journeyActions(snapshot), so a person, a
// WebMCP tool and an MCP tool drive the journey through the same entry. Same guard as every runner route (checkRequest runs first in
// server.ts and the Vite dev middleware), so a person's browser, a WebMCP tool and the proof script all
// reach one journey through one path. Events are AG-UI frames over SSE; the work log rides as an A2UI surface.
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { journeyActions, journeyPath, journeyStage, journeyStatus } from "@p10ns11y/sdk";
import { z } from "zod";
import type { TieBreak } from "../decision";
import type { RunsOptions } from "../runs";
import { JourneySession, type JourneyAgentFactory } from "./session";

export type JourneyRoutesOptions = {
  dataDir: () => string;
  runs?: RunsOptions;
  /** The journey's own SI harness. Absent means templates only, labelled, with `siOff` as the reason. */
  si?: JourneyAgentFactory;
  siOff?: string;
  siTimeoutMs?: number;
  fixRounds?: number;
  tieBreak?: TieBreak;
  paceMs?: number;
};

export type JourneyRoutes = {
  current(): JourneySession | undefined;
  handle(request: IncomingMessage, response: ServerResponse, path: string): Promise<boolean>;
  close(): Promise<void>;
};

const Start = z.strictObject({ prompt: z.string().trim().min(3).max(2000) });
const Act = z.strictObject({
  action: z.enum(["start", "pick_design", "change", "ask", "finish", "retry", "stop"]),
  input: z.string().trim().min(1).max(2000).optional(),
});
const Ask = z.strictObject({ question: z.string().trim().min(2).max(1000) });
const Approve = z.strictObject({ requestId: z.string().min(1).max(40), allow: z.boolean() });

function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  response.end(JSON.stringify(body));
}

async function readJson(request: IncomingMessage, cap = 16 * 1024): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += buffer.length;
    if (size > cap) return undefined;
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    return undefined;
  }
}

function paceFromEnv(): number {
  const raw = Number(process.env.VISUALIZER_JOURNEY_PACE_MS);
  return Number.isFinite(raw) && raw >= 0 ? Math.min(raw, 5000) : 450;
}

export function createJourneyRoutes(options: JourneyRoutesOptions): JourneyRoutes {
  let session: JourneySession | undefined;
  const streams = new Set<ServerResponse>();
  let unsubscribe: (() => void) | undefined;

  const broadcast = (frame: unknown) => {
    for (const stream of streams) stream.write(`data: ${JSON.stringify(frame)}\n\n`);
  };

  /** One journey at a time: a new prompt stops the last one (its app and its SI session) first. */
  const begin = async (prompt: string): Promise<string> => {
    unsubscribe?.();
    await session?.stop();
    session = new JourneySession({
      root: join(options.dataDir(), "journeys"),
      ...(options.runs ? { runs: options.runs } : {}),
      ...(options.si ? { si: options.si } : {}),
      ...(options.siOff ? { siOff: options.siOff } : {}),
      ...(options.siTimeoutMs ? { siTimeoutMs: options.siTimeoutMs } : {}),
      ...(options.fixRounds !== undefined ? { fixRounds: options.fixRounds } : {}),
      ...(options.tieBreak ? { tieBreak: options.tieBreak } : {}),
      paceMs: options.paceMs ?? paceFromEnv(),
    });
    unsubscribe = session.subscribe(broadcast);
    void session.start(prompt);
    return session.id;
  };

  return {
    current: () => session,
    async close() {
      unsubscribe?.();
      for (const stream of streams) stream.end();
      streams.clear();
      await session?.stop();
    },
    async handle(request, response, path) {
      if (path !== "/runner/journey" && !path.startsWith("/runner/journey/")) return false;
      const method = request.method ?? "GET";

      if (method === "GET" && path === "/runner/journey") {
        const snap = session?.snap ?? null;
        json(response, 200, {
          journey: snap,
          stage: journeyStage(snap),
          status: journeyStatus(snap),
          path: journeyPath(snap),
          actions: journeyActions(snap),
        });
        return true;
      }
      if (method === "GET" && path === "/runner/journey/events") {
        response.writeHead(200, {
          "content-type": "text/event-stream",
          "cache-control": "no-store",
          connection: "keep-alive",
        });
        streams.add(response);
        if (session)
          response.write(
            `data: ${JSON.stringify({ type: "STATE_SNAPSHOT", snapshot: { journey: session.snap } })}\n\n`,
          );
        request.on("close", () => streams.delete(response));
        return true;
      }
      if (method === "GET" && path === "/runner/journey/file") {
        const name = new URL(request.url ?? "/", "http://127.0.0.1").searchParams.get("name") ?? "";
        const body = session?.read(name);
        if (body === undefined) json(response, 404, { error: "No such file in this journey." });
        else json(response, 200, { name, body });
        return true;
      }
      if (method !== "POST") {
        json(response, 405, { error: "Method not allowed" });
        return true;
      }
      const body = await readJson(request);

      if (path === "/runner/journey/start") {
        const input = Start.safeParse(body);
        if (!input.success) {
          json(response, 400, { error: "Write what you want to build." });
          return true;
        }
        const id = await begin(input.data.prompt);
        json(response, 202, { id, folder: session?.appRoot });
        return true;
      }
      if (!session) {
        json(response, 409, { error: "Start a journey first." });
        return true;
      }
      if (path === "/runner/journey/act") {
        const input = Act.safeParse(body);
        if (!input.success) {
          json(response, 400, { error: "Name an action from the journey's next actions." });
          return true;
        }
        const { action, input: text } = input.data;
        if (action === "start" || action === "retry") {
          const prompt = action === "retry" ? session.snap.prompt : text;
          if (!prompt) json(response, 400, { error: "Write what you want to build." });
          else json(response, 202, { ok: true, id: await begin(prompt) });
          return true;
        }
        const result = await session.act(action, text);
        json(response, result.ok ? 200 : 409, result);
        return true;
      }
      if (path === "/runner/journey/approve") {
        const input = Approve.safeParse(body);
        if (!input.success) json(response, 400, { error: "Approve needs a requestId and allow." });
        else {
          const result = await session.approve(input.data.requestId, input.data.allow);
          json(response, result.ok ? 200 : 409, result);
        }
        return true;
      }
      if (path === "/runner/journey/ask") {
        const input = Ask.safeParse(body);
        if (!input.success) json(response, 400, { error: "Ask SI a question." });
        else {
          const result = await session.ask(input.data.question);
          json(response, result.ok ? 200 : 409, result);
        }
        return true;
      }
      if (path === "/runner/journey/stop") {
        await session.stop();
        json(response, 200, { journey: session.snap });
        return true;
      }
      json(response, 404, { error: "Unknown journey route" });
      return true;
    },
  };
}
