import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { applyPick, applyPrompt, emptySnapshot } from "@p10ns11y/sdk";
import { createRunnerRoutes, type RunnerRoutes } from "./server";
import {
  ensureStore,
  exampleAppFile,
  isExampleKey,
  isProjectId,
  readWorkspace,
  removeProject,
  writeProject,
  writeSession,
} from "./store";

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "visualizer-store-"));
}

function typedBoard() {
  const picked = applyPick(emptySnapshot(), "website", "human");
  return applyPrompt(picked.state, "Kiln & Co. studio page").state;
}

describe("machine store", () => {
  it("creates ~/.visualizer layout, seeds worked examples, and survives a reread", () => {
    const dataDir = tempDir();
    const examplesPath = join(dataDir, "seed-examples.json");
    writeFileSync(
      examplesPath,
      JSON.stringify({
        worked: [
          {
            key: "kiln",
            name: "Kiln & Co.",
            type: "website",
            idea: "Kiln & Co. is a one-page site for a ceramics studio.",
          },
        ],
      }),
    );
    const first = ensureStore({ dataDir, examplesPath });
    expect(first.examples).toEqual([
      {
        key: "kiln",
        name: "Kiln & Co.",
        type: "website",
        idea: "Kiln & Co. is a one-page site for a ceramics studio.",
      },
    ]);
    expect(JSON.parse(readFileSync(join(dataDir, "examples", "kiln.json"), "utf8")).name).toBe("Kiln & Co.");
    const snapshot = typedBoard();
    writeProject({ id: "proj-1", title: "Kiln", type: "website", done: false, updatedAt: 10, snapshot }, { dataDir });
    writeSession({ currentId: "proj-1", snapshot, updatedAt: 11 }, { dataDir });
    const again = readWorkspace({ dataDir });
    expect(again.currentId).toBe("proj-1");
    expect(again.snapshot?.text).toBe("Kiln & Co. studio page");
    expect(again.projects).toHaveLength(1);
    expect(again.projects[0]?.id).toBe("proj-1");
  });

  it("keeps optional diagram specs on session and project writes", () => {
    const dataDir = tempDir();
    ensureStore({ dataDir });
    const snapshot = {
      ...typedBoard(),
      diagramSpecs: {
        system: {
          version: 1 as const,
          id: "system-board",
          title: "Kept",
          type: "architecture" as const,
          nodes: [{ id: "web", label: "Web", role: "frontend" as const }],
          edges: [],
        },
      },
    };
    writeProject({ id: "proj-1", title: "Kiln", type: "website", done: false, updatedAt: 10, snapshot }, { dataDir });
    writeSession({ currentId: "proj-1", snapshot, updatedAt: 11 }, { dataDir });
    const again = readWorkspace({ dataDir });
    expect(again.snapshot?.diagramSpecs?.system?.title).toBe("Kept");
    expect(again.projects[0]?.snapshot.diagramSpecs?.system?.title).toBe("Kept");
    const older = typedBoard();
    writeSession({ currentId: "proj-1", snapshot: older, updatedAt: 12 }, { dataDir });
    expect(readWorkspace({ dataDir }).snapshot?.diagramSpecs).toEqual({});
  });

  it("keeps valid dataModels on session writes and drops invalid persisted models", () => {
    const dataDir = tempDir();
    ensureStore({ dataDir });
    const snapshot = {
      ...typedBoard(),
      dataModels: { form: { title: "Kept" } },
    };
    writeSession({ currentId: "proj-1", snapshot, updatedAt: 11 }, { dataDir });
    expect(readWorkspace({ dataDir }).snapshot?.dataModels).toEqual({ form: { title: "Kept" } });
    writeSession(
      { currentId: "proj-1", snapshot: { ...typedBoard(), dataModels: "nope" }, updatedAt: 12 },
      { dataDir },
    );
    expect(readWorkspace({ dataDir }).snapshot?.dataModels).toEqual({});
    writeSession({ currentId: null, snapshot: emptySnapshot(), updatedAt: 13 }, { dataDir });
    expect(readWorkspace({ dataDir }).snapshot).toBeNull();
  });

  it("seeds generated example apps into the machine folder", () => {
    const dataDir = tempDir();
    const examplesPath = join(dataDir, "seed-examples.json");
    const appsPath = join(dataDir, "apps");
    mkdirSync(join(appsPath, "kiln"), { recursive: true });
    writeFileSync(join(appsPath, "kiln", "index.html"), "<!doctype html><title>Kiln & Co.</title>\n");
    writeFileSync(
      examplesPath,
      JSON.stringify({
        worked: [{ key: "kiln", name: "Kiln & Co.", type: "website", idea: "Kiln & Co. studio." }],
      }),
    );
    ensureStore({ dataDir, examplesPath, appsPath });
    expect(exampleAppFile("kiln", { dataDir })).toBe(join(dataDir, "examples", "kiln", "index.html"));
    expect(readFileSync(join(dataDir, "examples", "kiln", "index.html"), "utf8")).toContain("Kiln & Co.");
  });

  it("clears the current session on Back and forgets a removed project", () => {
    const dataDir = tempDir();
    ensureStore({ dataDir });
    const snapshot = typedBoard();
    writeProject(
      { id: "proj-2", title: "Monthbook", type: "website", done: false, updatedAt: 20, snapshot },
      { dataDir },
    );
    writeSession({ currentId: "proj-2", snapshot }, { dataDir });
    writeSession({ currentId: null, snapshot: null }, { dataDir });
    expect(readWorkspace({ dataDir }).currentId).toBeNull();
    expect(readWorkspace({ dataDir }).snapshot).toBeNull();
    expect(readWorkspace({ dataDir }).projects).toHaveLength(1);
    removeProject("proj-2", { dataDir });
    expect(readWorkspace({ dataDir }).projects).toHaveLength(0);
  });

  it("rejects a missing project id before writing a file", () => {
    const dataDir = tempDir();
    ensureStore({ dataDir });
    expect(() =>
      writeProject(
        {
          id: undefined as unknown as string,
          title: "Kiln",
          type: "website",
          done: false,
          updatedAt: 1,
          snapshot: typedBoard(),
        },
        { dataDir },
      ),
    ).toThrow(/project id was rejected/);
    expect(existsSync(join(dataDir, "projects", "undefined.json"))).toBe(false);
  });

  it("copies legacy platform history into an empty ~/.visualizer history folder", () => {
    const home = tempDir();
    const legacy = join(home, "Library", "Application Support", "visualizer", "history");
    mkdirSync(legacy, { recursive: true });
    writeFileSync(join(legacy, "2026-12.jsonl"), '{"v":1}\n');
    ensureStore({ home, platform: "darwin", env: {} });
    expect(readFileSync(join(home, ".visualizer", "history", "2026-12.jsonl"), "utf8")).toBe('{"v":1}\n');
  });

  it("rejects path traversal keys before reading or writing example files", () => {
    const dataDir = tempDir();
    const examplesPath = join(dataDir, "seed-examples.json");
    writeFileSync(
      examplesPath,
      JSON.stringify({
        worked: [
          { key: "..", name: "Dotdot", type: "website", idea: "escape" },
          { key: ".hidden", name: "Hidden", type: "website", idea: "hidden" },
          { key: "a/../b", name: "Slash", type: "website", idea: "slash" },
          { key: "kiln", name: "Kiln & Co.", type: "website", idea: "Kiln & Co. studio." },
        ],
      }),
    );
    ensureStore({ dataDir, examplesPath });
    expect(isExampleKey("..")).toBe(false);
    expect(isExampleKey(".hidden")).toBe(false);
    expect(isExampleKey("a/../b")).toBe(false);
    expect(isProjectId("..")).toBe(false);
    expect(isProjectId(".hidden")).toBe(false);
    expect(isProjectId("a/../b")).toBe(false);
    expect(exampleAppFile("..", { dataDir })).toBeUndefined();
    expect(exampleAppFile(".hidden", { dataDir })).toBeUndefined();
    expect(exampleAppFile("a/../b", { dataDir })).toBeUndefined();
    expect(existsSync(join(dataDir, "examples", "..json"))).toBe(false);
    expect(existsSync(join(dataDir, ".hidden.json"))).toBe(false);
    expect(readWorkspace({ dataDir }).examples.map((row) => row.key)).toEqual(["kiln"]);
    expect(() =>
      writeProject(
        { id: "..", title: "Escape", type: "website", done: false, updatedAt: 1, snapshot: typedBoard() },
        { dataDir },
      ),
    ).toThrow(/project id was rejected/);
    expect(() =>
      writeProject(
        { id: ".hidden", title: "Hidden", type: "website", done: false, updatedAt: 1, snapshot: typedBoard() },
        { dataDir },
      ),
    ).toThrow(/project id was rejected/);
  });

  it("rejects example files that escape the examples directory through a symlink or prefix", () => {
    const dataDir = tempDir();
    const outside = tempDir();
    mkdirSync(join(dataDir, "examples"), { recursive: true });
    writeFileSync(join(outside, "index.html"), "<!doctype html><title>outside</title>\n");
    symlinkSync(outside, join(dataDir, "examples", "kiln"));
    expect(exampleAppFile("kiln", { dataDir })).toBeUndefined();
    const prefixTwin = `${resolve(join(dataDir, "examples"))}-evil`;
    mkdirSync(prefixTwin, { recursive: true });
    writeFileSync(join(prefixTwin, "index.html"), "<!doctype html><title>prefix</title>\n");
    const escaped = resolve(join(dataDir, "examples"), "..", `${"examples"}-evil`, "index.html");
    expect(escaped.startsWith(`${resolve(join(dataDir, "examples"))}${sep}`)).toBe(false);
    expect(exampleAppFile("../examples-evil", { dataDir })).toBeUndefined();
  });

  it("recovers from a corrupt manifest instead of crashing startup", () => {
    const dataDir = tempDir();
    ensureStore({ dataDir });
    writeFileSync(join(dataDir, "manifest.json"), "{not-json");
    expect(() => ensureStore({ dataDir })).not.toThrow();
    const manifest = JSON.parse(readFileSync(join(dataDir, "manifest.json"), "utf8")) as { version: number };
    expect(manifest.version).toBe(1);
  });

  it("parses the examples catalog once while seeding", () => {
    const dataDir = tempDir();
    const examplesPath = join(dataDir, "seed-examples.json");
    const catalog = JSON.stringify({
      worked: [
        { key: "kiln", name: "Kiln & Co.", type: "website", idea: "Kiln & Co. studio." },
        { key: "month", name: "Monthbook", type: "webApp", idea: "Monthbook plans one month." },
      ],
    });
    writeFileSync(examplesPath, catalog);
    const parse = JSON.parse;
    let catalogParses = 0;
    JSON.parse = ((text: string, reviver?: Parameters<typeof JSON.parse>[1]) => {
      if (text === catalog || text === `${catalog}\n`) catalogParses += 1;
      return parse(text, reviver);
    }) as typeof JSON.parse;
    try {
      ensureStore({ dataDir, examplesPath });
    } finally {
      JSON.parse = parse;
    }
    expect(catalogParses).toBe(1);
    expect(existsSync(join(dataDir, "examples", "kiln.json"))).toBe(true);
    expect(existsSync(join(dataDir, "examples", "month.json"))).toBe(true);
  });
});

