import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  COMMITTED_STAGE_LAYOUT,
  STAGE_CATALOG_TOOL,
  STAGE_LAYOUT_TOOL,
  STAGE_RENDER_TOOL,
  applyOp,
  canonical,
  diffStageLayoutRows,
  emptySnapshot,
  findStageLayoutRow,
  needsConfirm,
  handoffOf,
  opSchemas,
  parseOp,
  parseStageLayoutQuery,
  type Snapshot,
  type StageLayoutTable,
} from "@p10ns11y/sdk";
import { MCP_PROPOSAL_BYTE_CAP, parseLoopbackRunnerUrl } from "@p10ns11y/runner";

type Id = string | number | null;
type Reply = { jsonrpc: "2.0"; id: Id; result?: unknown; error?: { code: number; message: string } };

export const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;

const HANDOFF_TOOL = {
  name: "handoff",
  description: "Read the current handoff and the ids that are still open. Changes nothing.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
};

const ROUTE_DECISION_TOOL = {
  name: "route_decision",
  description: "Classify whether a proposed action is reversible or requires human confirmation. Changes nothing.",
  inputSchema: {
    type: "object",
    properties: {
      title: { type: "string", description: "Proposed action summary." },
      detail: { type: "string", description: "Optional details." },
    },
    required: ["title"],
    additionalProperties: false,
  },
};

// [SPIKE][journey] An agent drives the same journey a person sees: read it (status, path, next actions), start
// one, and take any of its next actions. All three go through the runner's /runner/journey routes.
const JOURNEY_STATE_TOOL = {
  name: "journey_state",
  description:
    "Read the live Visualizer journey: the stage, one status line, the path, what SI made so far, the running app, and the next actions you can take with journey_act. Changes nothing.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
};

const JOURNEY_START_TOOL = {
  name: "journey_start",
  description:
    "Start a Visualizer journey from one prompt. SI understands it, shapes it and builds a running app; nothing asks first. Stops any journey already running.",
  inputSchema: {
    type: "object",
    properties: {
      prompt: { type: "string", minLength: 3, maxLength: 2000, description: "What to make, in a sentence." },
    },
    required: ["prompt"],
    additionalProperties: false,
  },
};

const JOURNEY_ACT_TOOL = {
  name: "journey_act",
  description:
    "Take one of the journey's next actions (ids from journey_state.actions): pick_design, change, ask, finish, retry or stop. Pass `input` when the action names one.",
  inputSchema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["pick_design", "change", "ask", "finish", "retry", "stop"] },
      input: { type: "string", maxLength: 2000 },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

const JOURNEY_TOOLS = new Set([JOURNEY_STATE_TOOL.name, JOURNEY_START_TOOL.name, JOURNEY_ACT_TOOL.name]);

type JourneyRead = {
  journey?: {
    id?: string;
    phase?: string;
    prompt?: string;
    brief?: unknown;
    design?: string;
    designs?: { id: string; name: string }[];
    check?: { passed?: number; failed?: number };
    app?: { url?: string };
    approval?: { title?: string };
    made?: unknown;
    risks?: unknown[];
    files?: string[];
    error?: string;
  } | null;
  stage?: string;
  status?: string;
  path?: unknown;
  actions?: unknown;
};

/** A compact read of the journey: the facts and the next actions, not the whole snapshot. */
export function journeySummary(read: JourneyRead | null | undefined) {
  const j = read?.journey;
  return {
    stage: read?.stage ?? "start",
    status: read?.status ?? "",
    path: read?.path ?? [],
    actions: read?.actions ?? [],
    journey: j
      ? {
          id: j.id,
          prompt: j.prompt,
          brief: j.brief,
          look: j.designs?.find((d) => d.id === j.design)?.name,
          looks: j.designs?.map((d) => ({ id: d.id, name: d.name })),
          tests: j.check,
          running: j.app?.url,
          waitsForPerson: j.approval?.title,
          made: j.made,
          risks: j.risks,
          files: j.files,
          error: j.error,
        }
      : null,
  };
}

const IRREVERSIBLE_RE = /\b(?:delete|remove|rm|reset|force push|drop|wipe|destroy)\b/i;

export function mcpTools() {
  return [
    HANDOFF_TOOL,
    ROUTE_DECISION_TOOL,
    JOURNEY_STATE_TOOL,
    JOURNEY_START_TOOL,
    JOURNEY_ACT_TOOL,
    STAGE_LAYOUT_TOOL,
    STAGE_CATALOG_TOOL,
    STAGE_RENDER_TOOL,
    ...opSchemas(),
  ];
}

