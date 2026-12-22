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
