import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fc from "fast-check";
import { ACP_SESSION } from "./acp-session.fixture";
import { rawRequest, request, response } from "./fake-agent.fixture";
import { checkRequest } from "./guard";
import { HARNESS_IDS, harnessCards, isHarnessId } from "./harness";
import { ReplayAdapter } from "./replay";
import { artifactHeaders, createRunnerRoutes, listedAgents, takeAnswer, type RunnerRoutes } from "./server";

describe("checkRequest", () => {
  const port = 4317;
  const json = { contentType: "application/json", host: "127.0.0.1:4317" };

  it("allows same-origin JSON writes and plain reads", () => {
    expect(checkRequest({ method: "GET", host: "localhost:4317" }, port)).toEqual({ ok: true });
    expect(
      checkRequest({ method: "POST", origin: "http://127.0.0.1:4317", fetchSite: "same-origin", ...json }, port),
    ).toEqual({ ok: true });
  });

  it("refuses a foreign Host (DNS rebinding)", () => {
    expect(checkRequest({ method: "GET", host: "evil.example:4317" }, port)).toMatchObject({ ok: false, status: 421 });
  });

  it("refuses a cross-site write even when it is a simple text/plain post", () => {
    const evil = {
      method: "POST",
      host: "127.0.0.1:4317",
      origin: "https://evil.example",
      fetchSite: "cross-site",
      contentType: "text/plain",
    };
    expect(checkRequest(evil, port)).toMatchObject({ ok: false, status: 403 });
    expect(checkRequest({ ...evil, origin: undefined, fetchSite: undefined }, port)).toMatchObject({
      ok: false,
      status: 415,
    });
  });
});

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