function repoRootFrom(start: string): string {
  let dir = start;
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(dir, "stage-layout.json"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error("stage-layout.json is missing");
}

function readCommittedTable(): StageLayoutTable {
  return COMMITTED_STAGE_LAYOUT;
}

async function resolveStageLayout(stage: string, viewport: number) {
  const root = repoRootFrom(resolve(fileURLToPath(new URL(".", import.meta.url))));
  const generator = await import(pathToFileURL(join(root, "scripts/gen-stage-layout.mjs")).href);
  const rows = (await generator.solveViewportRows(viewport)) as StageLayoutTable["rows"];
  const resolved = rows.find((row) => row.stage === stage && row.viewport === viewport);
  if (!resolved) throw new Error("resolved stage layout row is missing");
  return resolved;
}

async function stageLayoutPayload(args: unknown) {
  const parsed = parseStageLayoutQuery(args ?? {});
  if (!parsed.ok) return { error: parsed.error };
  const table = readCommittedTable();
  const committed = findStageLayoutRow(table, parsed.query.stage, parsed.query.viewport);
  if (!committed) return { error: "committed stage layout row is missing" };
  if (!parsed.query.resolve) {
    return {
      solver: table.solver,
      solverVersion: table.solverVersion,
      row: committed,
    };
  }
  const resolved = await resolveStageLayout(parsed.query.stage, parsed.query.viewport);
  return {
    solver: table.solver,
    solverVersion: table.solverVersion,
    committed,
    resolved,
    diff: diffStageLayoutRows(committed, resolved),
  };
}

function ok(id: Id, result: unknown): Reply {
  return { jsonrpc: "2.0", id, result };
}

function fail(id: Id, code: number, message: string): Reply {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function text(id: Id, payload: unknown, isError = false): Reply {
  return ok(id, { content: [{ type: "text", text: canonical(payload) }], ...(isError ? { isError: true } : {}) });
}

type Request = { id?: Id; method: string; params?: { name?: unknown; arguments?: unknown } };

function readRequest(raw: unknown): Request | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.method !== "string") return undefined;
  const id = typeof r.id === "string" || typeof r.id === "number" || r.id === null ? r.id : undefined;
  const params = typeof r.params === "object" && r.params !== null ? (r.params as Request["params"]) : undefined;
  return { id, method: r.method, params };
}

export type McpTurn = { state: Snapshot; reply?: Reply };

export function mcpLine(state: Snapshot, line: string): McpTurn {
  if (!line.trim()) return { state };
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch {
    return { state, reply: fail(null, PARSE_ERROR, "Parse error") };
  }
  const request = readRequest(raw);
  if (!request) return { state, reply: fail(null, INVALID_REQUEST, "Invalid Request") };
  const turn = dispatch(state, request);
  return request.id === undefined ? { state: turn.state } : turn;
}

function dispatch(state: Snapshot, { id = null, method, params }: Request): McpTurn {
  switch (method) {
    case "initialize":
      return {
        state,
        reply: ok(id, {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "visualizer", version: "0.0.1" },
        }),
      };
    case "notifications/initialized":
      return { state };
    case "ping":
      return { state, reply: ok(id, {}) };
    case "tools/list":
      return { state, reply: ok(id, { tools: mcpTools() }) };
    case "tools/call":
      return call(state, id, params);
    default:
      return { state, reply: fail(id, METHOD_NOT_FOUND, `Method not found: ${method}`) };
  }
}

