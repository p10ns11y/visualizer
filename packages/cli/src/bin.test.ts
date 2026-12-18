import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  applyConfirm,
  applyOp,
  canonical,
  emptySnapshot,
  handoffOf,
  hashMaterial,
  parseOp,
  type Handoff,
  type Snapshot,
} from "@p10ns11y/sdk";
import { test } from "vite-plus/test";
import { promptFromArgv } from "./bin";
import { PARSE_ERROR, mcpLine, mcpTools } from "./mcp";

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function toolPayload(reply: ReturnType<typeof mcpLine>["reply"]): unknown {
  const result = reply?.result as { content?: { text?: string }[] } | undefined;
  return JSON.parse(result?.content?.[0]?.text ?? "{}");
}

test("a closed prompt prints the handoff and an open one prints the gap", () => {
  const closed = promptFromArgv([
    "-p",
    "a bakery order web app",
    "--pick",
    "webApp",
    "--answer",
    "who=users",
    "--answer",
    "hold=files",
    "--answer",
    "reach=page",
  ]);
  assert.equal(closed.code, 0);
  assert.match(closed.stdout, /"model":"unset"/);

  const open = promptFromArgv([
    "-p",
    "a bakery order web app",
    "--pick",
    "webApp",
    "--answer",
    "who=users",
    "--answer",
    "hold=records",
    "--answer",
    "reach=page",
  ]);
  assert.equal(open.code, 2);
  assert.match(open.stdout, /auth/);
});

function rpc(id: number, method: string, params?: unknown) {
  return JSON.stringify({ jsonrpc: "2.0", id, method, params });
}

test("the stdio server adds a sheet note and reads it back in the handoff", () => {
  let turn = mcpLine(
    emptySnapshot(),
    rpc(1, "tools/call", {
      name: "sheet_add",
      arguments: { sheet: "system", text: "Orders database", x: 10, y: 20 },
    }),
  );
  assert.equal(turn.state.items[0]?.text, "Orders database");
  turn = mcpLine(turn.state, rpc(2, "tools/call", { name: "handoff", arguments: {} }));
  assert.match(JSON.stringify(turn.reply), /Orders database/);
});

test("a line that is not JSON gets a parse error and the server keeps going", () => {
  const bad = mcpLine(emptySnapshot(), "not json");
  assert.equal(bad.reply?.error?.code, PARSE_ERROR);
  const next = mcpLine(bad.state, rpc(3, "ping"));
  assert.deepEqual(next.reply?.result, {});
});

test("a note on a sheet that does not exist is refused", () => {
  const turn = mcpLine(
    emptySnapshot(),
    rpc(4, "tools/call", { name: "sheet_add", arguments: { sheet: "ghost", text: "x" } }),
  );
  assert.match(JSON.stringify(turn.reply), /Unknown sheet: ghost/);
  assert.deepEqual(turn.state.items, []);
});

test("an agent cannot hand off, start over, or confirm on its own", () => {
  const handOff = mcpLine(
    emptySnapshot(),
    rpc(5, "tools/call", { name: "hand_off", arguments: {} }),
  );
  assert.match(JSON.stringify(handOff.reply), /CONFIRM_HUMAN_ONLY/);

  const suggested = mcpLine(
    emptySnapshot(),
    rpc(6, "tools/call", { name: "pick", arguments: { appType: "webApp" } }),
  );
  const confirm = mcpLine(
    suggested.state,
    rpc(7, "tools/call", { name: "confirm", arguments: { card: "type" } }),
  );
  assert.match(JSON.stringify(confirm.reply), /CONFIRM_HUMAN_ONLY/);
  assert.equal(confirm.state.type, undefined);
  assert.deepEqual(confirm.state.suggestions.type, { choice: "webApp", by: "agent" });
});

test("MCP and human UI ops produce the same handoff SHA-256 for the same steps (AC-08)", () => {
  const steps: { name: string; input: Record<string, unknown>; confirmCard?: string }[] = [
    { name: "prompt", input: { text: "a bakery order web app" } },
    { name: "pick", input: { appType: "webApp" }, confirmCard: "type" },
    { name: "answer", input: { id: "who", choice: "users" }, confirmCard: "who" },
    { name: "answer", input: { id: "hold", choice: "records" }, confirmCard: "hold" },
    { name: "answer", input: { id: "reach", choice: "page" }, confirmCard: "reach" },
    { name: "decide", input: { card: "auth", choice: "email" }, confirmCard: "auth" },
    { name: "sheet_add", input: { sheet: "system", text: "Orders database", x: 10, y: 20 } },
  ];

  // MCP path: every agent pick lands in suggestions with by: "agent" until human confirmation.
  let mcpState: Snapshot = emptySnapshot();
  let nextId = 10;
  for (const step of steps) {
    const turn = mcpLine(
      mcpState,
      rpc(nextId++, "tools/call", { name: step.name, arguments: step.input }),
    );
    assert.equal((toolPayload(turn.reply) as { ok?: boolean }).ok, true);
    mcpState = turn.state;
    if (step.confirmCard) {
      assert.equal(mcpState.suggestions[step.confirmCard]?.by, "agent");
      const blocked = mcpLine(
        mcpState,
        rpc(nextId++, "tools/call", { name: "confirm", arguments: { card: step.confirmCard } }),
      );
      assert.equal((toolPayload(blocked.reply) as { error?: string }).error, "CONFIRM_HUMAN_ONLY");
      const confirmed = applyConfirm(mcpState, step.confirmCard);
      assert.equal(confirmed.error, undefined);
      mcpState = confirmed.state;
    }
  }
  const mcpReply = mcpLine(
    mcpState,
    rpc(nextId++, "tools/call", { name: "handoff", arguments: {} }),
  );
  const mcpExport = toolPayload(mcpReply.reply) as { handoff: Handoff; open: string[] };

  // Human UI path: identical op calls with actor "human".
  let uiState: Snapshot = emptySnapshot();
  for (const step of steps) {
    const parsed = parseOp(step.name, step.input);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) continue;
    const result = applyOp(uiState, parsed.call, "human");
    assert.equal(result.error, undefined);
    uiState = result.state;
  }
  const uiExport = handoffOf(uiState);

  assert.deepEqual(mcpExport.open, []);
  assert.deepEqual(uiExport.open, []);
  assert.equal(sha256(canonical(mcpExport.handoff)), sha256(canonical(uiExport.handoff)));
  assert.equal(sha256(hashMaterial(mcpExport.handoff)), sha256(hashMaterial(uiExport.handoff)));
});

test("every tool publishes a real input schema", () => {
  for (const tool of mcpTools()) {
    assert.equal((tool.inputSchema as { type?: string }).type, "object", tool.name);
  }
  const note = mcpTools().find((tool) => tool.name === "sheet_add");
  assert.ok(note);
  assert.deepEqual((note.inputSchema as { required?: string[] }).required, ["text"]);
});
