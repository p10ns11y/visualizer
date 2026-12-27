import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { handoffStageMachine } from "../../apps/web/src/features/runner/handoffStageMachine.ts";
import { FolderSession } from "../../packages/runner/src/projectFolder.ts";
import {
  buildHandoffBundle,
  bundleArchive,
  changePrompt,
  diffHandoffBundles,
  handoffPrompt,
} from "../../packages/sdk/src/handoff-bundle.ts";
import { emptySnapshot } from "../../packages/sdk/src/types.ts";

// xstate lives in the web and sdk workspaces, not at the root; resolve it the way verify:formal does.
const webRequire = createRequire(new URL("../../apps/web/package.json", import.meta.url));
const { createActor } = await import(pathToFileURL(webRequire.resolve("xstate")).href);

const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const system = {
  version: 1,
  id: "system-board",
  title: "Shop",
  type: "architecture",
  nodes: [
    { id: "web", label: "Web", role: "frontend" },
    { id: "db", label: "DB", role: "database" },
  ],
  edges: [{ id: "e1", from: "web", to: "db" }],
};
const board = (text) => ({
  ...emptySnapshot(),
  type: "webApp",
  text,
  flow: "handedOff",
  answers: { who: { choice: "team", by: "human" } },
  items: [{ id: "f1", sheet: "app", kind: "frame", x: 0, y: 0, w: 300, h: 200, text: "Home" }],
  diagramSpecs: { system },
});

describe("BDD two-flow handoff (#196, VIS-10)", () => {
  it("Given a handed-off board When Export handoff runs Then one file holds the system SVG, Mermaid, IR JSON, sheets, and Q&A", () => {
    const archive = JSON.parse(bundleArchive(buildHandoffBundle(board("A team shop"), undefined, { images: true })));
    const paths = archive.files.map((f) => f.path);
    for (const want of ["system.svg", "system.mmd", "handoff.json", "sheets/app.json", "questions.json", "prompt.md"]) {
      assert.ok(paths.includes(want), want);
    }
    assert.equal(archive.manifest.length, paths.length);
  });

  it("Given Start in agent staged a bundle When the harness connects Then the first prompt carries every readable artifact with zero downloads", () => {
    const bundle = buildHandoffBundle(board("A team shop"));
    const text = handoffPrompt(bundle);
    for (const want of ["### handoff.json", "### questions.json", "### system.mmd", "system.svg", "sheets/app.json"]) {
      assert.ok(text.includes(want), want);
    }
    const stage = createActor(handoffStageMachine).start();
    stage.send({ type: "STAGE", digest: bundle.digest });
    stage.send({ type: "DELIVER" });
    stage.send({ type: "DELIVERED" });
    assert.equal(stage.getSnapshot().value, "delivered");
  });

  it("Given a delivered handoff When the board changes and Update handoff runs Then only a change record is sent and the folder copy is patched", () => {
    const root = mkdtempSync(join(tmpdir(), "bdd-fh-"));
    dirs.push(root);
    const session = new FolderSession({ picker: null });
    session.open(root);
    const prev = buildHandoffBundle(board("A team shop"));
    assert.equal(session.writeHandoff({ bundle: prev })[0], 200);
    const next = buildHandoffBundle(board("A team shop with invoices"));
    const record = diffHandoffBundles(prev, next, 2);
    const text = changePrompt(record);
    assert.match(text, /revision 2/);
    assert.match(text, /changed handoff\.json \(text\)/);
    assert.ok(!text.includes("### questions.json"));
    assert.equal(session.writeHandoff({ bundle: next, change: record })[0], 200);
    const log = JSON.parse(readFileSync(join(root, ".visualizer/handoff-changes.json"), "utf8"));
    assert.deepEqual(
      log.records.map((r) => r.revision),
      [2],
    );
    assert.ok(readFileSync(join(root, ".visualizer/.gitignore"), "utf8").includes("handoff.json"));
  });

  it("Given no open folder When the handoff is copied Then nothing is written and the reply says to open the folder", () => {
    const session = new FolderSession({ picker: null });
    const [status, body] = session.writeHandoff({ bundle: buildHandoffBundle(board("x")) });
    assert.equal(status, 409);
    assert.match(body.error, /Open the folder/);
    assert.equal(existsSync(join(tmpdir(), ".visualizer", "handoff.json")), false);
  });
});
