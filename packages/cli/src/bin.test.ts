import assert from "node:assert/strict";
import { emptySnapshot } from "@p10ns11y/sdk";
import { test } from "vitest";
import { promptFromArgv } from "./bin";
import { PARSE_ERROR, mcpLine, mcpTools } from "./mcp";

test("a closed prompt prints the handoff and an open one prints the gap", () => {
  const closed = promptFromArgv(["-p", "a bakery order web app", "--pick", "webApp", "--answer", "who=users", "--answer", "hold=files", "--answer", "reach=page"]);
  assert.equal(closed.code, 0);
  assert.match(closed.stdout, /"model":"unset"/);

  const open = promptFromArgv(["-p", "a bakery order web app", "--pick", "webApp", "--answer", "who=users", "--answer", "hold=records", "--answer", "reach=page"]);
  assert.equal(open.code, 2);
  assert.match(open.stdout, /auth/);
});

function rpc(id: number, method: string, params?: unknown) {
  return JSON.stringify({ jsonrpc: "2.0", id, method, params });
}

test("the stdio server adds a sheet note and reads it back in the handoff", () => {
  let turn = mcpLine(emptySnapshot(), rpc(1, "tools/call", { name: "sheet_add", arguments: { sheet: "system", text: "Orders database", x: 10, y: 20 } }));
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
  const turn = mcpLine(emptySnapshot(), rpc(4, "tools/call", { name: "sheet_add", arguments: { sheet: "ghost", text: "x" } }));
  assert.match(JSON.stringify(turn.reply), /Unknown sheet: ghost/);
  assert.deepEqual(turn.state.items, []);
});

test("an agent cannot hand off or start over on its own", () => {
  const turn = mcpLine(emptySnapshot(), rpc(5, "tools/call", { name: "hand_off", arguments: {} }));
  assert.match(JSON.stringify(turn.reply), /CONFIRM_HUMAN_ONLY/);
});

test("every tool publishes a real input schema", () => {
  for (const tool of mcpTools()) {
    assert.equal((tool.inputSchema as { type?: string }).type, "object", tool.name);
  }
  const note = mcpTools().find((tool) => tool.name === "sheet_add");
  assert.ok(note);
  assert.deepEqual((note.inputSchema as { required?: string[] }).required, ["text"]);
});
