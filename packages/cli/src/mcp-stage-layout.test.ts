import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { mcpLine, mcpLineAsync, mcpTools } from "./mcp";
import { emptySnapshot } from "@p10ns11y/sdk";

function payload(reply: { result?: unknown } | undefined): unknown {
  const result = reply?.result as { content?: { text?: string }[] } | undefined;
  return JSON.parse(result?.content?.[0]?.text ?? "{}");
}

test("stage_layout is listed and returns the committed composing 1280 row", async () => {
  assert.ok(mcpTools().some((tool) => tool.name === "stage_layout"));
  const turn = mcpLine(
    emptySnapshot(),
    JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "stage_layout", arguments: { stage: "composing", viewport: 1280 } },
    }),
  );
  const body = payload(turn.reply) as { solver?: string; row?: { stage?: string; viewport?: number } };
  assert.equal(body.solver, "gecode");
  assert.equal(body.row?.stage, "composing");
  assert.equal(body.row?.viewport, 1280);
});

test("stage_layout resolve re-solves in memory and does not change the committed row", async () => {
  const before = mcpLine(
    emptySnapshot(),
    JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "stage_layout", arguments: { stage: "reviewing", viewport: 320 } },
    }),
  );
  const committed = payload(before.reply) as { row: unknown };
  const resolved = await mcpLineAsync(
    emptySnapshot(),
    JSON.stringify({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "stage_layout", arguments: { stage: "reviewing", viewport: 320, resolve: true } },
    }),
  );
  const body = payload(resolved.reply) as { committed?: unknown; resolved?: unknown; diff?: { changed?: string[] } };
  assert.deepEqual(body.committed, committed.row);
  assert.ok(body.resolved);
  assert.ok(body.diff);
});

test("stage_layout rejects extra input keys", async () => {
  const turn = await mcpLineAsync(
    emptySnapshot(),
    JSON.stringify({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "stage_layout", arguments: { stage: "composing", viewport: 1280, extra: true } },
    }),
  );
  assert.equal(turn.reply?.error?.code, -32602);
  assert.equal(turn.reply?.error?.message, 'unknown input key "extra"');
});
