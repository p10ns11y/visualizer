import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ELYX_DIAGNOSTICS_TIMEOUT_MS,
  ELYX_MAX_BUFFER_BYTES,
  ELYX_RENDER_TIMEOUT_MS,
  ElyxAdapter,
  ElyxError,
  discoverElyxFiles,
  probeElyxStatus,
  resolveElyxFile,
  type ElyxExecFn,
  type ElyxExecOptions,
  type ElyxExecResult,
} from "./elyx";
import { createRunnerRoutes, type RunnerRoutes } from "./server";

type RecordedCall = {
  binary: string;
  args: readonly string[];
  options: ElyxExecOptions;
};

function okResult(stdout: string | Buffer, stderr = ""): ElyxExecResult {
  return {
    stdout: Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout, "utf8"),
    stderr: Buffer.from(stderr, "utf8"),
    exitCode: 0,
    signal: null,
  };
}

function makeWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "elyx-ws-"));
  mkdirSync(join(dir, "designs"), { recursive: true });
  writeFileSync(join(dir, "designs", "home.elyx"), '{"version":1}');
  return dir;
}

describe("probeElyxStatus & discovery", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it("returns 'off' when enabled is false without running CLI", async () => {
    const dir = makeWorkspace();
    dirs.push(dir);
    let called = false;
    const exec: ElyxExecFn = async () => {
      called = true;
      return okResult("elyx 1.2.3\n");
    };
    const status = await probeElyxStatus({ workspaceRoot: dir, enabled: false, exec });
    expect(status).toEqual({ status: "off" });
    expect(called).toBe(false);
  });

  it("returns 'no-files' when workspace has no .elyx files (ignoring node_modules, .git, dist)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "elyx-empty-"));
    dirs.push(dir);
    mkdirSync(join(dir, "node_modules", "pkg"), { recursive: true });
    mkdirSync(join(dir, ".git"), { recursive: true });
    mkdirSync(join(dir, "dist"), { recursive: true });
    writeFileSync(join(dir, "node_modules", "pkg", "ignored.elyx"), "{}");
    writeFileSync(join(dir, ".git", "ignored.elyx"), "{}");
    writeFileSync(join(dir, "dist", "ignored.elyx"), "{}");

    expect(discoverElyxFiles(dir)).toEqual([]);
    const status = await probeElyxStatus({
      workspaceRoot: dir,
      exec: async () => okResult("elyx 1.2.3\n"),
    });
    expect(status).toEqual({ status: "no-files" });
  });

  it("returns 'no-binary' when elyx binary is missing (ENOENT)", async () => {
    const dir = makeWorkspace();
    dirs.push(dir);
    const exec: ElyxExecFn = async () => ({
      stdout: Buffer.alloc(0),
      stderr: Buffer.alloc(0),
      exitCode: 1,
      errorCode: "ENOENT",
      errorMessage: "spawn elyx ENOENT",
    });
    const status = await probeElyxStatus({ workspaceRoot: dir, exec });
    expect(status).toEqual({ status: "no-binary", files: ["designs/home.elyx"] });
  });

  it("returns 'unsupported' when elyx --version fails or returns unparseable output", async () => {
    const dir = makeWorkspace();
    dirs.push(dir);
    const nonZero = await probeElyxStatus({
      workspaceRoot: dir,
      exec: async () => ({
        stdout: Buffer.alloc(0),
        stderr: Buffer.from("unknown flag --version"),
        exitCode: 2,
      }),
    });
    expect(nonZero).toEqual({ status: "unsupported" });

    const garbage = await probeElyxStatus({
      workspaceRoot: dir,
      exec: async () => okResult("not-a-semver-banner\n"),
    });
    expect(garbage).toEqual({ status: "unsupported" });
  });

  it("returns 'ready' with version and sorted repo-relative files", async () => {
    const dir = makeWorkspace();
    dirs.push(dir);
    writeFileSync(join(dir, "root.elyx"), "{}");
    const calls: RecordedCall[] = [];
    const exec: ElyxExecFn = async (binary, args, options) => {
      calls.push({ binary, args, options });
      return okResult("@elyx-design/cli 0.14.2\n");
    };
    const status = await probeElyxStatus({ workspaceRoot: dir, exec });
    expect(status).toEqual({
      status: "ready",
      version: "0.14.2",
      files: ["designs/home.elyx", "root.elyx"],
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.args).toEqual(["--version"]);
  });
});

