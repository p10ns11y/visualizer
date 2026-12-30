import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  COMMITTED_STAGE_LAYOUT,
  STAGE_LAYOUT_TOOL,
  applyOp,
  canonical,
  computeAvailableJourneyActions,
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

const JOURNEY_START_TOOL = {
  name: "journey_start",
  description:
    "Start a real SI-driven journey from a prompt or an existing local folder (Understanding -> Shaping -> Building -> Running).",
  inputSchema: {
    type: "object",
    properties: {
      prompt: { type: "string", description: "Plain description of the app to build." },
      folderPath: {
        type: "string",
        description: "Absolute path to an existing project folder to open in the journey.",
      },
      projectId: { type: "string", description: "Optional project id to bind this journey to." },
    },
    additionalProperties: false,
  },
};

const JOURNEY_STATE_TOOL = {
  name: "journey_state",
  description:
    "Read the active journey state (or a specific project's journey), current stage, status line, path, all active journeys, and available next actions. Changes nothing.",
  inputSchema: {
    type: "object",
    properties: {
      projectId: { type: "string", description: "Optional project id to inspect." },
    },
    additionalProperties: false,
  },
};

const JOURNEY_ACT_TOOL = {
  name: "journey_act",
  description:
    "Act on a running journey: focus, advance, pause, resume, choose_option, select_candidate, change, rewind, finish, decline, or stop. Approving an irreversible export requires human sign-off in the app.",
  inputSchema: {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: [
          "focus",
          "advance",
          "pause",
          "resume",
          "choose_option",
          "select_candidate",
          "change",
          "rewind",
          "finish",
          "approve",
          "decline",
          "stop",
        ],
      },
      projectId: { type: "string" },
      choiceId: { type: "string" },
      value: { type: "string" },
      candidateId: { type: "string" },
      text: { type: "string" },
      decisionId: { type: "string" },
      approvalId: { type: "string" },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

const IRREVERSIBLE_RE = /\b(?:delete|remove|rm|reset|force push|drop|wipe|destroy)\b/i;

export function mcpTools() {
  return [
    HANDOFF_TOOL,
    ROUTE_DECISION_TOOL,
    STAGE_LAYOUT_TOOL,
    JOURNEY_START_TOOL,
    JOURNEY_STATE_TOOL,
    JOURNEY_ACT_TOOL,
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
  if (name === JOURNEY_STATE_TOOL.name) {
    return {
      state,
      reply: text(id, {
        ok: true,
        stage: "idle",
        statusLine: "No runner bridge connected. Start Visualizer to run a live SI journey.",
        journey: null,
        availableActions: computeAvailableJourneyActions(null),
      }),
    };
  }
  if (name === JOURNEY_START_TOOL.name || name === JOURNEY_ACT_TOOL.name) {
    return {
      state,
      reply: text(
        id,
        { ok: false, error: "RUNNER_REQUIRED", detail: `${name} requires a running Visualizer server bridge.` },
        true,
      ),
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
  if (name === JOURNEY_STATE_TOOL.name) {
    const args = (params?.arguments ?? {}) as { projectId?: unknown };
    const projectId = typeof args.projectId === "string" && args.projectId.trim() ? args.projectId.trim() : undefined;
    const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : "";
    const reply = await runnerFetch(bridge, `/runner/mcp/journey${query}`, { method: "GET" });
    if (reply.status === 401) return { state, reply: text(id, { ok: false, error: "RUNNER_TOKEN" }, true) };
    if (reply.status !== 200) return { state, reply: text(id, { ok: false, error: "RUNNER_UNAVAILABLE" }, true) };
    return { state, reply: text(id, reply.json) };
  }
  if (name === JOURNEY_START_TOOL.name) {
    const args = (params?.arguments ?? {}) as { prompt?: unknown; folderPath?: unknown; projectId?: unknown };
    const prompt = typeof args.prompt === "string" ? args.prompt.trim() : "";
    const folderPath = typeof args.folderPath === "string" ? args.folderPath.trim() : "";
    const projectId = typeof args.projectId === "string" && args.projectId.trim() ? args.projectId.trim() : undefined;
    if (!prompt && !folderPath) return { state, reply: fail(id, INVALID_PARAMS, "prompt or folderPath is required") };
    const reply = await runnerFetch(bridge, "/runner/mcp/journey/start", {
      method: "POST",
      body: JSON.stringify({
        ...(prompt ? { prompt } : {}),
        ...(folderPath ? { folderPath } : {}),
        ...(projectId ? { projectId } : {}),
      }),
    });
    if (reply.status === 401) return { state, reply: text(id, { ok: false, error: "RUNNER_TOKEN" }, true) };
    if (reply.status !== 200) {
      const error = (reply.json as { error?: string }).error ?? "journey start failed";
      return { state, reply: text(id, { ok: false, error }, true) };
    }
    return { state, reply: text(id, reply.json) };
  }
  if (name === JOURNEY_ACT_TOOL.name) {
    const args = (params?.arguments ?? {}) as Record<string, unknown>;
    const action = typeof args.action === "string" ? args.action.trim() : "";
    if (!action) return { state, reply: fail(id, INVALID_PARAMS, "action is required") };
    if (action === "approve") {
      return {
        state,
        reply: text(
          id,
          {
            ok: false,
            error: "CONFIRM_HUMAN_ONLY",
            detail: "Approving an irreversible export requires the person in the app.",
          },
          true,
        ),
      };
    }
    const reply = await runnerFetch(bridge, "/runner/mcp/journey/act", {
      method: "POST",
      body: JSON.stringify(args),
    });
    if (reply.status === 401) return { state, reply: text(id, { ok: false, error: "RUNNER_TOKEN" }, true) };
    if (reply.status !== 200) {
      const error = (reply.json as { error?: string }).error ?? "journey action failed";
      return { state, reply: text(id, { ok: false, error }, true) };
    }
    return { state, reply: text(id, reply.json) };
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
