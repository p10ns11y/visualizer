import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createStageRoutes } from "@p10ns11y/runner";
import { emptySnapshot } from "@p10ns11y/sdk";
import { test } from "vite-plus/test";
import { mcpLine, mcpLineLive, mcpTools } from "./mcp";

function payload(reply: { result?: unknown } | undefined): Record<string, unknown> {
  const result = reply?.result as { content?: { text?: string }[] } | undefined;
  return JSON.parse(result?.content?.[0]?.text ?? "{}") as Record<string, unknown>;
}

const call = (name: string, args: unknown) =>
  JSON.stringify({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name, arguments: args } });

test("stage_catalog and stage_render are listed and say the runner is needed when offline", () => {
  const names = mcpTools().map((tool) => tool.name);
  assert.ok(names.includes("stage_catalog") && names.includes("stage_render"));
  const body = payload(
    mcpLine(emptySnapshot(), call("stage_render", { stage: "composing", component: "review", spec: null })).reply,
  );
  assert.equal(body.error, "RUNNER_UNAVAILABLE");
});

test("an agent's stage_render goes through the runner's admit-then-render route and is refused outside the catalog", async () => {
  const routes = createStageRoutes(() => emptySnapshot());
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (!(await routes.handle(req, res, url.pathname))) res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const bridge = { url: new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}`), token: "t" };
  try {
    const spec = {
      root: "c",
      elements: { c: { type: "Card", props: { title: "From MCP", description: null }, children: [] } },
    };
    const okTurn = await mcpLineLive(
      bridge,
      emptySnapshot(),
      call("stage_render", { stage: "handedOff", component: "handoff", spec }),
    );
    const ok = payload(okTurn.reply);
    assert.equal(ok.ok, true);
    assert.match(String(ok.html), /From MCP/);
    const bad = await mcpLineLive(
      bridge,
      emptySnapshot(),
      call("stage_render", {
        stage: "handedOff",
        component: "handoff",
        spec: { root: "c", elements: { c: { type: "iframe", props: {}, children: [] } } },
      }),
    );
    assert.equal(payload(bad.reply).ok, false);
    const catalog = payload((await mcpLineLive(bridge, emptySnapshot(), call("stage_catalog", {}))).reply);
    assert.ok(Array.isArray(catalog.components));
  } finally {
    routes.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