describe("resolveElyxFile path confinement", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it("accepts .elyx paths inside workspaceRoot", () => {
    const dir = makeWorkspace();
    dirs.push(dir);
    const resolved = resolveElyxFile(dir, "designs/home.elyx");
    expect(resolved.endsWith("designs/home.elyx")).toBe(true);
  });

  it("rejects traversal, absolute paths outside root, null bytes, non-.elyx files, and escaping symlinks", () => {
    const dir = makeWorkspace();
    const outside = mkdtempSync(join(tmpdir(), "elyx-outside-"));
    dirs.push(dir, outside);
    const outsideFile = join(outside, "secret.elyx");
    writeFileSync(outsideFile, "{}");
    symlinkSync(outsideFile, join(dir, "designs", "escape.elyx"));

    const badPaths = [
      "../secret.elyx",
      "designs/../../secret.elyx",
      "/etc/passwd",
      outsideFile,
      "designs/home.elyx\0.png",
      "designs/readme.md",
      "designs/escape.elyx",
      "",
    ];

    for (const bad of badPaths) {
      expect(() => resolveElyxFile(dir, bad)).toThrowError(ElyxError);
      try {
        resolveElyxFile(dir, bad);
      } catch (err) {
        expect((err as ElyxError).status).toBe(400);
      }
    }
  });
});

