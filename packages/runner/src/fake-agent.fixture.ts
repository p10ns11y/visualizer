import { mkdtempSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { AcpAdapter, type McpServer } from "./acp";

// A small ACP agent in a real child process: one prompt asks to run a command, then ends the turn.
const AGENT = String.raw`
const mode = process.argv[2];
const fs = require("node:fs");
const rl = require("node:readline").createInterface({ input: process.stdin });
const send = (m) => process.stdout.write(JSON.stringify(m) + "\n");
const update = (u) => send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "s1", update: u } });
let promptId;
let prompts = [];
let serial = 0;
let turns = 0;
let mcp;
const record = (m, sessionId) => fs.appendFileSync("requests.log", JSON.stringify({ method: m.method, sessionId }) + "\n");
rl.on("line", (line) => {
  const m = JSON.parse(line);
  if (m.method && m.method !== "session/new") record(m, m.params && m.params.sessionId);
  if (m.method === "initialize") { if (mode === "mute") return; return send({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: mode === "reload" || mode === "reload-fail" || mode === "perm0", promptCapabilities: { image: mode === "images" } } } }); }
  if (m.method === "session/new") { mcp = m.params && m.params.mcpServers; fs.writeFileSync("session-new.json", JSON.stringify({ cwd: m.params && m.params.cwd, mcpServers: mcp })); if (mode === "silent") return record(m); serial += 1; record(m, "s" + serial); return send({ jsonrpc: "2.0", id: m.id, result: { sessionId: "s" + serial } }); }
  if (m.method === "session/load") {
    if (mode === "reload-fail") return send({ jsonrpc: "2.0", id: m.id, error: { code: -32001, message: "session not found" } });
    prompts = fs.existsSync("turns.json") ? JSON.parse(fs.readFileSync("turns.json", "utf8")) : [];
    fs.writeFileSync("loaded", "yes");
    fs.writeFileSync("session-load.json", JSON.stringify({ cwd: m.params && m.params.cwd, mcpServers: m.params && m.params.mcpServers }));
    return send({ jsonrpc: "2.0", id: m.id, result: {} });
  }
  if (m.method === "session/prompt" && mode === "perm0") {
    promptId = m.id;
    update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Need a decision." } });
    send({ jsonrpc: "2.0", id: 0, method: "session/request_permission", params: { sessionId: "s1", toolCall: { toolCallId: "t0", title: "npm test", kind: "execute" }, options: [{ optionId: "yes", kind: "allow_once" }, { optionId: "no", kind: "reject_once" }] } });
    return;
  }
  if (m.method === "session/prompt" && (mode === "follow" || mode === "drop" || mode === "reload" || mode === "reload-fail")) {
    const text = (m.params.prompt || []).map((block) => block.text || "").join("");
    const earlier = prompts.slice();
    prompts.push(text);
    fs.writeFileSync("turns.json", JSON.stringify(prompts));
    const loaded = fs.existsSync("loaded") ? " loaded" : "";
    const heard = (earlier.length ? "session " + m.params.sessionId + " saw " + earlier[0] : "session " + m.params.sessionId + " first") + loaded;
    update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: heard } });
    send({ jsonrpc: "2.0", id: m.id, result: { stopReason: "end_turn" } });
    if (mode !== "follow") setTimeout(() => process.exit(0), 40);
    return;
  }
  if (m.method === "session/prompt" && mode === "echo") {
    const text = (m.params.prompt || []).map((b) => (b.type === "text" ? b.text : "")).join("");
    update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text } });
    return send({ jsonrpc: "2.0", id: m.id, result: { stopReason: "end_turn" } });
  }
  if (m.method === "session/prompt" && mode === "servers") {
    update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "mcp:" + JSON.stringify(mcp) } });
    return send({ jsonrpc: "2.0", id: m.id, result: { stopReason: "end_turn" } });
  }
  if (m.method === "session/prompt" && mode === "record") {
    var markName = ["SECRET", "TOKEN"].join("_");
    update({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "mark " + process.env[markName] + " home " + require("node:os").homedir() + "/work" } });
    update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "recorded" } });
    return send({ jsonrpc: "2.0", id: m.id, result: { stopReason: "end_turn" } });
  }
  if (m.method === "session/prompt" && mode === "ok") {
    turns += 1;
    if (turns > 1) {
      update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Still here." } });
      return send({ jsonrpc: "2.0", id: m.id, result: { stopReason: "end_turn" } });
    }
  }
  if (m.method === "session/prompt" && (mode === "images" || mode === "text")) {
    update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: m.params.prompt.map((b) => b.type === "text" ? "text:" + b.text.length : b.type + ":" + b.mimeType).join(" ") } });
    return send({ jsonrpc: "2.0", id: m.id, result: { stopReason: "end_turn" } });
  }
  if (m.method === "session/prompt") {
    promptId = m.id;
    update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Running tests." } });
    send({ jsonrpc: "2.0", id: 90, method: "session/request_permission", params: { sessionId: "s1", toolCall: { toolCallId: "t1", title: "npm test", kind: "execute" }, options: [{ optionId: "yes", kind: "allow_once" }, { optionId: "no", kind: "reject_once" }] } });
    if (mode === "crash") setTimeout(() => process.exit(1), 20);
    return;
  }
  if (m.id === 90 || m.id === 0) {
    const allowed = m.result.outcome.optionId === "yes";
    update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: allowed ? " Passed." : " Skipped." } });
    send({ jsonrpc: "2.0", id: promptId, result: { stopReason: "end_turn" } });
    if (mode === "perm0") setTimeout(() => process.exit(0), 40);
  }
});
`;

export function agent(
  mode:
    | "ok"
    | "silent"
    | "mute"
    | "crash"
    | "images"
    | "text"
    | "follow"
    | "drop"
    | "reload"
    | "reload-fail"
    | "perm0"
    | "echo"
    | "servers"
    | "record",
  setupTimeoutMs?: number,
  dir = mkdtempSync(join(tmpdir(), "acp-")),
  mcpServers?: readonly McpServer[],
) {
  const file = join(dir, "agent.cjs");
  writeFileSync(file, AGENT);
  return new AcpAdapter({ label: "Fake", command: process.execPath, args: [file, mode] }, dir, {
    setupTimeoutMs,
    mcpServers,
  });
}

export async function until(check: () => boolean, ms = 3000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("condition not met in time");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

const LOOPBACK_HEADERS = {
  host: "127.0.0.1:4317",
  origin: "http://127.0.0.1:4317",
  "content-type": "application/json",
};

export function request(method: string, body?: unknown, headers: Record<string, string> = {}): IncomingMessage {
  return rawRequest(method, body === undefined ? undefined : JSON.stringify(body), headers);
}

export function rawRequest(method: string, body?: string, headers: Record<string, string> = {}): IncomingMessage {
  const stream = Readable.from(body === undefined ? [] : [Buffer.from(body)]) as unknown as IncomingMessage;
  stream.method = method;
  stream.headers = { ...LOOPBACK_HEADERS, ...headers };
  return stream;
}

export function response() {
  const frames: string[] = [];
  const reply = { status: 0, body: "" };
  const res = {
    writeHead: (status: number) => {
      reply.status = status;
      return res;
    },
    write: (chunk: string) => frames.push(chunk),
    end: (chunk?: string) => {
      reply.body = chunk ?? "";
    },
  } as unknown as ServerResponse;
  return { res, frames, reply };
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
