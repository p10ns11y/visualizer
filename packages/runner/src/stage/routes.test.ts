import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { emptySnapshot } from "@p10ns11y/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { checkRequest } from "../guard";
import { createStageRoutes, type StageRoutes } from "./routes";

type Reply = { status: number; body: string; timing?: string };

function call(
  port: number,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        host: "127.0.0.1",
        port,
        method,
        path,
        headers: { "content-type": "application/json", origin: `http://127.0.0.1:${port}`, ...headers },
      },
      (res) => {
        let text = "";
        res.on("data", (chunk: Buffer) => (text += chunk.toString()));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            body: text,
            timing: res.headers["server-timing"] as string | undefined,
          }),
        );
      },
    );
    req.on("error", reject);
    if (body !== undefined) req.write(typeof body === "string" ? body : JSON.stringify(body));
    req.end();
  });
}

describe("/runner/stage routes", () => {
  let server: Server;
  let routes: StageRoutes;
  let port = 0;

  beforeAll(async () => {
    routes = createStageRoutes(() => ({ ...emptySnapshot(), type: "website" }));
    server = createServer(async (req, res) => {
      const verdict = checkRequest(
        {
          method: req.method ?? "GET",
          host: req.headers.host,
          origin: req.headers.origin,
          fetchSite: req.headers["sec-fetch-site"] as string | undefined,
          contentType: req.headers["content-type"],
        },
        port,
      );
      if (!verdict.ok) return void res.writeHead(verdict.status).end(verdict.reason);
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (!(await routes.handle(req, res, url.pathname))) res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    routes.close();
    await new Promise((resolve) => server.close(resolve));
  });

  it("renders the default slot as HTML with a server-timing header", async () => {
    const reply = await call(port, "GET", "/runner/stage/render?stage=composing&component=review");
    expect(reply.status).toBe(200);
    const body = JSON.parse(reply.body) as { html: string; source: string };
    expect(body.source).toBe("default");
    expect(body.html).toContain('data-slot="card"');
    expect(body.html).toContain("website");
    expect(reply.timing).toMatch(/^render;dur=/);
  });

  it("takes an agent spec, then the person's next render shows it", async () => {
    const spec = {
      root: "card",
      elements: {
        card: { type: "Card", props: { title: "Agent says hi", description: null }, children: ["p"] },
        p: { type: "StatusPill", props: { label: "Ready", tone: "live" }, children: [] },
      },
    };
    const posted = await call(port, "POST", "/runner/stage/spec", { stage: "reviewing", component: "review", spec });
    expect(posted.status).toBe(200);
    const render = JSON.parse(
      (await call(port, "GET", "/runner/stage/render?stage=reviewing&component=review")).body,
    ) as { html: string; source: string };
    expect(render.source).toBe("agent");
    expect(render.html).toContain("Agent says hi");
  });

  it("refuses a spec outside the catalog with the issues and the rules", async () => {
    const posted = await call(port, "POST", "/runner/stage/spec", {
      stage: "reviewing",
      component: "review",
      spec: { root: "x", elements: { x: { type: "script", props: {}, children: [] } } },
    });
    expect(posted.status).toBe(400);
    const body = JSON.parse(posted.body) as { issues: string[]; catalog: string[] };
    expect(body.issues.length).toBeGreaterThan(0);
    expect(body.catalog.length).toBeGreaterThan(0);
  });

  it("refuses an oversized body and a cross-site write", async () => {
    const big = JSON.stringify({ stage: "composing", component: "review", spec: { pad: "x".repeat(40_000) } });
    expect((await call(port, "POST", "/runner/stage/spec", big)).status).toBe(413);
    const cross = await call(
      port,
      "POST",
      "/runner/stage/spec",
      { stage: "composing", component: "review", spec: null },
      { origin: "https://evil.example", "sec-fetch-site": "cross-site" },
    );
    expect(cross.status).toBe(403);
  });

  it("serves the catalog for agents", async () => {
    const body = JSON.parse((await call(port, "GET", "/runner/stage/catalog")).body) as { components: string[] };
    expect(body.components).toEqual(["Card", "Alert", "Badge", "MetricReadout", "StatusPill", "Separator"]);
  });
});