describe("ElyxAdapter read-only operations", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it("renders PNG base64 with argv-only flags, 20s timeout, and 8MB buffer cap", async () => {
    const dir = makeWorkspace();
    dirs.push(dir);
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
    const calls: RecordedCall[] = [];
    const adapter = new ElyxAdapter({
      workspaceRoot: dir,
      exec: async (binary, args, options) => {
        calls.push({ binary, args, options });
        return okResult(pngBytes);
      },
    });

    const rendered = await adapter.render({ file: "designs/home.elyx", ref: "HeroCard", theme: "dark" });
    expect(rendered).toEqual({
      ok: true,
      mimeType: "image/png",
      base64: pngBytes.toString("base64"),
      bytes: pngBytes.length,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.binary).toBe("elyx");
    expect(calls[0]?.args).toEqual([
      "render",
      resolveElyxFile(dir, "designs/home.elyx"),
      "--no-annotations",
      "--scale",
      "2",
      "--max-size",
      "2880",
      "--ref",
      "HeroCard",
      "--context",
      "appearance=dark",
      "--output",
      "-",
    ]);
    expect(calls[0]?.options.timeoutMs).toBe(ELYX_RENDER_TIMEOUT_MS);
    expect(calls[0]?.options.maxBuffer).toBe(ELYX_MAX_BUFFER_BYTES);
  });

  it("returns 422 on malformed .elyx render failure and 400 on flag injection", async () => {
    const dir = makeWorkspace();
    dirs.push(dir);
    const adapter = new ElyxAdapter({
      workspaceRoot: dir,
      exec: async () => ({
        stdout: Buffer.alloc(0),
        stderr: Buffer.from("SyntaxError: malformed .elyx document"),
        exitCode: 1,
      }),
    });

    await expect(adapter.render({ file: "designs/home.elyx" })).rejects.toMatchObject({
      status: 422,
      message: "SyntaxError: malformed .elyx document",
    });

    await expect(adapter.render({ file: "designs/home.elyx", ref: "--output=/tmp/pwn" })).rejects.toMatchObject({
      status: 400,
    });
  });

  it("parses tree and tokens JSON strictly read-only", async () => {
    const dir = makeWorkspace();
    dirs.push(dir);
    const calls: RecordedCall[] = [];
    const treeFixture = {
      id: "root",
      instanceOf: "Frame",
      absoluteBounds: { x: 0, y: 0, width: 1280, height: 800 },
      meta: { name: "Home" },
    };
    const tokensFixture = {
      colors: { "--surface": "#ffffff", "--ink": "#111111" },
      spacing: { "--gap-md": "16px" },
    };

    const adapter = new ElyxAdapter({
      workspaceRoot: dir,
      exec: async (binary, args, options) => {
        calls.push({ binary, args, options });
        if (args[0] === "tree") return okResult(JSON.stringify(treeFixture));
        if (args[0] === "css") return okResult(JSON.stringify(tokensFixture));
        throw new Error(`unexpected subcommand: ${args[0]}`);
      },
    });

    const treeRes = await adapter.tree({ file: "designs/home.elyx", ref: "root", depth: "shallow" });
    expect(treeRes).toEqual({ tree: treeFixture });

    const tokensRes = await adapter.tokens({ file: "designs/home.elyx", ref: "root" });
    expect(tokensRes).toEqual({ tokens: tokensFixture });

    expect(calls.map((c) => c.args[0])).toEqual(["tree", "css"]);
    expect(calls[0]?.args).toEqual([
      "tree",
      resolveElyxFile(dir, "designs/home.elyx"),
      "--ref",
      "root",
      "--depth",
      "shallow",
    ]);
    expect(calls[1]?.args).toEqual([
      "css",
      resolveElyxFile(dir, "designs/home.elyx"),
      "--ref",
      "root",
      "--format",
      "json",
    ]);
    for (const c of calls) {
      expect(["--version", "render", "tree", "find", "css", "tokens", "diagnostics"]).toContain(c.args[0]);
      expect(["auth", "login", "share", "comment"]).not.toContain(c.args[0]);
    }
  });

  it("supports multi-axis contexts, legacy theme fallback, find queries, and @context discovery", async () => {
    const dir = makeWorkspace();
    dirs.push(dir);
    mkdirSync(join(dir, "tokens"), { recursive: true });
    writeFileSync(join(dir, "tokens", "colors.dark.elyx"), '@context(appearance="dark")\nfile {}\n');
    writeFileSync(join(dir, "tokens", "strings.fr.elyx"), '@context(lang="fr")\nfile {}\n');

    const status = await probeElyxStatus({
      workspaceRoot: dir,
      exec: async () => okResult("@elyx-design/cli 0.15.0\n"),
    });
    expect(status.contexts).toEqual({ appearance: ["dark"], lang: ["fr"] });

    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const calls: RecordedCall[] = [];
    const adapter = new ElyxAdapter({
      workspaceRoot: dir,
      exec: async (binary, args, options) => {
        calls.push({ binary, args, options });
        if (args[0] === "render" && args.includes("appearance=dark")) {
          return { stdout: Buffer.alloc(0), stderr: Buffer.from("unknown axis appearance"), exitCode: 1 };
        }
        if (args[0] === "render") return okResult(pngBytes);
        if (args[0] === "find") return okResult(JSON.stringify([{ id: "cta", name: "CTA" }]));
        return okResult(JSON.stringify({ ok: true }));
      },
    });

    const rendered = await adapter.render({
      file: "designs/home.elyx",
      theme: "dark",
      contexts: ["lang=fr"],
    });
    expect(rendered.ok).toBe(true);
    expect(calls[0]?.args).toContain("appearance=dark");
    expect(calls[0]?.args).toContain("lang=fr");
    expect(calls[1]?.args).toContain("theme=dark");

    const found = await adapter.find({
      file: "designs/home.elyx",
      at: "120,240",
      theme: "dark",
      contexts: ["lang=fr"],
    });
    expect(found).toEqual({ matches: [{ id: "cta", name: "CTA" }] });
    expect(calls[2]?.args).toEqual([
      "find",
      resolveElyxFile(dir, "designs/home.elyx"),
      "--at=120,240",
      "--context",
      "lang=fr",
      "--context",
      "appearance=dark",
    ]);

    await expect(adapter.find({ file: "designs/home.elyx" })).rejects.toMatchObject({ status: 400 });
    await expect(adapter.find({ file: "designs/home.elyx", at: "not-coords" })).rejects.toMatchObject({ status: 400 });
  });

  it("diagnostics NEVER reports clean when exit code is 1 with empty or invalid stdout", async () => {
    const dir = makeWorkspace();
    dirs.push(dir);
    let mode: "empty-exit1" | "bad-json-exit1" | "zero-issues-exit1" | "issues-exit1" | "clean-exit0" = "empty-exit1";
    const recordedOptions: ElyxExecOptions[] = [];

    const adapter = new ElyxAdapter({
      workspaceRoot: dir,
      exec: async (_binary, _args, options) => {
        recordedOptions.push(options);
        if (mode === "empty-exit1") {
          return { stdout: Buffer.alloc(0), stderr: Buffer.from("crash"), exitCode: 1 };
        }
        if (mode === "bad-json-exit1") {
          return { stdout: Buffer.from("not json"), stderr: Buffer.from("parse error"), exitCode: 1 };
        }
        if (mode === "zero-issues-exit1") {
          return { stdout: Buffer.from(JSON.stringify({ issues: [] })), stderr: Buffer.from("aborted"), exitCode: 1 };
        }
        if (mode === "issues-exit1") {
          return {
            stdout: Buffer.from(JSON.stringify({ issues: [{ code: "ELYX001", message: "Missing token" }] })),
            stderr: Buffer.alloc(0),
            exitCode: 1,
          };
        }
        return okResult(JSON.stringify({ issues: [] }));
      },
    });

    mode = "empty-exit1";
    const emptyRes = await adapter.diagnostics({ file: "designs/home.elyx" });
    expect(emptyRes).toEqual({ status: "scan-failed", issues: [], error: "crash" });
    expect(recordedOptions[0]?.timeoutMs).toBe(ELYX_DIAGNOSTICS_TIMEOUT_MS);

    mode = "bad-json-exit1";
    const badJsonRes = await adapter.diagnostics({});
    expect(badJsonRes).toEqual({ status: "scan-failed", issues: [], error: "parse error" });

    mode = "zero-issues-exit1";
    const zeroIssuesExit1 = await adapter.diagnostics({});
    expect(zeroIssuesExit1).toEqual({ status: "scan-failed", issues: [], error: "aborted" });

    mode = "issues-exit1";
    const issuesRes = await adapter.diagnostics({});
    expect(issuesRes).toEqual({
      status: "issues",
      issues: [{ code: "ELYX001", message: "Missing token" }],
    });

    mode = "clean-exit0";
    const cleanRes = await adapter.diagnostics({});
    expect(cleanRes).toEqual({ status: "clean", issues: [] });
  });

  it("enforces sliding window rate limit (429)", async () => {
    const dir = makeWorkspace();
    dirs.push(dir);
    let clock = 1_000_000;
    const adapter = new ElyxAdapter({
      workspaceRoot: dir,
      maxRequestsPerMinute: 10,
      now: () => clock,
      exec: async () => okResult(JSON.stringify({ issues: [] })),
    });

    for (let i = 0; i < 10; i += 1) {
      const res = await adapter.diagnostics({});
      expect(res.status).toBe("clean");
    }

    await expect(adapter.diagnostics({})).rejects.toMatchObject({ status: 429 });

    // Advance past 60s window and confirm requests are admitted again.
    clock += 60_001;
    const afterWindow = await adapter.diagnostics({});
    expect(afterWindow.status).toBe("clean");
  });

  it("enforces concurrency limit (1 active + 3 queued -> 5th returns 429)", async () => {
    const dir = makeWorkspace();
    dirs.push(dir);
    const gates: Array<() => void> = [];
    let inFlight = 0;
    let peakInFlight = 0;

    const adapter = new ElyxAdapter({
      workspaceRoot: dir,
      maxActive: 1,
      maxQueued: 3,
      exec: async () => {
        inFlight += 1;
        peakInFlight = Math.max(peakInFlight, inFlight);
        await new Promise<void>((resolveGate) => {
          gates.push(resolveGate);
        });
        inFlight -= 1;
        return okResult(JSON.stringify({ issues: [] }));
      },
    });

    // 1 active + 3 queued = 4 accepted
    const p1 = adapter.diagnostics({});
    const p2 = adapter.diagnostics({});
    const p3 = adapter.diagnostics({});
    const p4 = adapter.diagnostics({});

    // 5th concurrent request overflows queue (maxQueued = 3) -> 429
    await expect(adapter.diagnostics({})).rejects.toMatchObject({ status: 429 });

    // Drain active + queued one by one
    while (gates.length === 0) await new Promise((r) => setTimeout(r, 1));
    for (let i = 0; i < 4; i += 1) {
      while (gates.length === 0) await new Promise((r) => setTimeout(r, 1));
      const release = gates.shift();
      release?.();
    }

    const results = await Promise.all([p1, p2, p3, p4]);
    expect(results.every((r) => r.status === "clean")).toBe(true);
    expect(peakInFlight).toBe(1);
  });
});

