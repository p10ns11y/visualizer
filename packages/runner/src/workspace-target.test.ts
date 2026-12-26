import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { checkRequest } from "./guard";
import { ReplayAdapter } from "./replay";
import { createRunnerRoutes, type RunnerRoutes } from "./server";
import { ACP_SESSION } from "./acp-session.fixture";

type Reply = { status: number; body: string };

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
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text }));
      },
    );
    req.on("error", reject);
    if (body !== undefined) req.write(JSON.stringify(body));
    req.end();
  });
}

describe("removed workspace folder routes", () => {
  let server: Server;
  let routes: RunnerRoutes;
  let port = 0;

  beforeAll(async () => {
    routes = createRunnerRoutes(
      {
        grok: () => new ReplayAdapter([...ACP_SESSION]),
      },
      () => {},
    );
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
      if (!verdict.ok) {
        res
          .writeHead(verdict.status, { "content-type": "application/json" })
          .end(JSON.stringify({ error: verdict.reason }));
        return;
      }
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (!(await routes.handle(req, res, url.pathname))) res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await routes.close();
    await new Promise((resolve) => server.close(resolve));
  });

  it("does not expose host directories through the retired folder-picker routes", async () => {
    const inspect = await call(port, "GET", "/runner/workspace/target");
    const select = await call(port, "POST", "/runner/workspace/target", { path: "child" });
    const create = await call(port, "POST", "/runner/workspace/target/create", { name: "fresh" });
    for (const reply of [inspect, select, create]) {
      expect(reply.status).toBe(404);
      expect(reply.body).not.toMatch(/cwd|root|\/tmp\/|\/home\/|\/Users\//);
    }
  });
});
