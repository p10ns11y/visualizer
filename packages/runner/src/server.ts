import { createReadStream, existsSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  admitAction,
  admitJson,
  buildJourneyA2UiSurface,
  computeAvailableJourneyActions,
  emptySnapshot,
  isAppType,
  parseOp,
  pendingAgentProposal,
  predictBoardAnswers,
  replyPrompt,
  restoreSession,
  routeSurfaceAction,
  type AgentProposal,
  type ArchifyLiteSpec,
  type ExternalPredictionHint,
  type Snapshot,
} from "@p10ns11y/sdk";
import { z } from "zod";
import { MODES, type Adapter, type Mode, type PromptImage } from "./adapter";
import { toAgUi, type AgUiFrame } from "./agui";
import { shotPath } from "./capture";
import { isHarnessId, type HarnessCard } from "./harness";
import {
  admitPin,
  collectHistory,
  HistoryLog,
  isDay,
  readThread,
  resolveDataDir,
  savePin,
  withinHistoryRange,
  type HistoryPaths,
} from "./history";
import { createActor } from "xstate";
import { coordinatorMachine } from "./coordinatorMachine";
import { ElyxAdapter, ElyxError, resolveElyxBinary, type ElyxOptions } from "./elyx";
import { classify, tieBreakFromEnv, type TieBreak } from "./decision";
import { APPROVAL_KINDS } from "./events";
import { checkRequest } from "./guard";
import { MCP_PROPOSAL_BYTE_CAP, createRunnerToken, readBearer, tokensEqual } from "./mcp-bridge";
import { FolderSession, type FolderSessionOptions } from "./projectFolder";
import { JourneyManager } from "./journey";
import { MAX_UI_EDITS, Runner, type LogEntry } from "./runner";
import {
  isArtifactName,
  isRunId,
  listRuns,
  readRun,
  readRunArtifact,
  writeRunArtifact,
  type RunsOptions,
} from "./runs";
import {
  admitForget,
  admitProjectWrite,
  admitSessionWrite,
  ensureStore,
  exampleAppFile,
  isExampleKey,
  readWorkspace,
  removeProject,
  writeProject,
  writeSession,
  type StoreOptions,
} from "./store";
import { createRunnerVoiceBackend, SpeakBody, TranscribeBody, type RunnerVoiceBackend } from "./voice";

export type AdapterFactory = () => Adapter;

const Start = z.object({ agent: z.string().min(1), mode: z.enum(MODES).optional() });
const Prompt = z.object({
  text: z.string().min(1).max(20000),
  images: z
    .array(
      z.object({
        mimeType: z.string().regex(/^image\/(png|jpeg|gif|webp)$/),
        data: z
          .string()
          .regex(/^[A-Za-z0-9+/=]+$/)
          .max(2_800_000),
      }),
    )
    .max(8)
    .default([]),
});
const Answer = z.object({ requestId: z.string().min(1), allow: z.boolean() });

export async function admitAnswer(
  bytes: Uint8Array,
): Promise<{ ok: true; requestId: string; allow: boolean } | { ok: false; reason: string }> {
  const admitted = await admitJson(bytes, (value) => {
    const parsed = Answer.safeParse(value);
    return parsed.success
      ? { ok: true, value: parsed.data }
      : { ok: false, reason: "Answer does not match the schema." };
  });
  return admitted.ok ? { ok: true, requestId: admitted.value.requestId, allow: admitted.value.allow } : admitted;
}

export async function takeAnswer(
  bytes: Uint8Array,
  hooks: {
    reject: (reason: string) => void;
    answer: (requestId: string, allow: boolean) => "ok" | "missing" | "idle";
  },
): Promise<[number, unknown]> {
  const admitted = await admitAnswer(bytes);
  if (!admitted.ok) {
    hooks.reject(admitted.reason);
    return [400, { error: admitted.reason }];
  }
  const result = hooks.answer(admitted.requestId, admitted.allow);
  if (result === "idle") return [409, { error: "Start a session first" }];
  if (result === "missing") return [409, { error: "No pending request with that id" }];
  return [200, { ok: true }];
}
const UiEditItem = z.object({
  ref: z.string().min(1).max(128),
  component: z.string().min(1).max(128),
  label: z.string().max(256).optional(),
  key: z.string().min(1).max(64),
  previous: z.unknown(),
  value: z.unknown(),
  reason: z.string().min(1).max(64),
  source: z.string().min(1).max(64),
});
const UiChangesBody = z.object({
  changes: z.array(UiEditItem).min(1).max(MAX_UI_EDITS),
});
const DecideBody = z.object({
  title: z.string().min(1).max(2_000),
  detail: z.string().max(8_000).default(""),
  kind: z.enum(APPROVAL_KINDS).default("edit"),
  mode: z.enum(MODES).default("supervised"),
  agent: z.string().min(1).max(80).default("board"),
  acpKind: z.string().min(1).max(40).optional(),
});

const PredictBody = z.object({
  text: z.string().max(4_000).default(""),
  type: z.string().max(32).optional(),
  answers: z.record(z.string(), z.object({ choice: z.string().max(64), by: z.enum(["human", "agent"]) })).optional(),
  decisions: z
    .array(
      z.object({
        card: z.string().max(64),
        choice: z.string().max(64),
        by: z.enum(["human", "agent"]),
        seq: z.number(),
      }),
    )
    .optional(),
  suggestions: z.record(z.string(), z.object({ choice: z.string().max(64), by: z.literal("agent") })).optional(),
});

const ElyxSafeArg = z
  .string()
  .min(1)
  .max(256)
  .refine((value) => !value.startsWith("-") && !value.includes("\0"), "Invalid argument value");

const ElyxContexts = z.array(ElyxSafeArg).max(8).optional();

const ElyxRenderBody = z.object({
  file: z.string().min(1),
  ref: ElyxSafeArg.optional(),
  theme: ElyxSafeArg.optional(),
  contexts: ElyxContexts,
});

const ElyxTreeBody = z.object({
  file: z.string().min(1),
  ref: ElyxSafeArg.optional(),
  depth: z.enum(["shallow", "full"]).optional(),
  theme: ElyxSafeArg.optional(),
  contexts: ElyxContexts,
});

const ElyxTokensBody = z.object({
  file: z.string().min(1),
  ref: ElyxSafeArg.optional(),
  theme: ElyxSafeArg.optional(),
  contexts: ElyxContexts,
});

