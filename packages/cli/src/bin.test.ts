import assert from "node:assert/strict";
import { createVisualizer } from "@p10ns11y/sdk";
import { test } from "vitest";
import { mcpResponse, promptFromArgv } from "./bin";

test("a closed prompt prints the handoff and an open one prints the gap", () => {
  const closed = promptFromArgv(["-p", "a bakery order web app", "--pick", "webApp", "--answer", "who=users", "--answer", "hold=files", "--answer", "reach=page"]);
  assert.equal(closed.code, 0);
  assert.match(closed.stdout, /"model":"unset"/);

  const open = promptFromArgv(["-p", "a bakery order web app", "--pick", "webApp", "--answer", "who=users", "--answer", "hold=records", "--answer", "reach=page"]);
  assert.equal(open.code, 2);
  assert.match(open.stdout, /auth/);
});

test("the stdio server adds a sheet note", () => {
  const visualizer = createVisualizer();
  const listed = mcpResponse({ jsonrpc: "2.0", id: 1, method: "tools/list" }, visualizer);
  assert.ok(listed && JSON.stringify(listed).includes("sheet_add"));
  const added = mcpResponse(
    { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "sheet_add", arguments: { sheet: "system", text: "Orders database", x: 10, y: 20 } } },
    visualizer,
  );
  assert.ok(added);
  const handed = visualizer.handoff();
  assert.equal(handed.handoff.sheets?.[0]?.items[0]?.text, "Orders database");
});