describe("HTTP endpoints /integrations/elyx", () => {
  type Reply = { status: number; body: string };

  let server: Server;
  let routes: RunnerRoutes;
  let port = 0;
  let workspaceDir = "";

  function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
    return new Promise((resolve, reject) => {
      const req = httpRequest(
        {
          host: "127.0.0.1",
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
      if (body !== undefined) req.write(JSON.stringify(body));
      req.end();
    });
  }

  beforeAll(async () => {
    workspaceDir = makeWorkspace();
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const elyx = new ElyxAdapter({
      workspaceRoot: workspaceDir,
      maxRequestsPerMinute: 100,
      exec: async (_binary, args) => {
        if (args[0] === "--version") return okResult("elyx 1.0.0\n");
        if (args[0] === "render") return okResult(pngBytes);
        if (args[0] === "tree") return okResult(JSON.stringify({ id: "root", meta: { name: "Home" } }));
        if (args[0] === "css") return okResult(JSON.stringify({ "--accent": "#2563eb" }));
        if (args[0] === "diagnostics") {
          return { stdout: Buffer.alloc(0), stderr: Buffer.from("lint crash"), exitCode: 1 };
        }
        return { stdout: Buffer.alloc(0), stderr: Buffer.from("unexpected"), exitCode: 1 };
      },
    });
    routes = createRunnerRoutes({}, () => {}, { elyx });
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
    rmSync(workspaceDir, { recursive: true, force: true });
  });

  it("GET /integrations/elyx returns status, version, and files", async () => {
    const res = await call("GET", "/integrations/elyx");
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({
      status: "ready",
      version: "1.0.0",
      files: ["designs/home.elyx"],
    });
  });

  it("POST /integrations/elyx/{render,tree,tokens,diagnostics} return expected payloads", async () => {
    const renderRes = await call("POST", "/integrations/elyx/render", {
      file: "designs/home.elyx",
      ref: "Hero",
      theme: "light",
    });
    expect(renderRes.status).toBe(200);
    expect(JSON.parse(renderRes.body)).toEqual({
      mimeType: "image/png",
      base64: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString("base64"),
      bytes: 8,
    });

    const treeRes = await call("POST", "/integrations/elyx/tree", {
      file: "designs/home.elyx",
      depth: "shallow",
    });
    expect(treeRes.status).toBe(200);
    expect(JSON.parse(treeRes.body)).toEqual({ tree: { id: "root", meta: { name: "Home" } } });

    const tokensRes = await call("POST", "/integrations/elyx/tokens", {
      file: "designs/home.elyx",
    });
    expect(tokensRes.status).toBe(200);
    expect(JSON.parse(tokensRes.body)).toEqual({ tokens: { "--accent": "#2563eb" } });

    const diagRes = await call("POST", "/integrations/elyx/diagnostics", {});
    expect(diagRes.status).toBe(200);
    expect(JSON.parse(diagRes.body)).toEqual({
      status: "scan-failed",
      issues: [],
      error: "lint crash",
    });
  });

  it("enforces loopback guard, zod validation, and path traversal rejection over HTTP", async () => {
    const badHost = await call("GET", "/integrations/elyx", undefined, { host: `evil.example:${port}` });
    expect(badHost.status).toBe(421);

    const badOrigin = await call(
      "POST",
      "/integrations/elyx/render",
      { file: "designs/home.elyx" },
      { origin: "https://evil.example" },
    );
    expect(badOrigin.status).toBe(403);

    const badContentType = await call(
      "POST",
      "/integrations/elyx/render",
      { file: "designs/home.elyx" },
      { "content-type": "text/plain" },
    );
    expect(badContentType.status).toBe(415);

    const traversal = await call("POST", "/integrations/elyx/render", { file: "../secret.elyx" });
    expect(traversal.status).toBe(400);

    const invalidDepth = await call("POST", "/integrations/elyx/tree", {
      file: "designs/home.elyx",
      depth: "deep",
    });
    expect(invalidDepth.status).toBe(400);

    const wrongMethod = await call("GET", "/integrations/elyx/render");
    expect(wrongMethod.status).toBe(405);

    const unknownSubroute = await call("POST", "/integrations/elyx/login", {});
    expect(unknownSubroute.status).toBe(404);
  });
});