const ElyxFindBody = z.object({
  file: z.string().min(1),
  ref: ElyxSafeArg.optional(),
  at: z.string().min(1).max(64).optional(),
  in: z.string().min(1).max(128).optional(),
  contain: z.boolean().optional(),
  clickThrough: z.boolean().optional(),
  theme: ElyxSafeArg.optional(),
  contexts: ElyxContexts,
});

const ElyxDiagnosticsBody = z.object({
  file: z.string().min(1).optional(),
});

// Room for a handoff plus up to eight board pictures.
const BODY_LIMIT = 24 * 1024 * 1024;

async function readBytes(request: IncomingMessage): Promise<Uint8Array> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += buffer.length;
    if (size > BODY_LIMIT) throw new Error("body too large");
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

function headerValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function requestPort(request: IncomingMessage): number {
  const local = request.socket?.localPort;
  if (typeof local === "number" && local > 0) return local;
  const host = headerValue(request.headers.host);
  const matched = host?.match(/:(\d{1,5})$/);
  if (!matched) return 4317;
  const port = Number(matched[1]);
  return port > 0 && port < 65536 ? port : 4317;
}

function readFailure(error: unknown): string {
  if (error instanceof Error && error.message === "body too large") return "Body must be JSON under 24 MB";
  return "Body could not be read";
}

function parseFailure(error: unknown): string {
  if (error instanceof SyntaxError) return "Body must be JSON";
  if (error instanceof Error && error.message.length > 0) return error.message;
  return "Body must be JSON";
}

export type RunnerRoutes = {
  handle(request: IncomingMessage, response: ServerResponse, path: string): Promise<boolean>;
  close(): Promise<void>;
  flushed(): Promise<void>;
  readonly runner: Runner | undefined;
  readonly mcpToken: string;
};

export type RunnerCatalog = {
  harnesses?: () => Promise<readonly HarnessCard[]>;
  idleMs?: number;
  history?: HistoryPaths;
  elyx?: ElyxAdapter;
  elyxOptions?: ElyxOptions;
  voice?: RunnerVoiceBackend;
  tieBreak?: TieBreak;
  store?: StoreOptions;
  runs?: RunsOptions;
  mcpToken?: string;
  folder?: FolderSessionOptions;
  elyxFor?: (root: string) => ElyxAdapter;
  journey?: import("./journey").JourneyOptions;
};

const IDLE_MS = 10 * 60 * 1000;

export function artifactHeaders(contentType: string): Record<string, string> {
  return {
    "content-type": contentType,
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "sandbox allow-scripts",
  };
}

export function listedAgents(names: readonly string[]): string[] {
  const listed = names.filter((name) => !isHarnessId(name));
  const grokAt = listed.indexOf("grok");
  if (grokAt <= 0) return listed;
  return ["grok", ...listed.slice(0, grokAt), ...listed.slice(grokAt + 1)];
}

