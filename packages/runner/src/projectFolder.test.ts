import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request, response } from "./fake-agent.fixture";
import { ElyxAdapter } from "./elyx";
import {
  FolderSession,
  findPreviewUrl,
  inspectProjectFolder,
  nativeFolderPicker,
  resolveOpenFolder,
  resolveWorkspacePreviewTarget,
  type PreviewProcess,
} from "./projectFolder";
import { createSandboxBoundary } from "./sandboxBoundary";
import { createRunnerRoutes, type RunnerRoutes } from "./server";

const dirs: string[] = [];
const scratch = (prefix: string) => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function webApp(): string {
  const root = scratch("of-web-");
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({
      name: "shop",
      scripts: { dev: "vite", build: "vite build" },
      dependencies: { react: "19", express: "5", pg: "8", "@mui/material": "7" },
    }),
  );
  writeFileSync(join(root, "pnpm-lock.yaml"), "");
  mkdirSync(join(root, "src"));
  mkdirSync(join(root, "server"));
  return root;
}

function fakeChild() {
  const out: Array<(text: string) => void> = [];
  const exits: Array<(code: number | null) => void> = [];
  let killed = 0;
  const child: PreviewProcess = {
    onOutput: (listener) => void out.push(listener),
    onExit: (listener) => void exits.push(listener),
    kill: () => {
      killed += 1;
      for (const listener of exits) listener(null);
    },
  };
  return { child, say: (text: string) => out.forEach((l) => l(text)), killed: () => killed };
}

type RouteReply = {
  inspection: { name: string; kind: string } & Record<string, unknown>;
  preview: unknown;
  fallback?: string;
  [key: string]: unknown;
};

async function hit(routes: RunnerRoutes, method: string, path: string, body?: unknown) {
  const reply = response();
  await routes.handle(request(method, body), reply.res, path);
  return { status: reply.reply.status, json: JSON.parse(reply.reply.body || "{}") as RouteReply };
}

describe("Open folder runner routes (#203)", () => {
  it("opens a typed folder, returns only relative facts, and never spawns on open", async () => {
    const root = webApp();
    let spawned = 0;
    const roots: Array<string | undefined> = [];
    const routes = createRunnerRoutes({}, () => {}, {
      folder: { picker: null, spawn: () => ((spawned += 1), fakeChild().child) },
      elyxFor: (r) => (roots.push(r), new ElyxAdapter({ workspaceRoot: r, enabled: false })),
    });
    const opened = await hit(routes, "POST", "/runner/folder/open", { path: root });
    expect(opened.status).toBe(200);
    expect(opened.json.inspection).toMatchObject({
      name: root.split("/").at(-1),
      kind: "codebase",
      preview: { script: "dev", command: "pnpm run dev" },
      topDirs: ["server", "src"],
    });
    expect(JSON.stringify(opened.json)).not.toContain(root);
    expect(spawned).toBe(0);
    expect(roots).toHaveLength(1);
    const view = await hit(routes, "GET", "/runner/folder");
    expect(view.json.inspection.name).toBe(opened.json.inspection.name);
    expect(view.json.preview).toEqual({ status: "stopped" });
    await routes.close();
  });

  it("answers the picker route with the manual fallback when no dialog exists", async () => {
    const routes = createRunnerRoutes({}, () => {}, { folder: { picker: null } });
    const picked = await hit(routes, "POST", "/runner/folder/pick", {});
    expect(picked.status).toBe(501);
    expect(picked.json.fallback).toBe("manual");
    await routes.close();
  });

  it("opens the folder a native picker returns and treats cancel as quiet", async () => {
    const root = webApp();
    const outcomes = [{ kind: "cancelled" as const }, { kind: "picked" as const, path: root }];
    const routes = createRunnerRoutes({}, () => {}, {
      folder: { picker: async () => outcomes.shift() ?? { kind: "cancelled" } },
      elyxFor: (r) => new ElyxAdapter({ workspaceRoot: r, enabled: false }),
    });
    expect((await hit(routes, "POST", "/runner/folder/pick", {})).json).toEqual({ cancelled: true });
    const picked = await hit(routes, "POST", "/runner/folder/pick", {});
    expect(picked.status).toBe(200);
    expect(picked.json.inspection.kind).toBe("codebase");
    await routes.close();
  });

  it("starts Preview only on an explicit request for the offered script and stops it on close", async () => {
    const root = webApp();
    const fake = fakeChild();
    const routes = createRunnerRoutes({}, () => {}, {
      folder: { picker: null, spawn: () => fake.child, previewTimeoutMs: 2000 },
      elyxFor: (r) => new ElyxAdapter({ workspaceRoot: r, enabled: false }),
    });
    expect((await hit(routes, "POST", "/runner/folder/preview/start", { script: "dev" })).status).toBe(409);
    await hit(routes, "POST", "/runner/folder/open", { path: root });
    expect((await hit(routes, "POST", "/runner/folder/preview/start", { script: "start" })).status).toBe(400);
    expect((await hit(routes, "POST", "/runner/folder/preview/start", { script: "rm -rf" })).status).toBe(400);
    const started = hit(routes, "POST", "/runner/folder/preview/start", { script: "dev" });
    await new Promise((r) => setTimeout(r, 10));
    fake.say("\u001b[32m  ➜  Local:   http://localhost:5179/\u001b[0m\n");
    const running = await started;
    expect(running.status).toBe(200);
    expect(running.json.preview).toEqual({ status: "running", script: "dev", url: "http://localhost:5179/" });
    const closed = await hit(routes, "POST", "/runner/folder/close", {});
    expect(closed.json.preview).toEqual({ status: "stopped" });
    expect(fake.killed()).toBe(1);
    await routes.close();
  });

  it("refuses unknown folder routes, relative paths, files, and drive roots", async () => {
    const root = webApp();
    const routes = createRunnerRoutes({}, () => {}, { folder: { picker: null } });
    expect((await hit(routes, "POST", "/runner/folder/nope", {})).status).toBe(404);
    expect((await hit(routes, "POST", "/runner/folder/open", { path: "relative/dir" })).status).toBe(400);
    expect((await hit(routes, "POST", "/runner/folder/open", { path: join(root, "package.json") })).status).toBe(400);
    expect((await hit(routes, "POST", "/runner/folder/open", { path: "/" })).status).toBe(400);
    expect((await hit(routes, "POST", "/runner/folder/rescan", {})).status).toBe(409);
    await routes.close();
  });
});

