import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { FolderSession } from "../../packages/runner/src/projectFolder.ts";
import { snapshotFromFolder } from "../../packages/sdk/src/project-folder.ts";
import { validateArchifyLiteSpec } from "../../packages/sdk/src/archify-lite.ts";

const dirs = [];
function scratch(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function quietChild() {
  const out = [];
  return {
    child: { onOutput: (l) => out.push(l), onExit: () => {}, kill: () => {} },
    say: (text) => out.forEach((l) => l(text)),
  };
}

describe("BDD Open folder (#203, VIS-17)", () => {
  it("Given an empty workspace and no native dialog When Open folder is clicked Then the manual path fallback is offered", async () => {
    const session = new FolderSession({ picker: null });
    const [status, body] = await session.pick();
    assert.equal(status, 501);
    assert.equal(body.fallback, "manual");
  });

  it("Given a folder with .elyx design files When it is opened Then Design reflects them without a choice screen", () => {
    const root = scratch("bdd-of-elyx-");
    mkdirSync(join(root, "screens"));
    writeFileSync(join(root, "screens", "home.elyx"), "{}");
    const session = new FolderSession({ picker: null });
    const [status, body] = session.open(root);
    assert.equal(status, 200);
    assert.deepEqual(body.inspection.elyxFiles, ["screens/home.elyx"]);
    const board = snapshotFromFolder(body.inspection);
    assert.equal(board.folder.design, "elyx");
    assert.equal(board.activeSheet, "app");
  });

  it("Given a web app with a dev script When it is opened Then Preview is offered but not started until clicked", async () => {
    const root = scratch("bdd-of-web-");
    writeFileSync(join(root, "package.json"), JSON.stringify({ scripts: { dev: "vite" }, dependencies: { vue: "3" } }));
    const fake = quietChild();
    let spawned = 0;
    const session = new FolderSession({ picker: null, spawn: () => ((spawned += 1), fake.child) });
    const [, body] = session.open(root);
    assert.deepEqual(body.inspection.preview, { script: "dev", command: "npm run dev" });
    assert.equal(spawned, 0, "opening a folder never starts its dev server");
    const pending = session.startPreview({ script: "dev" });
    await new Promise((r) => setTimeout(r, 5));
    fake.say("Local: http://localhost:5174/");
    const [status, started] = await pending;
    assert.equal(status, 200);
    assert.equal(spawned, 1);
    assert.equal(started.preview.url, "http://localhost:5174/");
    session.dispose();
  });

  it("Given a folder with no previewable app When it is opened Then a clear next-step hint replaces Preview", () => {
    const root = scratch("bdd-of-none-");
    writeFileSync(join(root, "README.md"), "# notes");
    const [, body] = new FolderSession({ picker: null }).open(root);
    const board = snapshotFromFolder(body.inspection);
    assert.equal(board.folder.preview, null);
    assert.equal(board.folder.kind, "codebase");
  });

  it("Given a Visualizer-initiated folder When it is opened Then Design, Questions, and System Design auto-fill from .visualizer", () => {
    const root = scratch("bdd-of-vis-");
    mkdirSync(join(root, ".visualizer"));
    const saved = {
      version: 1,
      text: "A booking tool for a small studio",
      attachments: [],
      type: "saas",
      answers: { who: { choice: "team", by: "human" } },
      words: {},
      decisions: [],
      suggestions: {},
      items: [],
      activeSheet: "system",
      freehand: [],
      model: "unset",
      flow: "composing",
      assist: "idle",
      acp: "idle",
      log: [],
      seq: 0,
      exampleKey: "saas",
      diagramSpecs: {
        system: {
          version: 1,
          id: "saved",
          title: "Saved system",
          type: "architecture",
          nodes: [{ id: "a", label: "App", role: "frontend" }],
          edges: [],
        },
      },
    };
    writeFileSync(join(root, ".visualizer", "project.json"), JSON.stringify({ snapshot: saved }));
    const [, body] = new FolderSession({ picker: null }).open(root);
    const board = snapshotFromFolder(body.inspection);
    assert.equal(body.inspection.kind, "visualizer");
    assert.equal(board.type, "saas");
    assert.equal(board.answers.who.choice, "team");
    assert.equal(board.diagramSpecs.system.id, "saved");
    assert.equal(board.exampleKey, "saas");
    assert.equal(board.folder.design, "none", "no forced choice screen for a Visualizer project");
  });

  it("Given a non-Visualizer codebase When it is opened Then System Design is inferred and Design asks for a source", () => {
    const root = scratch("bdd-of-code-");
    writeFileSync(
      join(root, "package.json"),
      JSON.stringify({ dependencies: { react: "19", express: "5", "@prisma/client": "6", "@mui/material": "7" } }),
    );
    const [, body] = new FolderSession({ picker: null }).open(root);
    const board = snapshotFromFolder(body.inspection);
    assert.equal(board.folder.design, "pending");
    assert.deepEqual(board.folder.detected, ["Material UI"]);
    assert.equal(validateArchifyLiteSpec(board.diagramSpecs.system).ok, true);
    assert.deepEqual(
      board.diagramSpecs.system.nodes.map((n) => n.id),
      ["ui", "api", "db"],
    );
    assert.equal(board.text, `Existing project: ${basename(root)}`);
  });
});
