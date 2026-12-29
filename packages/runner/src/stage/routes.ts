// /runner/stage/* routes. Same guard as every other runner route (checkRequest runs first in server.ts):
// a person's browser and an agent's MCP or WebMCP call reach the same admit-then-render path.
import type { IncomingMessage, ServerResponse } from "node:http";
import { isStageId, type Snapshot } from "@p10ns11y/sdk";
import { STAGE_SPEC_LIMITS } from "./catalog";
import { StageSpecStore, admitStageSpec, renderStageSlot, stageCatalogPayload, stageStateOf } from "./render";

export type StageRoutes = {
  store: StageSpecStore;
  handle(request: IncomingMessage, response: ServerResponse, path: string): Promise<boolean>;
  close(): void;
};

function json(response: ServerResponse, status: number, body: unknown, timing?: number): void {
  const headers: Record<string, string> = { "content-type": "application/json", "cache-control": "no-store" };
  if (timing !== undefined) headers["server-timing"] = `render;dur=${timing}`;
  response.writeHead(status, headers);
  response.end(JSON.stringify(body));
}

async function readCapped(request: IncomingMessage, cap: number): Promise<Uint8Array | undefined> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += buffer.length;
    if (size > cap) return undefined;
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

export function createStageRoutes(snapshot: () => Snapshot): StageRoutes {
  const store = new StageSpecStore();
  const streams = new Set<ServerResponse>();
  const unsubscribe = store.subscribe((version) => {
    for (const stream of streams) stream.write(`data: ${JSON.stringify({ version })}\n\n`);
  });

  return {
    store,
    close() {
      unsubscribe();
      for (const stream of streams) stream.end();
      streams.clear();
    },
    async handle(request, response, path) {
      if (!path.startsWith("/runner/stage/")) return false;
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      if (request.method === "GET" && path === "/runner/stage/render") {
        const result = renderStageSlot(
          store,
          snapshot(),
          url.searchParams.get("stage"),
          url.searchParams.get("component"),
        );
        if ("error" in result) json(response, 400, result);
        else json(response, 200, result, result.renderMs);
        return true;
      }
      if (request.method === "GET" && path === "/runner/stage/catalog") {
        json(response, 200, stageCatalogPayload());
        return true;
      }
      if (request.method === "GET" && path === "/runner/stage/events") {
        response.writeHead(200, {
          "content-type": "text/event-stream",
          "cache-control": "no-store",
          connection: "keep-alive",
        });
        response.write(`data: ${JSON.stringify({ version: store.version })}\n\n`);
        streams.add(response);
        request.on("close", () => streams.delete(response));
        return true;
      }
      if (request.method === "POST" && path === "/runner/stage/spec") {
        // Envelope overhead on top of the spec cap.
        const bytes = await readCapped(request, STAGE_SPEC_LIMITS.bytes + 512);
        if (!bytes) {
          json(response, 413, { ok: false, issues: [`body is over ${STAGE_SPEC_LIMITS.bytes + 512} bytes`] });
          return true;
        }
        let body: unknown;
        try {
          body = JSON.parse(Buffer.from(bytes).toString("utf8") || "{}");
        } catch {
          json(response, 400, { ok: false, issues: ["body must be JSON"] });
          return true;
        }
        const stage = (body as { stage?: unknown } | null)?.stage;
        const state = isStageId(stage) ? stageStateOf(snapshot(), stage) : undefined;
        const admitted = admitStageSpec(body, state);
        if (!admitted.ok) {
          json(response, 400, { ok: false, issues: admitted.issues, catalog: stageCatalogPayload().rules });
          return true;
        }
        const version = store.set(admitted.stage, admitted.component, admitted.spec);
        const rendered = renderStageSlot(store, snapshot(), admitted.stage, admitted.component);
        json(response, 200, {
          ok: true,
          version,
          ...("error" in rendered ? {} : { html: rendered.html, source: rendered.source }),
        });
        return true;
      }
      json(response, 405, { error: "Unknown stage route" });
      return true;
    },
  };
}