export function createRunnerRoutes(
  agents: Record<string, AdapterFactory>,
  log: (entry: LogEntry) => void = () => {},
  catalog: RunnerCatalog = {},
): RunnerRoutes {
  let runner: Runner | undefined;
  let agent: string | undefined;
  let threadId = "";
  let runId = "pending";
  let threads = 0;
  const activeAgents = agents;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let clientIdle: ReturnType<typeof setTimeout> | undefined;
  const idleMs = catalog.idleMs ?? IDLE_MS;
  const streams = new Set<ServerResponse>();
  const history = new HistoryLog(catalog.history ?? {}, log);
  const homeElyx = catalog.elyx ?? new ElyxAdapter(catalog.elyxOptions ?? { workspaceRoot: process.cwd() });
  let elyx = homeElyx;
  const elyxFor =
    catalog.elyxFor ??
    ((root: string) => {
      const own = resolveElyxBinary(root);
      const binary = own === "elyx" ? (catalog.elyxOptions?.binary ?? own) : own;
      return new ElyxAdapter({ ...catalog.elyxOptions, workspaceRoot: root, binary });
    });
  // Open folder (#203): the opened folder re-roots Elyx so its .elyx files render in Design; close restores it.
  const folder = new FolderSession({
    ...catalog.folder,
    onRoot: (root) => {
      elyx = root ? elyxFor(root) : homeElyx;
      catalog.folder?.onRoot?.(root);
    },
  });
  const voice = catalog.voice ?? createRunnerVoiceBackend();
  const tieBreak = catalog.tieBreak ?? tieBreakFromEnv();
  const store = catalog.store ?? {};
  ensureStore(store);
  const runs = catalog.runs ?? { dataDir: store.dataDir, env: store.env, home: store.home };
  const mcpToken = catalog.mcpToken ?? createRunnerToken();
  const proposals: AgentProposal[] = [];
  const coordinator = createActor(coordinatorMachine).start();
  const journey = new JourneyManager({
    ...catalog.journey,
    dataDir: catalog.journey?.dataDir ?? store.dataDir,
    env: catalog.journey?.env ?? store.env,
    home: catalog.journey?.home ?? store.home,
    getLiveAgentLabel: () => (runner && runner.session.status !== "idle" ? (runner.label ?? agent ?? null) : null),
    onUpdate: (nextJourney, surface) => {
      broadcast({ type: "CUSTOM", name: "journey_state", value: nextJourney });
      if (surface) {
        broadcast({
          type: "CUSTOM",
          name: "a2ui_surface",
          value: { type: "A2UI_SURFACE", ...surface },
        });
      }
      catalog.journey?.onUpdate?.(nextJourney, surface);
    },
  });
  let chain = Promise.resolve();
  const serialize = <T>(work: () => Promise<T>): Promise<T> => {
    const run = chain.then(work, work);
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };

  function historyPaths(): HistoryPaths {
    const env = catalog.history?.env ?? process.env;
    return {
      ...catalog.history,
      env,
      decisionsPath: catalog.history?.decisionsPath ?? env.VISUALIZER_DECISIONS_PATH,
      pulsesPath: catalog.history?.pulsesPath ?? env.VISUALIZER_PULSES_PATH,
      notesPath: catalog.history?.notesPath ?? env.VISUALIZER_NOTES_PATH,
    };
  }

  function recordLine(
    speaker: string,
    frame: AgUiFrame | { type: "PERSON_PROMPT"; text: string; imageCount: number },
  ): void {
    if (!agent || !threadId) return;
    history.append({
      v: 1,
      at: new Date().toISOString(),
      threadId,
      runId,
      agent,
      ...(isHarnessId(agent) ? { harness: agent } : {}),
      speaker,
      frame,
    });
  }

  function recordFrame(frame: AgUiFrame): void {
    if (frame.type === "STATE_SNAPSHOT" || !agent || !threadId) return;
    if (frame.type === "RUN_STARTED" || frame.type === "RUN_FINISHED") runId = frame.runId;
    recordLine(runner?.label ?? agent, frame);
  }

  function recordPerson(text: string, imageCount: number): void {
    recordLine("person", { type: "PERSON_PROMPT", text, imageCount });
  }

  function clearIdle(): void {
    if (idle) {
      clearTimeout(idle);
      idle = undefined;
    }
    if (clientIdle) {
      clearTimeout(clientIdle);
      clientIdle = undefined;
    }
  }

  function armClientIdle(): void {
    if (clientIdle) {
      clearTimeout(clientIdle);
      clientIdle = undefined;
    }
    if (streams.size > 0 || !runner) return;
    const current = runner;
    clientIdle = setTimeout(() => {
      void (async () => {
        if (streams.size > 0 || runner !== current) return;
        if (current.session.status === "running") {
          armClientIdle();
          return;
        }
        await current.stop();
        current.noteIdle();
        broadcast(stateFrame());
      })();
    }, idleMs);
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
      recordFrame(payload);
    }
  }

  function state(): Record<string, unknown> {
    return runner
      ? {
          threadId,
          agent,
          label: runner.label,
          session: { ...runner.session, prompt: runner.currentPrompt, turns: runner.turns, thread: runner.follow() },
          rejected: runner.rejected,
        }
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
      return serialize(() => startRun(body));
    }
    if (path === "/runner/clear") {
      return serialize(() => clearRun());
    }
    if (!runner) return [409, { error: "Start a session first" }];
    if (path === "/runner/prompt") {
      return serialize(async () => {
        if (!runner) return [409, { error: "Start a session first" }];
        const input = Prompt.safeParse(body);
        if (!input.success) return [400, { error: "text is required" }];
        if (coordinator.getSnapshot().matches("prompting"))
          return [409, { error: "The agent is still working. Wait for it, or stop it." }];
        if (coordinator.getSnapshot().can({ type: "PROMPT" })) coordinator.send({ type: "PROMPT" });
        const queued = queuePrompt(runner, input.data.text, input.data.images);
        if (queued[0] !== 202 && coordinator.getSnapshot().matches("prompting"))
          coordinator.send({ type: "PROMPT_DONE" });
        return queued;
      });
    }
    if (path === "/runner/ui-changes") {
      const input = UiChangesBody.safeParse(body);
      if (!input.success) return [400, { error: "changes must be a non-empty array" }];
      const pending = runner.recordUiEdits(input.data.changes);
      return [200, { ok: true, pending }];
    }
    if (path === "/runner/stop") {
      return serialize(() => stopRun());
    }
    return [404, { error: "Unknown runner route" }];
  }

  async function haltCurrent(): Promise<void> {
    const snap = coordinator.getSnapshot();
    if (snap.matches("ready") || snap.matches("prompting")) coordinator.send({ type: "STOP" });
    clearIdle();
    await runner?.stop();
    if (coordinator.getSnapshot().matches("stopping")) coordinator.send({ type: "STOPPED" });
  }

  async function startRun(body: unknown): Promise<[number, unknown]> {
    const input = Start.safeParse(body);
    if (!input.success) return [400, { error: "agent is required" }];
    const factory = activeAgents[input.data.agent];
    if (!factory) return [404, { error: `No agent named ${input.data.agent}`, agents: Object.keys(activeAgents) }];
    await haltCurrent();
    coordinator.send({ type: "START" });
    const next = new Runner(factory(), { mode: input.data.mode as Mode | undefined, log, tieBreak });
    const thread = `${input.data.agent}-${++threads}`;
    runId = "pending";
    next.subscribe((event) => {
      if (runner !== next) return;
      if (event.type === "RUN_STARTED") clearIdle();
      broadcast(...toAgUi(event, thread), stateFrame());
      if (event.type === "RUN_FINISHED") {
        if (coordinator.getSnapshot().matches("prompting")) coordinator.send({ type: "PROMPT_DONE" });
        if (next.session.status === "finished" && next.continues()) armIdle(next);
      }
    });
    runner = next;
    threadId = thread;
    agent = input.data.agent;
    writeRunArtifact(
      thread,
      "run.json",
      JSON.stringify({ id: thread, agent: input.data.agent, at: new Date().toISOString() }),
      runs,
    );
    try {
      await next.start();
    } catch (error) {
      if (runner === next) {
        runner = undefined;
        agent = undefined;
      }
      await next.stop();
      coordinator.send({ type: "START_FAILED" });
      broadcast(stateFrame());
      return [502, { error: error instanceof Error ? error.message : "The agent did not start" }];
    }
    if (runner !== next) return [409, { error: "Another start replaced this one." }];
    coordinator.send({ type: "STARTED" });
    broadcast(stateFrame());
    return [200, snapshot()];
  }

  async function clearRun(): Promise<[number, unknown]> {
    await haltCurrent();
    runner = undefined;
    agent = undefined;
    broadcast(stateFrame());
    return [200, snapshot()];
  }

  async function stopRun(): Promise<[number, unknown]> {
    if (!runner) return [409, { error: "Start a session first" }];
    if (coordinator.getSnapshot().matches("ready") || coordinator.getSnapshot().matches("prompting"))
      coordinator.send({ type: "STOP" });
    await runner.stop();
    if (coordinator.getSnapshot().matches("stopping")) coordinator.send({ type: "STOPPED" });
    return [200, snapshot()];
  }

  function queuePrompt(current: Runner, text: string, images: PromptImage[] = []): [number, unknown] {
    if (current.session.status === "running")
      return [409, { error: "The agent is still working. Wait for it, or stop it." }];
    if (current.session.status !== "idle") {
      const canFollow =
        (current.session.status === "finished" || current.session.status === "failed") && current.continues();
      if (canFollow) {
        current.archive();
        clearIdle();
        broadcast(stateFrame());
      } else if (current.follow() === "closed") {
        return [409, { error: "session ended, start new" }];
      } else {
        return [409, { error: "This run has ended. Run it again to send more." }];
      }
    }
    recordPerson(text, images.length);
    void current
      .prompt(text, images)
      .catch((error: unknown) => log({ level: "warn", msg: "prompt failed", detail: String(error) }));
    return [202, { ok: true }];
  }

  function postAnswer(bytes: Uint8Array): Promise<[number, unknown]> {
    return takeAnswer(bytes, {
      reject(reason) {
        if (runner) runner.noteRejection(reason);
        else log({ level: "warn", msg: "runner.rejected", detail: reason });
      },
      answer(requestId, allow) {
        if (!runner) return "idle";
        return runner.answer(requestId, allow) ? "ok" : "missing";
      },
    });
  }

  async function postAction(bytes: Uint8Array): Promise<[number, unknown]> {
    const admitted = await admitAction(bytes);
    if (!admitted.ok) {
      if (runner) runner.noteRejection(admitted.reason);
      else log({ level: "warn", msg: "runner.rejected", detail: admitted.reason });
      return [400, { kind: "rejected", reason: admitted.reason }];
    }
    const activeJourney = journey.list().find((item) => admitted.body.surfaceId === `journey-${item.id}`) ?? null;
    if (activeJourney) {
      const pid = activeJourney.projectId;
      const surface = buildJourneyA2UiSurface(activeJourney);
      if (!surface) return [200, { kind: "rejected", reason: "Journey surface is unavailable." }];
      const verdict = routeSurfaceAction(surface, admitted.body.action);
      if (verdict.kind === "rejected") return [200, verdict];
      const ev = admitted.body.action.event;
      const ctx = ev.context ?? {};
      try {
        if (
          (ev.name === "journey.choose_option" || ev.name === "journey.resolve_unknown") &&
          typeof (ctx.choiceId ?? ctx.unknownId) === "string" &&
          typeof (ctx.value ?? ctx.choice) === "string"
        ) {
          const next = journey.resolveChoice(
            String(ctx.choiceId ?? ctx.unknownId),
            String(ctx.value ?? ctx.choice),
            "human",
            pid,
          );
          return [200, { kind: "journey", journey: next, surface: buildJourneyA2UiSurface(next) }];
        }
        if (
          (ev.name === "journey.select_candidate" || ev.name === "journey.toggle_candidate") &&
          typeof (ctx.candidateId ?? ctx.nextCandidateId) === "string"
        ) {
          const next = await journey.selectCandidate(String(ctx.candidateId ?? ctx.nextCandidateId), pid);
          return [200, { kind: "journey", journey: next, surface: buildJourneyA2UiSurface(next) }];
        }
        if (ev.name === "journey.advance") {
          const next = journey.advance(pid);
          return [200, { kind: "journey", journey: next, surface: buildJourneyA2UiSurface(next) }];
        }
        if (ev.name === "journey.finish" || ev.name === "journey.request_irreversible") {
          const next = journey.requestFinish({ projectId: pid });
          return [200, { kind: "journey", journey: next, surface: buildJourneyA2UiSurface(next) }];
        }
        if (ev.name === "approve" && typeof ctx.requestId === "string" && typeof ctx.allow === "boolean") {
          const next = journey.decideApproval(ctx.requestId, ctx.allow, pid);
          return [200, { kind: "journey", journey: next, surface: buildJourneyA2UiSurface(next) }];
        }
        if (ev.name === "journey.retry" && typeof ctx.prompt === "string") {
          const next = await journey.start(ctx.prompt, { projectId: pid });
          return [200, { kind: "journey", journey: next, surface: buildJourneyA2UiSurface(next) }];
        }
      } catch (err) {
        return [400, { kind: "rejected", reason: err instanceof Error ? err.message : "Journey action failed." }];
      }
      return [200, verdict];
    }
    if (!runner) return [409, { error: "Start a session first" }];
    const surface = runner.session.surfaces.find((item) => item.surfaceId === admitted.body.surfaceId);
    if (!surface) return [200, { kind: "rejected", reason: "That surface is not in this session." }];
    const verdict = routeSurfaceAction(surface, admitted.body.action);
    if (verdict.kind !== "reply") return [200, verdict];
    const text = replyPrompt(verdict.name, verdict.context);
    if (text.length > 20000) return [400, { kind: "rejected", reason: "That reply is too long to send." }];
    const [status, payload] = queuePrompt(runner, text);
    return status === 202 ? [200, verdict] : [status, payload];
  }

  async function postElyx(path: string, body: unknown): Promise<[number, unknown]> {
    try {
      if (path === "/integrations/elyx/render") {
        const input = ElyxRenderBody.safeParse(body);
        if (!input.success) return [400, { error: "file is required and must be a valid .elyx path" }];
        const rendered = await elyx.render(input.data);
        return [200, { mimeType: rendered.mimeType, base64: rendered.base64, bytes: rendered.bytes }];
      }
      if (path === "/integrations/elyx/tree") {
        const input = ElyxTreeBody.safeParse(body);
        if (!input.success) return [400, { error: "file is required and depth must be shallow or full" }];
        return [200, await elyx.tree(input.data)];
      }
      if (path === "/integrations/elyx/tokens") {
        const input = ElyxTokensBody.safeParse(body);
        if (!input.success) return [400, { error: "file is required" }];
        return [200, await elyx.tokens(input.data)];
      }
      if (path === "/integrations/elyx/find") {
        const input = ElyxFindBody.safeParse(body);
        if (!input.success) return [400, { error: "file and a valid query (ref, at, or in) are required" }];
        return [200, await elyx.find(input.data)];
      }
      if (path === "/integrations/elyx/diagnostics") {
        const input = ElyxDiagnosticsBody.safeParse(body);
        if (!input.success) return [400, { error: "Invalid diagnostics request" }];
        return [200, await elyx.diagnostics(input.data)];
      }
      return [404, { error: "Unknown elyx route" }];
    } catch (error) {
      if (error instanceof ElyxError) {
        return [error.status, { error: error.message }];
      }
      return [500, { error: error instanceof Error ? error.message : "Elyx request failed" }];
    }
  }

  async function postFolder(path: string, body: unknown): Promise<[number, unknown]> {
    if (path === "/runner/folder/pick") return folder.pick();
    if (path === "/runner/folder/open") {
      const input = typeof body === "object" && body !== null ? (body as { path?: unknown }).path : undefined;
      return folder.open(input);
    }
    if (path === "/runner/folder/rescan") return folder.rescan();
    if (path === "/runner/folder/close") return folder.close();
    if (path === "/runner/folder/preview/start") return folder.startPreview(body);
    if (path === "/runner/folder/preview/stop") return folder.stopPreview();
    if (path === "/runner/folder/handoff") return folder.writeHandoff(body);
    return [404, { error: "Unknown folder route" }];
  }

  function tokenOk(request: IncomingMessage): boolean {
    const given = readBearer(headerValue(request.headers.authorization));
    return typeof given === "string" && tokensEqual(given, mcpToken);
  }

  function liveSnapshot() {
    return readWorkspace(store).snapshot ?? emptySnapshot();
  }

  return {
    get runner() {
      return runner;
    },
    get mcpToken() {
      return mcpToken;
    },
    async handle(request, response, path) {
      const isRunnerPath = path.startsWith("/runner/");
      const isElyxPath = path === "/integrations/elyx" || path.startsWith("/integrations/elyx/");
      if (!isRunnerPath && !isElyxPath) return false;
      const verdict = checkRequest(
        {
          method: request.method ?? "GET",
          host: headerValue(request.headers.host),
          origin: headerValue(request.headers.origin),
          fetchSite: headerValue(request.headers["sec-fetch-site"]),
          contentType: headerValue(request.headers["content-type"]),
        },
        requestPort(request),
      );
      if (!verdict.ok) {
        send(response, verdict.status, { error: verdict.reason });
        return true;
      }
      if (path === "/runner/workspace/target" || path === "/runner/workspace/target/create") {
        send(response, 404, { error: "Unknown runner route" });
        return true;
      }
      if (isElyxPath) {
        if (path === "/integrations/elyx") {
          if (request.method !== "GET") {
            send(response, 405, { error: "GET only" });
            return true;
          }
          send(response, 200, await elyx.status());
          return true;
        }
        if (request.method !== "POST") {
          send(response, 405, { error: "POST only" });
          return true;
        }
        let bytes: Uint8Array;
        try {
          bytes = await readBytes(request);
        } catch (error) {
          send(response, 400, { error: readFailure(error) });
          return true;
        }
        let body: unknown;
        try {
          const text = Buffer.from(bytes).toString("utf8");
          body = JSON.parse(text || "{}");
        } catch (error) {
          send(response, 400, { error: parseFailure(error) });
          return true;
        }
        const [status, payload] = await postElyx(path, body);
        send(response, status, payload);
        return true;
      }
      if (request.method === "GET" && path === "/runner/events") {
        response.writeHead(200, {
          "content-type": "text/event-stream",
          "cache-control": "no-store",
          connection: "keep-alive",
        });
        response.write(frameOf(stateFrame()));
        streams.add(response);
        if (clientIdle) {
          clearTimeout(clientIdle);
          clientIdle = undefined;
        }
        request.on("close", () => {
          streams.delete(response);
          armClientIdle();
        });
        return true;
      }
      if (request.method === "GET" && path === "/runner/history") {
        const url = new URL(request.url ?? "/", "http://127.0.0.1");
        const from = url.searchParams.get("from") ?? "";
        const to = url.searchParams.get("to") ?? "";
        if (!isDay(from) || !isDay(to) || from > to) {
          send(response, 400, { error: "from and to must be YYYY-MM-DD, with from on or before to" });
          return true;
        }
        if (!withinHistoryRange(from, to)) {
          send(response, 400, { error: "from and to span at most 62 days" });
          return true;
        }
        const source = url.searchParams.get("source") ?? undefined;
        await history.flush();
        send(response, 200, collectHistory({ from, to, source }, historyPaths()));
        return true;
      }
      if (request.method === "GET" && path === "/runner/history/thread") {
        const url = new URL(request.url ?? "/", "http://127.0.0.1");
        const id = url.searchParams.get("id") ?? "";
        if (!id) {
          send(response, 400, { error: "id is required" });
          return true;
        }
        const cursor = url.searchParams.get("cursor") ?? undefined;
        await history.flush();
        send(response, 200, readThread(id, cursor, historyPaths()));
        return true;
      }
      if (request.method === "GET" && path === "/runner/folder") {
        const [status, payload] = folder.view();
        send(response, status, payload);
        return true;
      }
      if (request.method === "GET" && path === "/runner/journey") {
        const reqUrl = new URL(request.url ?? "/", "http://127.0.0.1");
        const projectId = reqUrl.searchParams.get("projectId") ?? undefined;
        const cur = journey.current(projectId);
        send(response, 200, {
          journey: cur,
          journeys: journey.list(),
          availableActions: computeAvailableJourneyActions(cur),
          surface: cur ? buildJourneyA2UiSurface(cur) : null,
        });
        return true;
      }
      if (request.method === "GET" && path === "/runner/mcp/journey") {
        if (!tokenOk(request)) {
          send(response, 401, { error: "runner token is required" });
          return true;
        }
        const reqUrl = new URL(request.url ?? "/", "http://127.0.0.1");
        const projectId = reqUrl.searchParams.get("projectId") ?? undefined;
        const cur = journey.current(projectId);
        send(response, 200, {
          ok: true,
          journey: cur,
          journeys: journey.list(),
          stage: cur?.stage ?? "idle",
          statusLine: cur?.statusLine ?? "Ready for a prompt.",
          path: cur?.path ?? [],
          availableActions: computeAvailableJourneyActions(cur),
        });
        return true;
      }
      if (request.method === "GET" && path.startsWith("/runner/journey/candidate/")) {
        const reqUrl = new URL(request.url ?? "/", "http://127.0.0.1");
        const projectId = reqUrl.searchParams.get("projectId") ?? undefined;
        const candidateId = decodeURIComponent(path.slice("/runner/journey/candidate/".length));
        const html = journey.renderCandidatePreview(candidateId, projectId);
        if (!html) {
          send(response, 404, { error: "No candidate design available" });
          return true;
        }
        response.writeHead(200, artifactHeaders("text/html; charset=utf-8"));
        response.end(html);
        return true;
      }
      if (request.method === "GET" && path.startsWith("/runner/journey/artifacts/")) {
        const reqUrl = new URL(request.url ?? "/", "http://127.0.0.1");
        const projectId = reqUrl.searchParams.get("projectId") ?? undefined;
        const name = decodeURIComponent(path.slice("/runner/journey/artifacts/".length));
        const artifact = journey.readArtifact(name, projectId);
        if (!artifact) {
          send(response, 404, { error: "No journey artifact found" });
          return true;
        }
        response.writeHead(200, artifactHeaders(artifact.contentType));
        response.end(artifact.content);
        return true;
      }
      if (request.method === "GET" && path === "/runner/workspace") {
        send(response, 200, readWorkspace(store));
        return true;
      }
      if (request.method === "GET" && path === "/runner/runs") {
        send(response, 200, { runs: listRuns(runs) });
        return true;
      }
      if (request.method === "GET" && path.startsWith("/runner/runs/")) {
        const rest = path.slice("/runner/runs/".length);
        const artifactAt = rest.indexOf("/artifacts/");
        if (artifactAt === -1) {
          if (!isRunId(rest)) {
            send(response, 400, { error: "run id is invalid" });
            return true;
          }
          const found = readRun(rest, runs);
          if (!found) {
            send(response, 404, { error: "No run" });
            return true;
          }
          send(response, 200, found);
          return true;
        }
        const runId = rest.slice(0, artifactAt);
        const name = rest.slice(artifactAt + "/artifacts/".length);
        if (!isRunId(runId) || !isArtifactName(name) || name.includes("/")) {
          send(response, 400, { error: "run artifact path is invalid" });
          return true;
        }
        const artifact = readRunArtifact(runId, name, runs);
        if (!artifact) {
          send(response, 404, { error: "No artifact" });
          return true;
        }
        response.writeHead(200, artifactHeaders(artifact.contentType));
        response.end(artifact.bytes);
        return true;
      }
      if (request.method === "GET" && path === "/runner/mcp/proposals") {
        send(response, 200, { proposals: proposals.filter((row) => row.status === "pending") });
        return true;
      }
      if (request.method === "GET" && path === "/runner/mcp/board") {
        if (!tokenOk(request)) {
          send(response, 401, { error: "runner token is required" });
          return true;
        }
        send(response, 200, { snapshot: liveSnapshot() });
        return true;
      }
      if (request.method === "GET" && path.startsWith("/runner/examples/")) {
        const key = path.slice("/runner/examples/".length);
        const file = isExampleKey(key) ? exampleAppFile(key, store) : undefined;
        if (!file) {
          send(response, 404, { error: "No example app" });
          return true;
        }
        response.writeHead(200, artifactHeaders("text/html; charset=utf-8"));
        createReadStream(file).pipe(response);
        return true;
      }
      if (request.method === "GET" && path === "/runner/agents") {
        const listed = listedAgents(Object.keys(activeAgents));
        send(response, 200, { agents: listed, harnesses: (await catalog.harnesses?.()) ?? [] });
        return true;
      }
      if (request.method === "GET" && path === "/runner/voice/status") {
        send(response, 200, voice.status());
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
      if (request.method === "PUT" && (path === "/runner/workspace/session" || path === "/runner/workspace/project")) {
        let putBytes: Uint8Array;
        try {
          putBytes = await readBytes(request);
        } catch (error) {
          send(response, 400, { error: readFailure(error) });
          return true;
        }
        let putBody: unknown;
        try {
          putBody = JSON.parse(Buffer.from(putBytes).toString("utf8") || "{}");
        } catch (error) {
          send(response, 400, { error: parseFailure(error) });
          return true;
        }
        try {
          await serialize(async () => {
            if (path === "/runner/workspace/session") {
              const row = admitSessionWrite(putBody);
              if (!row) {
                send(response, 400, { error: "session was rejected" });
                return;
              }
              // Leaving a project clears the active browser session without destroying live runner journeys.
              send(
                response,
                200,
                writeSession(
                  {
                    currentId: row.currentId ?? null,
                    snapshot: row.snapshot ?? null,
                    updatedAt: row.updatedAt ?? Date.now(),
                  },
                  store,
                ),
              );
              return;
            }
            const project = admitProjectWrite(putBody);
            if (!project) {
              send(response, 400, { error: "project was rejected" });
              return;
            }
            send(
              response,
              200,
              writeProject(
                {
                  id: project.id,
                  title: project.title,
                  type: project.type ?? "",
                  done: project.done ?? false,
                  updatedAt: project.updatedAt,
                  snapshot: project.snapshot,
                },
                store,
              ),
            );
          });
          return true;
        } catch (error) {
          send(response, 400, { error: error instanceof Error ? error.message : "workspace write failed" });
          return true;
        }
      }
      if (request.method !== "POST") {
        send(response, 405, { error: "POST only" });
        return true;
      }
      let bytes: Uint8Array;
      try {
        bytes = await readBytes(request);
      } catch (error) {
        send(response, 400, { error: readFailure(error) });
        return true;
      }
      if (path === "/runner/mcp/proposal") {
        if (!tokenOk(request)) {
          send(response, 401, { error: "runner token is required" });
          return true;
        }
        if (bytes.byteLength > MCP_PROPOSAL_BYTE_CAP) {
          send(response, 400, { error: "proposal is over the size cap" });
          return true;
        }
        let proposalBody: unknown;
        try {
          proposalBody = JSON.parse(Buffer.from(bytes).toString("utf8") || "{}");
        } catch (error) {
          send(response, 400, { error: parseFailure(error) });
          return true;
        }
        const input =
          typeof proposalBody === "object" && proposalBody !== null
            ? (proposalBody as { name?: unknown; arguments?: unknown })
            : {};
        const name = typeof input.name === "string" ? input.name : "";
        const parsed = parseOp(name, input.arguments ?? {});
        if (!parsed.ok) {
          send(response, 400, { error: parsed.error });
          return true;
        }
        const before = liveSnapshot();
        const proposal = pendingAgentProposal(
          `p${proposals.length + 1}`,
          parsed.call.name,
          parsed.call.input as Record<string, unknown>,
        );
        proposals.push(proposal);
        const runKey = isRunId(threadId) ? threadId : "board";
        writeRunArtifact(runKey, `proposal-${proposal.id}.json`, JSON.stringify(proposal), runs);
        broadcast({ type: "CUSTOM", name: "mcp_proposal", value: proposal }, stateFrame());
        const after = liveSnapshot();
        send(response, 200, {
          ok: true,
          pending: true,
          proposal,
          snapshotUnchanged: JSON.stringify(before) === JSON.stringify(after),
        });
        return true;
      }
      if (path === "/runner/action") {
        const [status, payload] = await postAction(bytes);
        send(response, status, payload);
        return true;
      }
      if (path === "/runner/answer") {
        const [status, payload] = await postAnswer(bytes);
        send(response, status, payload);
        return true;
      }
      if (path === "/runner/history/pin") {
        const admitted = await admitPin(bytes);
        if (!admitted.ok) {
          log({ level: "warn", msg: "runner.rejected", detail: admitted.reason });
          send(response, 400, { error: "pin was rejected" });
          return true;
        }
        const dir = historyPaths().dataDir ?? resolveDataDir(historyPaths().env);
        const saved = savePin(dir, admitted.value.id, admitted.value.pinned, log);
        if (saved !== "written") {
          send(response, 500, { error: "pin could not be saved" });
          return true;
        }
        send(response, 200, admitted.value);
        return true;
      }
      let body: unknown;
      try {
        const text = Buffer.from(bytes).toString("utf8");
        body = JSON.parse(text || "{}");
      } catch (error) {
        send(response, 400, { error: parseFailure(error) });
        return true;
      }
      if (path.startsWith("/runner/folder/")) {
        const [status, payload] = await postFolder(path, body);
        send(response, status, payload);
        return true;
      }
      if (path.startsWith("/runner/journey/") || path.startsWith("/runner/mcp/journey/")) {
        if (path.startsWith("/runner/mcp/journey/") && !tokenOk(request)) {
          send(response, 401, { error: "runner token is required" });
          return true;
        }
        const subPath = path.replace(/^\/runner\/(?:mcp\/)?journey\//, "");
        const rec = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
        const projectId = typeof rec.projectId === "string" && rec.projectId.trim() ? rec.projectId.trim() : undefined;
        try {
          if (subPath === "start") {
            const waitForComplete = rec.waitForComplete === true;
            const useOpenFolder = rec.useOpenFolder === true;
            const folderPath = typeof rec.folderPath === "string" && rec.folderPath.trim() ? rec.folderPath.trim() : "";
            const started = await serialize(async () => {
              if (useOpenFolder) {
                if (!folder.root) throw new Error("No folder is currently open in the runner.");
                return journey.startFolder(folder.root, {
                  projectId,
                  inspection: folder.inspection,
                  waitForComplete,
                });
              }
              if (folderPath) {
                return journey.startFolder(folderPath, { projectId, waitForComplete });
              }
              const promptText = typeof rec.prompt === "string" ? rec.prompt : "";
              return journey.start(promptText, { projectId, waitForComplete });
            });
            send(response, 200, {
              ok: true,
              journey: started,
              journeys: journey.list(),
              availableActions: computeAvailableJourneyActions(started),
              surface: buildJourneyA2UiSurface(started),
            });
            return true;
          }
          if (subPath === "focus") {
            if (!projectId) {
              send(response, 400, { error: "projectId is required" });
              return true;
            }
            const focused = await journey.focus(projectId);
            send(response, 200, {
              ok: true,
              journey: focused,
              journeys: journey.list(),
              availableActions: computeAvailableJourneyActions(focused),
              surface: focused ? buildJourneyA2UiSurface(focused) : null,
            });
            return true;
          }
          if (subPath === "open-session") {
            if (!projectId) {
              send(response, 400, { error: "projectId is required" });
              return true;
            }
            const snapshot = restoreSession(rec.snapshot);
            if (!snapshot) {
              send(response, 400, { error: "snapshot is invalid" });
              return true;
            }
            const opened = await journey.openSession(projectId, snapshot, { openFolderRoot: folder.root });
            send(response, 200, {
              ok: true,
              journey: opened,
              journeys: journey.list(),
              availableActions: computeAvailableJourneyActions(opened),
              surface: buildJourneyA2UiSurface(opened),
            });
            return true;
          }
          if (subPath === "act") {
            const action = typeof rec.action === "string" ? rec.action : "";
            if (!action) {
              send(response, 400, { error: "action is required" });
              return true;
            }
            const updated = await journey.act({
              action,
              projectId,
              prompt: typeof rec.prompt === "string" ? rec.prompt : undefined,
              folderPath: typeof rec.folderPath === "string" ? rec.folderPath : undefined,
              choiceId: typeof rec.choiceId === "string" ? rec.choiceId : undefined,
              value: typeof rec.value === "string" ? rec.value : undefined,
              candidateId: typeof rec.candidateId === "string" ? rec.candidateId : undefined,
              text: typeof rec.text === "string" ? rec.text : undefined,
              decisionId: typeof rec.decisionId === "string" ? rec.decisionId : undefined,
              approvalId: typeof rec.approvalId === "string" ? rec.approvalId : undefined,
            });
            send(response, 200, {
              ok: true,
              journey: updated,
              journeys: journey.list(),
              availableActions: computeAvailableJourneyActions(updated),
              surface: updated ? buildJourneyA2UiSurface(updated) : null,
            });
            return true;
          }
          if (subPath === "advance") {
            const updated = journey.advance(projectId);
            send(response, 200, {
              ok: true,
              journey: updated,
              journeys: journey.list(),
              availableActions: computeAvailableJourneyActions(updated),
              surface: buildJourneyA2UiSurface(updated),
            });
            return true;
          }
          if (subPath === "pause") {
            const updated = journey.setPaused(rec.paused !== false, projectId);
            send(response, 200, {
              ok: true,
              journey: updated,
              journeys: journey.list(),
              availableActions: computeAvailableJourneyActions(updated),
              surface: buildJourneyA2UiSurface(updated),
            });
            return true;
          }
          if (subPath === "choice" || subPath === "unknown") {
            const choiceId =
              typeof rec.choiceId === "string" ? rec.choiceId : typeof rec.unknownId === "string" ? rec.unknownId : "";
            const choice = typeof rec.value === "string" ? rec.value : typeof rec.choice === "string" ? rec.choice : "";
            const by = rec.by === "agent" ? "agent" : "human";
            const updated = journey.resolveChoice(choiceId, choice, by, projectId);
            send(response, 200, {
              ok: true,
              journey: updated,
              journeys: journey.list(),
              availableActions: computeAvailableJourneyActions(updated),
              surface: buildJourneyA2UiSurface(updated),
            });
            return true;
          }
          if (subPath === "candidate") {
            const candidateId = typeof rec.candidateId === "string" ? rec.candidateId : "";
            const updated = await journey.selectCandidate(candidateId, projectId);
            send(response, 200, {
              ok: true,
              journey: updated,
              journeys: journey.list(),
              availableActions: computeAvailableJourneyActions(updated),
              surface: buildJourneyA2UiSurface(updated),
            });
            return true;
          }
          if (subPath === "mutate") {
            const promptEdit = typeof rec.promptEdit === "string" ? rec.promptEdit : undefined;
            const architecture =
              rec.architecture && typeof rec.architecture === "object"
                ? (rec.architecture as ArchifyLiteSpec)
                : undefined;
            const updated = await journey.mutate({ promptEdit, architecture, projectId });
            send(response, 200, {
              ok: true,
              journey: updated,
              journeys: journey.list(),
              availableActions: computeAvailableJourneyActions(updated),
              surface: buildJourneyA2UiSurface(updated),
            });
            return true;
          }
          if (subPath === "rewind") {
            const decisionId = typeof rec.decisionId === "string" ? rec.decisionId : "";
            const updated = await journey.rewindToDecision(decisionId, projectId);
            send(response, 200, {
              ok: true,
              journey: updated,
              journeys: journey.list(),
              availableActions: computeAvailableJourneyActions(updated),
              surface: buildJourneyA2UiSurface(updated),
            });
            return true;
          }
          if (subPath === "finish" || subPath === "approval/request") {
            const title = typeof rec.title === "string" && rec.title.trim() ? rec.title.trim() : undefined;
            const detail = typeof rec.detail === "string" && rec.detail.trim() ? rec.detail.trim() : undefined;
            const command = typeof rec.command === "string" && rec.command.trim() ? rec.command.trim() : undefined;
            const scope = rec.scope === "sandbox" ? "sandbox" : "outside";
            const updated = journey.requestFinish({ title, detail, command, scope, projectId });
            send(response, 200, {
              ok: true,
              journey: updated,
              journeys: journey.list(),
              availableActions: computeAvailableJourneyActions(updated),
              surface: buildJourneyA2UiSurface(updated),
            });
            return true;
          }
          if (subPath === "approval/decide") {
            const approvalId = typeof rec.approvalId === "string" ? rec.approvalId : "";
            const allow = rec.allow === true;
            const updated = journey.decideApproval(approvalId, allow, projectId);
            send(response, 200, {
              ok: true,
              journey: updated,
              journeys: journey.list(),
              availableActions: computeAvailableJourneyActions(updated),
              surface: buildJourneyA2UiSurface(updated),
            });
            return true;
          }
          if (subPath === "stop") {
            await serialize(() => journey.stop(projectId));
            const cur = journey.current();
            send(response, 200, {
              ok: true,
              journey: cur,
              journeys: journey.list(),
              availableActions: computeAvailableJourneyActions(cur),
            });
            return true;
          }
          send(response, 404, { error: "Unknown journey route" });
          return true;
        } catch (error) {
          send(response, 400, { error: error instanceof Error ? error.message : "Journey request failed" });
          return true;
        }
      }
      if (path === "/runner/workspace/forget") {
        const forgotten = admitForget(body);
        if (!forgotten) {
          send(response, 400, { error: "project id was rejected" });
          return true;
        }
        await serialize(async () => {
          await journey.stop(forgotten.id);
          removeProject(forgotten.id, store);
          send(response, 200, readWorkspace(store));
        });
        return true;
      }
      if (path === "/runner/decide") {
        const parsed = DecideBody.safeParse(body);
        if (!parsed.success) {
          send(response, 400, { error: "Invalid decision request." });
          return true;
        }
        const decision = await classify(parsed.data, tieBreak);
        send(response, 200, { decision });
        return true;
      }
      if (path === "/runner/predict") {
        const parsed = PredictBody.safeParse(body);
        if (!parsed.success) {
          send(response, 400, { error: "Invalid prediction request." });
          return true;
        }
        const baseSnap: Snapshot = {
          ...emptySnapshot(),
          text: parsed.data.text,
          ...(parsed.data.type && isAppType(parsed.data.type) ? { type: parsed.data.type } : {}),
          answers: (parsed.data.answers as Snapshot["answers"]) ?? {},
          decisions: parsed.data.decisions ?? [],
          suggestions: parsed.data.suggestions ?? {},
        };
        const initial = predictBoardAnswers(baseSnap);
        const hints: Partial<Record<string, ExternalPredictionHint>> = {};
        const activeAgent = runner ? (runner.label ?? agent ?? null) : null;
        // Consult the runner's decision model / tie-break on real unknowns only; never auto-approve consequential ops.
        for (const unknownCard of initial.unknownCards) {
          const decision = await classify(
            {
              agent: activeAgent ?? "board",
              kind: "edit",
              title: `Predict ${unknownCard}`,
              detail: parsed.data.text,
              mode: "supervised",
            },
            tieBreak,
          );
          if (decision.lane === "si" && decision.verdict === "allow") {
            const candidate =
              unknownCard === "type"
                ? initial.type
                : (initial.gaps.find((g) => g.card === unknownCard) ??
                  (unknownCard === "who" || unknownCard === "hold" || unknownCard === "reach"
                    ? initial.questions[unknownCard]
                    : undefined));
            if (candidate) {
              hints[unknownCard] = {
                choice: candidate.choice,
                confidence: Math.max(candidate.confidence, 0.78),
                source: activeAgent ? "si-acp" : "decision-model",
                reason: decision.reason,
              };
            }
          }
        }
        const plan = predictBoardAnswers(baseSnap, hints);
        send(response, 200, { ok: true, plan, hints, activeAgent });
        return true;
      }
      if (path === "/runner/voice/transcribe") {
        const parsed = TranscribeBody.safeParse(body);
        if (!parsed.success) {
          send(response, 400, { error: "Invalid audio payload for transcription." });
          return true;
        }
        try {
          const text = await voice.transcribe(
            Float32Array.from(parsed.data.samples),
            parsed.data.sampleRate,
            parsed.data.model,
          );
          send(response, 200, { text });
        } catch (error) {
          send(response, 502, { error: error instanceof Error ? error.message : "Runner transcription failed." });
        }
        return true;
      }
      if (path === "/runner/voice/speak") {
        const parsed = SpeakBody.safeParse(body);
        if (!parsed.success) {
          send(response, 400, { error: "Invalid speech synthesis request." });
          return true;
        }
        try {
          const { wav, sampleRate } = await voice.speak(parsed.data.text, {
            rate: parsed.data.rate,
            voice: parsed.data.voice,
          });
          response.writeHead(200, {
            "content-type": "audio/wav",
            "x-sample-rate": String(sampleRate),
            "cache-control": "no-store",
          });
          response.end(Buffer.from(wav));
        } catch (error) {
          send(response, 502, { error: error instanceof Error ? error.message : "Runner speech synthesis failed." });
        }
        return true;
      }
      const [status, payload] = await post(path, body);
      send(response, status, payload);
      return true;
    },
    flushed() {
      return history.flush();
    },
    async close() {
      await journey.dispose();
      folder.dispose();
      if (coordinator.getSnapshot().can({ type: "CLOSE" })) coordinator.send({ type: "CLOSE" });
      clearIdle();
      await runner?.stop();
      if (coordinator.getSnapshot().matches("stopping")) coordinator.send({ type: "STOPPED" });
      coordinator.stop();
      await history.flush();
      for (const stream of streams) stream.end();
      streams.clear();
    },
  };
}