describe("runner routes on loopback", () => {
  let server: Server;
  let routes: RunnerRoutes;
  let port = 0;

  beforeAll(async () => {
    routes = createRunnerRoutes({
      grok: () => new ReplayAdapter([...ACP_SESSION]),
      gemini: () => new ReplayAdapter([...ACP_SESSION]),
    });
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
        res.writeHead(verdict.status).end(verdict.reason);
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

  it("LR-01: listens on the loopback address only", () => {
    expect((server.address() as AddressInfo).address).toBe("127.0.0.1");
  });

  it("streams a session over SSE and takes an approval over POST", async () => {
    const frames: string[] = [];
    const stream = await new Promise<import("node:http").IncomingMessage>((resolve) => {
      httpRequest({ host: "127.0.0.1", port, path: "/runner/events" }, resolve).end();
    });
    stream.on("data", (chunk: Buffer) => frames.push(chunk.toString()));

    expect((await call(port, "POST", "/runner/start", { agent: "grok" })).status).toBe(200);
    expect((await call(port, "POST", "/runner/prompt", { text: "tidy the readme" })).status).toBe(202);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(routes.runner?.session.approvals[0]?.state).toBe("pending");
    expect((await call(port, "POST", "/runner/answer", { requestId: "perm-7", allow: true })).status).toBe(200);
    expect((await call(port, "POST", "/runner/answer", { requestId: "perm-7", allow: true })).status).toBe(409);
    await new Promise((resolve) => setTimeout(resolve, 20));
    stream.destroy();

    const events = frames
      .join("")
      .split("\n\n")
      .filter(Boolean)
      .map((frame) => JSON.parse(frame.replace(/^data: /, "")));
    const names = events.map((event) => (event.type === "CUSTOM" ? event.name : event.type));
    expect(names[0]).toBe("STATE_SNAPSHOT");
    expect(names).toContain("approval_request");
    expect(names).toContain("approval_resolved");
    expect(events.find((event) => event.name === "approval_request")?.value).toEqual({
      requestId: "perm-7",
      kind: "edit",
      title: "Edit README.md",
      detail: "",
    });
    const decisions = events.filter((event) => event.type === "CUSTOM" && event.name === "decision");
    expect(decisions.map((event) => event.value)).toEqual([
      {
        requestId: "perm-7",
        verdict: "ask",
        lane: "human",
        reason: "No rule decides this, so a person has to allow it.",
      },
      { requestId: "perm-7", verdict: "allow", lane: "human", reason: "The person allowed this." },
    ]);
    expect(events.at(-1)?.snapshot?.session?.approvals?.[0]).toMatchObject({
      state: "allowed",
      by: "person",
      lane: "human",
      verdict: "allow",
    });
    expect(names).not.toContain("SNAPSHOT");
    expect(names).not.toContain("EVENT");
    // Standard AG-UI fields, so a stock AG-UI client can attach.
    const started = events.find((event) => event.type === "RUN_STARTED");
    expect(started).toMatchObject({ threadId: "grok-1", runId: expect.any(String) });
    expect(events.find((event) => event.type === "TOOL_CALL_START")).toMatchObject({
      toolCallId: expect.any(String),
      toolCallName: expect.any(String),
    });
    expect(events.find((event) => event.type === "TEXT_MESSAGE_START")).toMatchObject({ role: "assistant" });
    expect(names.filter((name) => name !== "STATE_SNAPSHOT").at(-1)).toBe("RUN_FINISHED");
    expect(events.at(-1)).toMatchObject({
      type: "STATE_SNAPSHOT",
      snapshot: { agent: "grok", session: { status: "finished" } },
    });
  });

  it("refuses a prompt and a mode change after the run ends, then clears", async () => {
    expect(routes.runner?.session.status).toBe("finished");
    expect((await call(port, "POST", "/runner/prompt", { text: "again" })).status).toBe(409);
    expect((await call(port, "POST", "/runner/mode", { mode: "supervised" })).status).toBe(404);
    const cleared = await call(port, "POST", "/runner/clear", {});
    expect(cleared.status).toBe(200);
    expect(JSON.parse(cleared.body)).toEqual({ type: "SNAPSHOT" });
    expect(routes.runner).toBeUndefined();
  });

  it("names the agent so the page can run it again", async () => {
    const started = await call(port, "POST", "/runner/start", { agent: "grok" });
    expect(JSON.parse(started.body)).toMatchObject({ agent: "grok", session: { status: "idle" } });
    expect((await call(port, "POST", "/runner/mode", { mode: "full" })).status).toBe(404);
    expect(routes.runner?.session.mode).toBe("supervised");
  });

  it("refuses a cross-site write before it reaches the runner", async () => {
    const reply = await call(
      port,
      "POST",
      "/runner/start",
      { agent: "grok" },
      { origin: "https://evil.example", "content-type": "text/plain" },
    );
    expect(reply.status).toBe(403);
  });

  it("lists gemini with no unfixed note", async () => {
    const listing = createRunnerRoutes(
      { grok: () => new ReplayAdapter([...ACP_SESSION]), gemini: () => new ReplayAdapter([...ACP_SESSION]) },
      () => {},
      { harnesses: () => harnessCards({ command: (name) => name === "gemini" || name === "npx" }) },
    );
    const reply = response();
    await listing.handle(request("GET"), reply.res, "/runner/agents");
    const body = JSON.parse(reply.reply.body);
    expect(body.agents).toEqual(["grok", "gemini"]);
    expect(body).not.toHaveProperty("unfixed");
    expect(body.harnesses.map((card: { id: string; reach: string }) => [card.id, card.reach])).toContainEqual([
      "gemini-4-neon",
      "installed",
    ]);
    await listing.close();
  });

  it("lists grok first and keeps the rest in their current order", async () => {
    const listing = createRunnerRoutes({
      claude: () => new ReplayAdapter([...ACP_SESSION]),
      grok: () => new ReplayAdapter([...ACP_SESSION]),
      gemini: () => new ReplayAdapter([...ACP_SESSION]),
      "grok-tui": () => new ReplayAdapter([...ACP_SESSION]),
    });
    const reply = response();
    await listing.handle(request("GET"), reply.res, "/runner/agents");
    expect(JSON.parse(reply.reply.body).agents).toEqual(["grok", "claude", "gemini"]);
    await listing.close();
  });

  it("keeps grok first for every insertion order, and drops harness ids", () => {
    const pool = ["claude", "grok", "gemini", ...HARNESS_IDS];
    fc.assert(
      fc.property(fc.shuffledSubarray(pool, { minLength: 0 }), (names) => {
        const listed = listedAgents(names);
        const visible = names.filter((name) => !isHarnessId(name));
        const hasGrok = visible.includes("grok");
        if (listed.includes("grok") !== hasGrok) return false;
        if (hasGrok && listed[0] !== "grok") return false;
        const rest = hasGrok ? listed.slice(1) : listed;
        return rest.join("\0") === visible.filter((name) => name !== "grok").join("\0");
      }),
    );
  });

  it("refuses an agent it does not know and no longer accepts a mid-session mode change", async () => {
    expect((await call(port, "POST", "/runner/start", { agent: "ghost" })).status).toBe(404);
    expect((await call(port, "POST", "/runner/mode", { mode: "yolo" })).status).toBe(404);
  });

  it("starts gemini through /runner/start", async () => {
    const started = await call(port, "POST", "/runner/start", { agent: "gemini" });
    expect(started.status).toBe(200);
    expect(JSON.parse(started.body)).toMatchObject({ agent: "gemini", session: { status: "idle" } });
  });
});

describe("runner handle request checks", () => {
  it("accepts a valid loopback read and write", async () => {
    const routes = createRunnerRoutes({ grok: () => new ReplayAdapter([...ACP_SESSION]) });
    const listed = response();
    await routes.handle(request("GET"), listed.res, "/runner/agents");
    expect(listed.reply.status).toBe(200);
    const started = response();
    await routes.handle(request("POST", { agent: "grok" }), started.res, "/runner/start");
    expect(started.reply.status).toBe(200);
    await routes.close();
  });

  it("rejects a foreign host, a foreign origin, and a non-JSON write", async () => {
    const routes = createRunnerRoutes({ grok: () => new ReplayAdapter([...ACP_SESSION]) });
    const host = response();
    await routes.handle(request("GET", undefined, { host: "evil.example:4317" }), host.res, "/runner/agents");
    expect(host.reply.status).toBe(421);
    expect(JSON.parse(host.reply.body)).toEqual({ error: "host is not this loopback server" });

    const origin = response();
    await routes.handle(
      request("POST", { agent: "grok" }, { origin: "https://evil.example" }),
      origin.res,
      "/runner/start",
    );
    expect(origin.reply.status).toBe(403);
    expect(JSON.parse(origin.reply.body)).toEqual({ error: "cross-origin write" });

    const type = response();
    await routes.handle(
      request("POST", { agent: "grok" }, { "content-type": "text/plain" }),
      type.res,
      "/runner/start",
    );
    expect(type.reply.status).toBe(415);
    expect(JSON.parse(type.reply.body)).toEqual({ error: "writes must be JSON" });
    expect(routes.runner).toBeUndefined();
    await routes.close();
  });

  it("returns 400 for a malformed JSON payload", async () => {
    const routes = createRunnerRoutes({ grok: () => new ReplayAdapter([...ACP_SESSION]) });
    const reply = response();
    await routes.handle(rawRequest("POST", "<<<"), reply.res, "/runner/start");
    expect(reply.reply.status).toBe(400);
    expect(JSON.parse(reply.reply.body)).toEqual({ error: "Body must be JSON" });
    expect(routes.runner).toBeUndefined();
    await routes.close();
  });
});

describe("runner routes enforce request checks on the socket", () => {
  let server: Server;
  let routes: RunnerRoutes;
  let port = 0;

  beforeAll(async () => {
    routes = createRunnerRoutes({
      grok: () => new ReplayAdapter([...ACP_SESSION]),
    });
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

  function raw(
    method: string,
    path: string,
    body: Buffer | undefined,
    headers: Record<string, string> = {},
  ): Promise<Reply> {
    return new Promise((resolve, reject) => {
      const req = httpRequest(
        {
          hostname: "127.0.0.1",
          port,
          method,
          path,
          headers: {
            "content-type": "application/json",
            origin: `http://127.0.0.1:${port}`,
            ...headers,
          },
        },
        (res) => {
          let text = "";
          res.on("data", (chunk: Buffer) => (text += chunk.toString()));
          res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text }));
        },
      );
      req.on("error", reject);
      if (body !== undefined) req.write(body);
      req.end();
    });
  }

  it("accepts a valid loopback request", async () => {
    const listed = await raw("GET", "/runner/agents", undefined);
    expect(listed.status).toBe(200);
    const started = await raw("POST", "/runner/start", Buffer.from(JSON.stringify({ agent: "grok" })));
    expect(started.status).toBe(200);
  });

  it("rejects a foreign host, a foreign origin, and a non-JSON write", async () => {
    const host = await raw("GET", "/runner/agents", undefined, { host: `evil.example:${port}` });
    expect(host.status).toBe(421);
    expect(JSON.parse(host.body)).toEqual({ error: "host is not this loopback server" });

    const origin = await raw("POST", "/runner/start", Buffer.from(JSON.stringify({ agent: "grok" })), {
      origin: "https://evil.example",
    });
    expect(origin.status).toBe(403);
    expect(JSON.parse(origin.body)).toEqual({ error: "cross-origin write" });

    const type = await raw("POST", "/runner/prompt", Buffer.from(JSON.stringify({ text: "tidy" })), {
      "content-type": "text/plain",
    });
    expect(type.status).toBe(415);
    expect(JSON.parse(type.body)).toEqual({ error: "writes must be JSON" });
  });

  it("returns 400 for a malformed JSON payload", async () => {
    const bad = await raw("POST", "/runner/start", Buffer.from("<<<"));
    expect(bad.status).toBe(400);
    expect(JSON.parse(bad.body)).toEqual({ error: "Body must be JSON" });
  });

  it("sends a supervised permission through the catalog tie-break before the panel waits", async () => {
    const routes = createRunnerRoutes({ grok: () => new ReplayAdapter([...ACP_SESSION]) }, () => {}, {
      tieBreak: {
        async decide() {
          return { verdict: "allow", confidence: 0.91 };
        },
      },
    });
    const started = response();
    await routes.handle(request("POST", { agent: "grok" }), started.res, "/runner/start");
    expect(started.reply.status).toBe(200);
    const prompted = response();
    await routes.handle(request("POST", { text: "tidy the readme" }), prompted.res, "/runner/prompt");
    expect(prompted.reply.status).toBe(202);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(routes.runner?.session.approvals[0]).toMatchObject({
      state: "allowed",
      lane: "si",
      verdict: "allow",
      by: "mode",
    });
    await routes.close();
  });
});

describe("answer admit", () => {
  it("drops a bad answer, logs runner.rejected, and leaves the pending request", async () => {
    const log: { msg: string }[] = [];
    const routes = createRunnerRoutes({ grok: () => new ReplayAdapter([...ACP_SESSION]) }, (entry) => log.push(entry));
    const server = createServer(async (req, res) => {
      const verdict = checkRequest(
        {
          method: req.method ?? "GET",
          host: req.headers.host,
          origin: req.headers.origin,
          fetchSite: req.headers["sec-fetch-site"] as string | undefined,
          contentType: req.headers["content-type"],
        },
        (server.address() as AddressInfo).port,
      );
      if (!verdict.ok) {
        res.writeHead(verdict.status).end(verdict.reason);
        return;
      }
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (!(await routes.handle(req, res, url.pathname))) res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const local = (server.address() as AddressInfo).port;
    try {
      expect((await call(local, "POST", "/runner/start", { agent: "grok" })).status).toBe(200);
      expect((await call(local, "POST", "/runner/prompt", { text: "tidy" })).status).toBe(202);
      const start = Date.now();
      while (routes.runner?.session.approvals[0]?.state !== "pending") {
        if (Date.now() - start > 1000) break;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(routes.runner?.session.approvals[0]?.state).toBe("pending");
      const bad = await new Promise<Reply>((resolve, reject) => {
        const req = httpRequest(
          {
            host: "127.0.0.1",
            port: local,
            method: "POST",
            path: "/runner/answer",
            headers: { "content-type": "application/json", origin: `http://127.0.0.1:${local}` },
          },
          (res) => {
            let text = "";
            res.on("data", (chunk: Buffer) => (text += chunk.toString()));
            res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text }));
          },
        );
        req.on("error", reject);
        req.write("<<<");
        req.end();
      });
      expect(bad.status).toBe(400);
      expect(routes.runner?.session.approvals[0]?.state).toBe("pending");
      expect(log.some((entry) => entry.msg === "runner.rejected")).toBe(true);
      expect(routes.runner?.rejected).toBeGreaterThan(0);
    } finally {
      await routes.close();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("does not answer bytes that fail admit", async () => {
    await fc.assert(
      fc.asyncProperty(fc.uint8Array({ maxLength: 64 }), async (bytes) => {
        let answers = 0;
        let rejects = 0;
        const [status] = await takeAnswer(bytes, {
          reject() {
            rejects += 1;
          },
          answer() {
            answers += 1;
            return "ok";
          },
        });
        if (status === 400) return answers === 0 && rejects === 1;
        return answers === 1 && rejects === 0 && status === 200;
      }),
    );
  });
});

describe("example preview hardening (IC-01)", () => {
  it("serves GET /runner/examples/<key> with sandbox allow-scripts CSP and nosniff matching artifactHeaders", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "runner-examples-csp-"));
    mkdirSync(join(dataDir, "examples", "kiln"), { recursive: true });
    writeFileSync(join(dataDir, "examples", "kiln", "index.html"), "<!doctype html><html><body>Kiln</body></html>");

    const routes = createRunnerRoutes({}, () => {}, { store: { dataDir } });
    const server = createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (!(await routes.handle(req, res, url.pathname))) res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;

    try {
      const reply = await fetch(`http://127.0.0.1:${port}/runner/examples/kiln`);
      const expected = artifactHeaders("text/html; charset=utf-8");
      expect(reply.status).toBe(200);
      expect(reply.headers.get("content-security-policy")).toBe(expected["content-security-policy"]);
      expect(reply.headers.get("content-security-policy")).toBe("sandbox allow-scripts");
      expect(reply.headers.get("x-content-type-options")).toBe(expected["x-content-type-options"]);
      expect(reply.headers.get("x-content-type-options")).toBe("nosniff");
      expect(reply.headers.get("cache-control")).toBe(expected["cache-control"]);
      expect(reply.headers.get("content-type")).toBe(expected["content-type"]);

      const missing = await fetch(`http://127.0.0.1:${port}/runner/examples/unknown`);
      expect(missing.status).toBe(404);
    } finally {
      await routes.close();
      await new Promise((resolve) => server.close(resolve));
      rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