describe("Open folder inspection", () => {
  it("reads .visualizer boards, finds .elyx files, and skips symlinked escapes", () => {
    const root = scratch("of-vis-");
    const outside = scratch("of-out-");
    mkdirSync(join(root, ".visualizer"));
    writeFileSync(join(root, ".visualizer", "project.json"), JSON.stringify({ snapshot: { version: 1, text: "x" } }));
    mkdirSync(join(root, "design", "screens"), { recursive: true });
    writeFileSync(join(root, "design", "screens", "home.elyx"), "{}");
    writeFileSync(join(outside, "secret.elyx"), "{}");
    writeFileSync(join(outside, "package.json"), JSON.stringify({ scripts: { dev: "evil" } }));
    symlinkSync(outside, join(root, "escape"));
    symlinkSync(join(outside, "package.json"), join(root, "package.json"));
    const inspected = inspectProjectFolder(root);
    expect(inspected.ok).toBe(true);
    if (!inspected.ok) return;
    expect(inspected.value.kind).toBe("visualizer");
    expect(inspected.value.visualizer).toEqual({ hasBoard: true, snapshot: { version: 1, text: "x" } });
    expect(inspected.value.elyxFiles).toEqual(["design/screens/home.elyx"]);
    expect(inspected.value.preview).toBeNull();
  });

  it("classifies an empty folder and rejects NUL and traversal paths", () => {
    const root = scratch("of-empty-");
    const inspected = inspectProjectFolder(root);
    expect(inspected.ok && inspected.value.kind).toBe("empty");
    expect(resolveOpenFolder(`${root}\0x`).ok).toBe(false);
    expect(resolveOpenFolder(`${root}/../${root.split("/").at(-1)}`).ok).toBe(false);
    expect(resolveOpenFolder(42).ok).toBe(false);
  });

  it("finds loopback dev URLs only", () => {
    expect(findPreviewUrl("ready on http://127.0.0.1:3000")).toBe("http://localhost:3000/");
    expect(findPreviewUrl("Network: http://0.0.0.0:8080/")).toBe("http://localhost:8080/");
    expect(findPreviewUrl("see https://example.com:443/")).toBeUndefined();
    expect(findPreviewUrl("no url here")).toBeUndefined();
  });

  it("opens no native dialog under CI or the manual override", async () => {
    expect(nativeFolderPicker({ platform: "darwin", env: { CI: "true" } })).toBeUndefined();
    expect(nativeFolderPicker({ platform: "darwin", env: { VISUALIZER_FOLDER_PICKER: "manual" } })).toBeUndefined();
    expect(nativeFolderPicker({ platform: "linux", env: {} })).toBeUndefined();
    expect(nativeFolderPicker({ platform: "win32", env: {} })).toBeUndefined();
    const calls: string[] = [];
    const picker = nativeFolderPicker({
      platform: "darwin",
      env: {},
      exec: async (file) => (calls.push(file), { code: 0, stdout: "/tmp/project/\n", missing: false }),
    });
    expect(await picker?.()).toEqual({ kind: "picked", path: "/tmp/project" });
    expect(calls).toEqual(["osascript"]);
    const cancelled = nativeFolderPicker({
      platform: "linux",
      env: { DISPLAY: ":0" },
      exec: async () => ({ code: 1, stdout: "", missing: false }),
    });
    expect(await cancelled?.()).toEqual({ kind: "cancelled" });
    const missing = nativeFolderPicker({
      platform: "linux",
      env: { DISPLAY: ":0" },
      exec: async () => ({ code: 1, stdout: "", missing: true }),
    });
    expect(await missing?.()).toEqual({ kind: "unavailable" });
  });

  it("FolderSession reports a failed Preview when the dev server exits first", async () => {
    const root = webApp();
    const fake = fakeChild();
    const session = new FolderSession({ picker: null, spawn: () => fake.child, previewTimeoutMs: 2000 });
    session.open(root);
    const pending = session.startPreview({ script: "dev" });
    await new Promise((r) => setTimeout(r, 10));
    fake.child.kill();
    const [status, body] = await pending;
    expect(status).toBe(502);
    expect(body).toMatchObject({ preview: { status: "failed" } });
    expect(session.preview.status).toBe("failed");
    session.dispose();
  });

  it("resolves target workspace app in a monorepo from request text or changed files, ignoring untouched exclusions", () => {
    const root = scratch("of-mono-");
    writeFileSync(
      join(root, "package.json"),
      JSON.stringify({
        name: "collab-finder",
        workspaces: ["apps/*", "packages/*"],
        scripts: { dev: "pnpm --filter @app/desktop dev" },
      }),
    );
    writeFileSync(join(root, "pnpm-lock.yaml"), "");
    mkdirSync(join(root, "apps", "desktop"), { recursive: true });
    mkdirSync(join(root, "apps", "web"), { recursive: true });
    mkdirSync(join(root, "packages", "core"), { recursive: true });
    writeFileSync(
      join(root, "apps", "desktop", "package.json"),
      JSON.stringify({ name: "@app/desktop", scripts: { dev: "vite" } }),
    );
    writeFileSync(
      join(root, "apps", "web", "package.json"),
      JSON.stringify({ name: "@app/web", scripts: { dev: "vite" } }),
    );
    writeFileSync(join(root, "packages", "core", "package.json"), JSON.stringify({ name: "@app/core" }));

    const boundary = createSandboxBoundary(root, { origin: "test.mono" });

    // Request targets apps/web while explicitly excluding apps/desktop
    const fromRequest = resolveWorkspacePreviewTarget(boundary, {
      requestText: "Fix the direction screen (web app, apps/web). Leave apps/desktop and src-tauri untouched.",
    });
    expect(fromRequest).toMatchObject({
      relDir: "apps/web",
      script: "dev",
      command: "pnpm --dir apps/web run dev",
      packageName: "@app/web",
    });

    // Changed files inside apps/web pick apps/web over root desktop dev script
    const fromChanged = resolveWorkspacePreviewTarget(boundary, {
      changedPaths: ["apps/web/src/App.tsx", "packages/core/src/direction.ts"],
    });
    expect(fromChanged).toMatchObject({
      relDir: "apps/web",
      script: "dev",
      command: "pnpm --dir apps/web run dev",
    });

    // No target signal falls back to root dev script
    const fallback = resolveWorkspacePreviewTarget(boundary, {});
    expect(fallback).toMatchObject({
      relDir: "",
      script: "dev",
      command: "pnpm run dev",
    });
  });
});
