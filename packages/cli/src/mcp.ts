import {
  applyOp,
  canonical,
  emptySnapshot,
  needsConfirm,
  handoffOf,
  opSchemas,
  parseOp,
  type Snapshot,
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

const IRREVERSIBLE_RE = /\b(?:delete|remove|rm|reset|force push|drop|wipe|destroy)\b/i;

export function mcpTools() {
  return [HANDOFF_TOOL, ROUTE_DECISION_TOOL, ...opSchemas()];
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
