import { existsSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

describe("workspace target routes", () => {
  let server: Server;
  let routes: RunnerRoutes;
  let port = 0;
  let root = "";
  const seen: string[] = [];

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "target-"));
    mkdirSync(join(root, "child"));
    routes = createRunnerRoutes(
      {
        replay: () => {
          seen.push(root);
          return new ReplayAdapter([...ACP_SESSION]);
        },
      },
      () => {},
      {
        workspace: {
          cwd: root,
          root,
          agentsFor: (cwd) => ({
            replay: () => {
              seen.push(cwd);
              return new ReplayAdapter([...ACP_SESSION]);
            },
          }),
        },
      },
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

  it("inspects the active folder", async () => {
    const reply = await call(port, "GET", "/runner/workspace/target");
    expect(reply.status).toBe(200);
    expect(JSON.parse(reply.body)).toEqual({ cwd: root, root });
  });

  it("selects a child folder and passes that cwd into the next agent factory", async () => {
    const child = join(root, "child");
    const selected = await call(port, "POST", "/runner/workspace/target", { path: child });
    expect(selected.status).toBe(200);
    expect(JSON.parse(selected.body)).toEqual({ cwd: child, root });
    seen.length = 0;
    expect((await call(port, "POST", "/runner/start", { agent: "replay" })).status).toBe(200);
    expect(seen).toEqual([child]);
    expect((await call(port, "POST", "/runner/clear", {})).status).toBe(200);
    expect(existsSync(join(child, ".visualizer"))).toBe(false);
  });

  it("creates a folder without writing .visualizer files", async () => {
    const created = await call(port, "POST", "/runner/workspace/target/create", { name: "fresh", parent: root });
    expect(created.status).toBe(200);
    const cwd = join(root, "fresh");
    expect(JSON.parse(created.body)).toEqual({ cwd, root });
    expect(existsSync(cwd)).toBe(true);
    expect(existsSync(join(cwd, ".visualizer"))).toBe(false);
    expect(existsSync(join(root, ".visualizer"))).toBe(false);
  });

  it("rejects invalid, traversal, missing, file, and escaped paths with JSON 4xx", async () => {
    const file = join(root, "note.txt");
    writeFileSync(file, "x");
    const outside = mkdtempSync(join(tmpdir(), "outside-"));
    symlinkSync(outside, join(root, "escape"));
    const cases = [
      { path: join(root, "missing") },
      { path: file },
      { path: `${root}/../${root.split("/").at(-1)}` },
      { path: `${root}\0/x` },
      { path: join(root, "escape") },
      { path: outside },
    ];
    for (const body of cases) {
      const reply = await call(port, "POST", "/runner/workspace/target", body);
      expect(reply.status).toBe(400);
      expect(JSON.parse(reply.body).error).toEqual(expect.any(String));
      expect(reply.body).not.toMatch(/stack|secret|token/i);
    }
    const created = await call(port, "POST", "/runner/workspace/target/create", { name: "../escape" });
    expect(created.status).toBe(400);
  });

  it("keeps checkRequest on inspect, select, and create", async () => {
    expect((await call(port, "GET", "/runner/workspace/target", undefined, { host: "evil.example:9" })).status).toBe(
      421,
    );
    expect(
      (await call(port, "POST", "/runner/workspace/target", { path: root }, { origin: "https://evil.example" })).status,
    ).toBe(403);
    expect(
      (
        await call(
          port,
          "POST",
          "/runner/workspace/target/create",
          { name: "blocked" },
          { origin: "https://evil.example" },
        )
      ).status,
    ).toBe(403);
  });
});
