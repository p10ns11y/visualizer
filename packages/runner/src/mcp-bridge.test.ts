import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fc from "fast-check";
import { applyPick, applyPrompt, emptySnapshot } from "@p10ns11y/sdk";
import { createRunnerRoutes, type RunnerRoutes } from "./server";
import { writeSession } from "./store";
import { parseLoopbackRunnerUrl, tokensEqual } from "./mcp-bridge";

type Reply = { status: number; body: string; headers: Record<string, string | string[] | undefined> };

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
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text, headers: res.headers }));
      },
    );
    req.on("error", reject);
    if (body !== undefined) req.write(JSON.stringify(body));
    req.end();
  });
}

describe("MCP live runner bridge", () => {
  let server: Server;
  let routes: RunnerRoutes;
  let port = 0;
  let dataDir = "";

  beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), "mcp-bridge-"));
    const picked = applyPick(emptySnapshot(), "website", "human");
    writeSession(
      { currentId: null, snapshot: applyPrompt(picked.state, "Kiln board").state, updatedAt: Date.now() },
      { dataDir },
    );
    routes = createRunnerRoutes({}, () => {}, { store: { dataDir }, runs: { dataDir } });
    server = createServer(async (req, res) => {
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

  it("rejects a missing or wrong runner token", async () => {
    const missing = await call(port, "POST", "/runner/mcp/proposal", { name: "prompt", arguments: { text: "x" } });
    expect(missing.status).toBe(401);
    const wrong = await call(
      port,
      "POST",
      "/runner/mcp/proposal",
      { name: "prompt", arguments: { text: "x" } },
      { authorization: "Bearer deadbeef" },
    );
    expect(wrong.status).toBe(401);
  });

  it("files a pending agent proposal and leaves the live snapshot unchanged", async () => {
    const before = await call(port, "GET", "/runner/workspace");
    const posted = await call(
      port,
      "POST",
      "/runner/mcp/proposal",
      { name: "prompt", arguments: { text: "agent idea" } },
      { authorization: `Bearer ${routes.mcpToken}` },
    );
    expect(posted.status).toBe(200);
    const payload = JSON.parse(posted.body) as { pending?: boolean; proposal?: { by?: string; status?: string } };
    expect(payload.pending).toBe(true);
    expect(payload.proposal?.by).toBe("agent");
    expect(payload.proposal?.status).toBe("pending");
    const listed = await call(port, "GET", "/runner/mcp/proposals");
    expect(listed.body).toContain('"by":"agent"');
    const after = await call(port, "GET", "/runner/workspace");
    expect(after.body).toBe(before.body);
  });

  it("serves run artifacts with nosniff and a sandbox CSP", async () => {
    const posted = await call(
      port,
      "POST",
      "/runner/mcp/proposal",
      { name: "sheet_add", arguments: { sheet: "app", text: "note" } },
      { authorization: `Bearer ${routes.mcpToken}` },
    );
    expect(posted.status).toBe(200);
    const runs = JSON.parse((await call(port, "GET", "/runner/runs")).body) as {
      runs: { id: string; artifacts: string[] }[];
    };
    const board = runs.runs.find((row) => row.id === "board");
    expect(board?.artifacts.some((name) => name.startsWith("proposal-"))).toBe(true);
    const name = board?.artifacts.find((entry) => entry.startsWith("proposal-"));
    const artifact = await call(port, "GET", `/runner/runs/board/artifacts/${name}`);
    expect(artifact.status).toBe(200);
    expect(artifact.headers["x-content-type-options"]).toBe("nosniff");
    expect(artifact.headers["content-security-policy"]).toBe("sandbox allow-scripts");
  });

  it("accepts only loopback runner URLs and equal tokens", () => {
    expect(parseLoopbackRunnerUrl("http://127.0.0.1:4317")?.hostname).toBe("127.0.0.1");
    expect(parseLoopbackRunnerUrl("http://localhost:4317")).toBeUndefined();
    expect(parseLoopbackRunnerUrl("http://example.com:4317")).toBeUndefined();
    expect(tokensEqual("abc", "abc")).toBe(true);
    expect(tokensEqual("abc", "abd")).toBe(false);
  });

  it("never mutates the live snapshot for generated mutating ops", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string({ minLength: 1, maxLength: 40 }), async (idea) => {
        const before = await call(port, "GET", "/runner/workspace");
        const posted = await call(
          port,
          "POST",
          "/runner/mcp/proposal",
          { name: "prompt", arguments: { text: idea } },
          { authorization: `Bearer ${routes.mcpToken}` },
        );
        const after = await call(port, "GET", "/runner/workspace");
        const payload = JSON.parse(posted.body) as { proposal?: { by?: string } };
        return posted.status === 200 && payload.proposal?.by === "agent" && after.body === before.body;
      }),
      { numRuns: 15 },
    );
  });
});