function call(state: Snapshot, id: Id, params: Request["params"]): McpTurn {
  const name = typeof params?.name === "string" ? params.name : "";
  if (name === HANDOFF_TOOL.name) {
    const { handoff, open } = handoffOf(state);
    return { state, reply: text(id, { handoff, open }) };
  }
  if (name === STAGE_CATALOG_TOOL.name || name === STAGE_RENDER_TOOL.name || JOURNEY_TOOLS.has(name)) {
    return {
      state,
      reply: text(
        id,
        {
          ok: false,
          error: "RUNNER_UNAVAILABLE",
          detail: `${JOURNEY_TOOLS.has(name) ? "journey tools need" : "stage tools need"} a running board (pnpm dev or pnpm start).`,
        },
        true,
      ),
    };
  }
  if (name === STAGE_LAYOUT_TOOL.name) {
    const parsed = parseStageLayoutQuery(params?.arguments ?? {});
    if (!parsed.ok) return { state, reply: fail(id, INVALID_PARAMS, parsed.error) };
    if (parsed.query.resolve) {
      return {
        state,
        reply: text(id, { ok: false, error: "RESOLVE_ASYNC", detail: "resolve runs on the async MCP path." }, true),
      };
    }
    const table = readCommittedTable();
    const row = findStageLayoutRow(table, parsed.query.stage, parsed.query.viewport);
    if (!row) return { state, reply: fail(id, INVALID_PARAMS, "committed stage layout row is missing") };
    return {
      state,
      reply: text(id, { solver: table.solver, solverVersion: table.solverVersion, row }),
    };
  }
  if (name === ROUTE_DECISION_TOOL.name) {
    const args = (params?.arguments ?? {}) as { title?: unknown; detail?: unknown };
    const title = typeof args.title === "string" ? args.title.trim() : "";
    if (!title) return { state, reply: fail(id, INVALID_PARAMS, "title is required") };
    const detail = typeof args.detail === "string" ? args.detail : "";
    const risky = IRREVERSIBLE_RE.test(`${title} ${detail}`);
    return {
      state,
      reply: text(id, {
        verdict: risky ? "ask" : "allow",
        lane: risky ? "human" : "rule",
        reason: risky
          ? "This can delete, remove, or reset something, so a person has to allow it."
          : "Reversible action allowed by deterministic rules.",
      }),
    };
  }
  const parsed = parseOp(name, params?.arguments ?? {});
  if (!parsed.ok) return { state, reply: fail(id, INVALID_PARAMS, parsed.error) };
  if (needsConfirm(parsed.call)) {
    return {
      state,
      reply: text(
        id,
        { ok: false, error: "CONFIRM_HUMAN_ONLY", detail: `${name} needs the person to confirm it in the app.` },
        true,
      ),
    };
  }
  const result = applyOp(state, parsed.call, "agent");
  if (result.error) return { state, reply: text(id, { ok: false, error: result.error }, true) };
  return { state: result.state, reply: text(id, { ok: true, open: handoffOf(result.state).open }) };
}

export function freshState(): Snapshot {
  return emptySnapshot();
}

export type RunnerBridge = { url: URL; token: string };

export function readRunnerBridge(env: NodeJS.ProcessEnv = process.env): RunnerBridge | { error: string } | undefined {
  const urlRaw = env.VISUALIZER_RUNNER_URL;
  const token = env.VISUALIZER_RUNNER_TOKEN;
  if (!urlRaw && !token) return undefined;
  if (!urlRaw || !token) return { error: "runner bridge is incomplete" };
  const url = parseLoopbackRunnerUrl(urlRaw);
  if (!url) return { error: "runner url must be http://127.0.0.1" };
  if (token.length < 16) return { error: "runner token is invalid" };
  return { url, token };
}

async function runnerFetch(
  bridge: RunnerBridge,
  path: string,
  init: { method: string; body?: string },
): Promise<{ status: number; json: unknown }> {
  const target = new URL(path, bridge.url);
  if (target.hostname !== "127.0.0.1" || target.protocol !== "http:") {
    return { status: 400, json: { error: "runner url must be http://127.0.0.1" } };
  }
  const headers: Record<string, string> = { authorization: `Bearer ${bridge.token}` };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(target, { method: init.method, headers, body: init.body });
  const textBody = await response.text();
  try {
    return { status: response.status, json: JSON.parse(textBody) as unknown };
  } catch {
    return { status: response.status, json: { error: "runner reply was not JSON" } };
  }
}

