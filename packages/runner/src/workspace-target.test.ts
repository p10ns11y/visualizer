import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agent, request, response, until } from "./fake-agent.fixture";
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

async function post(routes: RunnerRoutes, path: string, body: unknown = {}): Promise<Reply> {
  const reply = response();
  await routes.handle(request("POST", body), reply.res, path);
  return reply.reply;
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

describe("#186 item 3: agent folder stays bound after a target switch attempt", () => {
  it("rejects a switch to child after start and keeps the prompt in the bound root", async () => {
    const root = mkdtempSync(join(tmpdir(), "ws-root-"));
    const child = join(root, "child");
    mkdirSync(child);
    const routes = createRunnerRoutes({
      fake: () => agent("follow", 3_000, root),
    });

    try {
      expect((await post(routes, "/runner/start", { agent: "fake" })).status).toBe(200);
      const opened = JSON.parse(readFileSync(join(root, "session-new.json"), "utf8")) as { cwd: string };
      expect(opened.cwd).toBe(root);

      const select = await post(routes, "/runner/workspace/target", { path: "child" });
      const create = await post(routes, "/runner/workspace/target/create", { name: "fresh" });
      expect(select.status).toBe(404);
      expect(create.status).toBe(404);
      expect(select.body).not.toMatch(/cwd|root/);
      expect(create.body).not.toMatch(/cwd|root/);

      expect((await post(routes, "/runner/prompt", { text: "work in the shown folder" })).status).toBe(202);
      await until(() => routes.runner?.session.status === "finished");
      const heard = routes.runner?.session.messages.map((message) => message.text).join("") ?? "";
      expect(heard).toContain("session s1 first");
      expect(opened.cwd).toBe(root);
      expect(opened.cwd).not.toBe(child);
      const recorded = readFileSync(join(root, "session-new.json"), "utf8");
      expect(recorded).toContain(root);
      expect(recorded).not.toContain(child);
    } finally {
      await routes.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
});
