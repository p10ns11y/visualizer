import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { emptySnapshot } from "@p10ns11y/sdk";
import { createRunnerRoutes, type RunnerRoutes } from "@p10ns11y/runner";
import { test } from "vite-plus/test";
import { mcpLineLive, readRunnerBridge } from "./mcp";

function rpc(id: number, name: string, args: unknown) {
  return JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
}

test("readRunnerBridge stays unset, fails closed, and accepts loopback only", () => {
  assert.equal(readRunnerBridge({}), undefined);
  assert.deepEqual(readRunnerBridge({ VISUALIZER_RUNNER_URL: "http://127.0.0.1:4317" }), {
    error: "runner bridge is incomplete",
  });
  assert.deepEqual(
    readRunnerBridge({ VISUALIZER_RUNNER_URL: "http://localhost:4317", VISUALIZER_RUNNER_TOKEN: "a".repeat(32) }),
    {
      error: "runner url must be http://127.0.0.1",
    },
  );
  const ok = readRunnerBridge({
    VISUALIZER_RUNNER_URL: "http://127.0.0.1:4317",
    VISUALIZER_RUNNER_TOKEN: "a".repeat(32),
  });
  assert.ok(ok && !("error" in ok));
});

test("live MCP mutating calls file pending agent proposals and keep local snapshot", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "cli-mcp-"));
  const routes: RunnerRoutes = createRunnerRoutes({}, () => {}, { store: { dataDir }, runs: { dataDir } });
  const server: Server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (!(await routes.handle(req, res, url.pathname))) res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  const bridge = { url: new URL(`http://127.0.0.1:${port}`), token: routes.mcpToken };
  const start = emptySnapshot();
  const turn = await mcpLineLive(bridge, start, rpc(1, "prompt", { text: "from agent" }));
  const payload = JSON.parse(
    ((turn.reply?.result as { content?: { text?: string }[] })?.content?.[0]?.text ?? "{}") as string,
  ) as { ok?: boolean; pending?: boolean; proposal?: { by?: string } };
  assert.equal(payload.ok, true);
  assert.equal(payload.pending, true);
  assert.equal(payload.proposal?.by, "agent");
  assert.equal(turn.state.text, start.text);
  const denied = await mcpLineLive(
    { url: bridge.url, token: "b".repeat(32) },
    start,
    rpc(2, "prompt", { text: "nope" }),
  );
  assert.match(JSON.stringify(denied.reply), /RUNNER_TOKEN/);

  // Journey MCP tools: read idle state with available actions, and reject irreversible approve without human sign-off.
  const stateTurn = await mcpLineLive(bridge, start, rpc(3, "journey_state", {}));
  const statePayload = JSON.parse(
    ((stateTurn.reply?.result as { content?: { text?: string }[] })?.content?.[0]?.text ?? "{}") as string,
  ) as { ok?: boolean; stage?: string; journeys?: unknown[]; availableActions?: Array<{ action: string }> };
  assert.equal(statePayload.ok, true);
  assert.equal(statePayload.stage, "idle");
  assert.ok(Array.isArray(statePayload.journeys));
  assert.equal(statePayload.availableActions?.[0]?.action, "start");

  const approveTurn = await mcpLineLive(bridge, start, rpc(4, "journey_act", { action: "approve" }));
  assert.match(JSON.stringify(approveTurn.reply), /CONFIRM_HUMAN_ONLY/);

  // Opening a saved older session enters the staged journey flow, and clearing browser session keeps it alive in the runner.
  const openRes = await fetch(`http://127.0.0.1:${port}/runner/journey/open-session`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      projectId: "saved-old-1",
      snapshot: { ...emptySnapshot(), type: "webApp", text: "Older saved board session" },
    }),
  });
  assert.equal(openRes.status, 200);
  const clearSessionRes = await fetch(`http://127.0.0.1:${port}/runner/workspace/session`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ currentId: null, snapshot: null }),
  });
  assert.equal(clearSessionRes.status, 200);
  const afterLeaveTurn = await mcpLineLive(bridge, start, rpc(5, "journey_state", { projectId: "saved-old-1" }));
  const afterLeave = JSON.parse(
    ((afterLeaveTurn.reply?.result as { content?: { text?: string }[] })?.content?.[0]?.text ?? "{}") as string,
  ) as { ok?: boolean; stage?: string; journey?: { projectId?: string } };
  assert.equal(afterLeave.ok, true);
  assert.equal(afterLeave.stage, "understanding");
  assert.equal(afterLeave.journey?.projectId, "saved-old-1");

  await routes.close();
  await new Promise((resolve) => server.close(resolve));
});