async function liveCall(bridge: RunnerBridge, state: Snapshot, id: Id, params: Request["params"]): Promise<McpTurn> {
  const name = typeof params?.name === "string" ? params.name : "";
  if (name === HANDOFF_TOOL.name) {
    const reply = await runnerFetch(bridge, "/runner/mcp/board", { method: "GET" });
    if (reply.status !== 200) {
      return { state, reply: text(id, { ok: false, error: "RUNNER_UNAVAILABLE" }, true) };
    }
    const snapshot = (reply.json as { snapshot?: Snapshot }).snapshot ?? state;
    const { handoff, open } = handoffOf(snapshot);
    return { state: snapshot, reply: text(id, { handoff, open }) };
  }
  if (name === ROUTE_DECISION_TOOL.name) return call(state, id, params);
  if (name === STAGE_LAYOUT_TOOL.name) return callStageLayout(state, id, params);
  if (JOURNEY_TOOLS.has(name)) return journeyCall(bridge, state, id, name, params?.arguments);
  if (name === STAGE_CATALOG_TOOL.name || name === STAGE_RENDER_TOOL.name) {
    // The runner owns the catalog and the admit-then-render step; MCP only carries the call there.
    const reply =
      name === STAGE_CATALOG_TOOL.name
        ? await runnerFetch(bridge, "/runner/stage/catalog", { method: "GET" })
        : await runnerFetch(bridge, "/runner/stage/spec", {
            method: "POST",
            body: JSON.stringify(params?.arguments ?? {}),
          });
    return { state, reply: text(id, reply.json, reply.status !== 200) };
  }
  const parsed = parseOp(name, params?.arguments ?? {});
  if (!parsed.ok) return { state, reply: fail(id, INVALID_PARAMS, parsed.error) };
  const body = JSON.stringify({ name: parsed.call.name, arguments: parsed.call.input });
  if (Buffer.byteLength(body) > MCP_PROPOSAL_BYTE_CAP) {
    return { state, reply: text(id, { ok: false, error: "PAYLOAD_TOO_LARGE" }, true) };
  }
  const posted = await runnerFetch(bridge, "/runner/mcp/proposal", { method: "POST", body });
  if (posted.status === 401) return { state, reply: text(id, { ok: false, error: "RUNNER_TOKEN" }, true) };
  if (posted.status !== 200) {
    const error = (posted.json as { error?: string }).error ?? "proposal was rejected";
    return { state, reply: text(id, { ok: false, error }, true) };
  }
  return {
    state,
    reply: text(id, { ok: true, pending: true, proposal: (posted.json as { proposal?: unknown }).proposal }),
  };
}

async function journeyCall(
  bridge: RunnerBridge,
  state: Snapshot,
  id: Id,
  name: string,
  args: unknown,
): Promise<McpTurn> {
  const input = (typeof args === "object" && args !== null ? args : {}) as Record<string, unknown>;
  if (name === JOURNEY_START_TOOL.name) {
    if (typeof input.prompt !== "string" || input.prompt.trim().length < 3)
      return { state, reply: fail(id, INVALID_PARAMS, "prompt is required") };
    const started = await runnerFetch(bridge, "/runner/journey/start", {
      method: "POST",
      body: JSON.stringify({ prompt: input.prompt }),
    });
    return { state, reply: text(id, started.json, started.status >= 300) };
  }
  if (name === JOURNEY_ACT_TOOL.name) {
    if (typeof input.action !== "string") return { state, reply: fail(id, INVALID_PARAMS, "action is required") };
    const body = {
      action: input.action,
      ...(typeof input.input === "string" && input.input ? { input: input.input } : {}),
    };
    const acted = await runnerFetch(bridge, "/runner/journey/act", { method: "POST", body: JSON.stringify(body) });
    return { state, reply: text(id, acted.json, acted.status >= 300) };
  }
  const reply = await runnerFetch(bridge, "/runner/journey", { method: "GET" });
  if (reply.status !== 200) return { state, reply: text(id, { ok: false, error: "RUNNER_UNAVAILABLE" }, true) };
  return { state, reply: text(id, journeySummary(reply.json as JourneyRead)) };
}

async function callStageLayout(state: Snapshot, id: Id, params: Request["params"]): Promise<McpTurn> {
  const payload = await stageLayoutPayload(params?.arguments ?? {});
  if ("error" in payload) return { state, reply: fail(id, INVALID_PARAMS, String(payload.error)) };
  return { state, reply: text(id, payload) };
}

export async function mcpLineAsync(state: Snapshot, line: string): Promise<McpTurn> {
  if (!line.trim()) return { state };
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch {
    return { state, reply: fail(null, PARSE_ERROR, "Parse error") };
  }
  const request = readRequest(raw);
  if (!request) return { state, reply: fail(null, INVALID_REQUEST, "Invalid Request") };
  if (request.method === "tools/call" && request.params?.name === STAGE_LAYOUT_TOOL.name) {
    const turn = await callStageLayout(state, request.id ?? null, request.params);
    return request.id === undefined ? { state: turn.state } : turn;
  }
  const turn = dispatch(state, request);
  return request.id === undefined ? { state: turn.state } : turn;
}

export async function mcpLineLive(bridge: RunnerBridge, state: Snapshot, line: string): Promise<McpTurn> {
  if (!line.trim()) return { state };
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch {
    return { state, reply: fail(null, PARSE_ERROR, "Parse error") };
  }
  const request = readRequest(raw);
  if (!request) return { state, reply: fail(null, INVALID_REQUEST, "Invalid Request") };
  if (request.method !== "tools/call") {
    const turn = dispatch(state, request);
    return request.id === undefined ? { state: turn.state } : turn;
  }
  const turn = await liveCall(bridge, state, request.id ?? null, request.params);
  return request.id === undefined ? { state: turn.state } : turn;
}