describe("workspace routes", () => {
  it("serves the machine store over loopback and restores a saved session", async () => {
    const dataDir = tempDir();
    const examplesPath = join(dataDir, "seed-examples.json");
    writeFileSync(
      examplesPath,
      JSON.stringify({
        worked: [
          {
            key: "kiln",
            name: "Kiln & Co.",
            type: "website",
            idea: "Kiln & Co. is a one-page site for a ceramics studio.",
          },
        ],
      }),
    );
    const routes: RunnerRoutes = createRunnerRoutes({}, () => {}, { store: { dataDir, examplesPath } });
    const server: Server = createServer((request, response) => {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      void routes.handle(request, response, url.pathname).then((handled) => {
        if (!handled) {
          response.writeHead(404);
          response.end();
        }
      });
    });
    await new Promise<void>((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
    const port = (server.address() as AddressInfo).port;
    const call = (method: string, path: string, body?: unknown) =>
      new Promise<{ status: number; json: unknown }>((resolveCall, reject) => {
        const payload = body === undefined ? undefined : JSON.stringify(body);
        const req = httpRequest(
          {
            host: "127.0.0.1",
            port,
            path,
            method,
            headers: {
              host: `127.0.0.1:${port}`,
              ...(payload ? { "content-type": "application/json", "content-length": Buffer.byteLength(payload) } : {}),
            },
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on("data", (chunk) => chunks.push(chunk as Buffer));
            res.on("end", () => {
              resolveCall({
                status: res.statusCode ?? 0,
                json: JSON.parse(Buffer.concat(chunks).toString("utf8") || "null"),
              });
            });
          },
        );
        req.on("error", reject);
        if (payload) req.write(payload);
        req.end();
      });
    try {
      const snapshot = typedBoard();
      const saved = await call("PUT", "/runner/workspace/project", {
        id: "proj-http",
        title: "Kiln",
        type: "website",
        done: false,
        updatedAt: 30,
        snapshot,
      });
      expect(saved.status).toBe(200);
      const session = await call("PUT", "/runner/workspace/session", {
        currentId: "proj-http",
        snapshot,
      });
      expect(session.status).toBe(200);
      const loaded = await call("GET", "/runner/workspace");
      expect(loaded.status).toBe(200);
      expect(loaded.json).toMatchObject({
        currentId: "proj-http",
        examples: [{ key: "kiln", name: "Kiln & Co." }],
      });
      expect((loaded.json as { projects: { id: string }[] }).projects.map((project) => project.id)).toEqual([
        "proj-http",
      ]);
      const cleared = await call("PUT", "/runner/workspace/session", { currentId: null, snapshot: null });
      expect(cleared.status).toBe(200);
      expect((cleared.json as { currentId: string | null }).currentId).toBeNull();
      const missing = await call("GET", "/runner/examples/kiln");
      expect(missing.status).toBe(404);
      const traversal = await call("GET", "/runner/examples/..");
      expect([404, 405]).toContain(traversal.status);
      const hidden = await call("GET", "/runner/examples/.hidden");
      expect(hidden.status).toBe(404);
      const rejected = await call("PUT", "/runner/workspace/project", {
        title: "No id",
        updatedAt: 40,
        snapshot,
      });
      expect(rejected.status).toBe(400);
      expect(existsSync(join(dataDir, "projects", "undefined.json"))).toBe(false);
      const badSession = await call("PUT", "/runner/workspace/session", { currentId: 12, snapshot });
      expect(badSession.status).toBe(400);
    } finally {
      await routes.close();
      await new Promise<void>((resolveClose, reject) =>
        server.close((error) => (error ? reject(error) : resolveClose())),
      );
    }
  });
});
