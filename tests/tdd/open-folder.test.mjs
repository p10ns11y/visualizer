import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import {
  PACKAGE_JSON_CAP,
  findPreviewUrl,
  inspectProjectFolder,
  resolveOpenFolder,
} from "../../packages/runner/src/projectFolder.ts";
import {
  addLibrary,
  folderSourceOf,
  isFigmaUrl,
  isLoopbackPreviewUrl,
  pickPreviewScript,
} from "../../packages/sdk/src/project-folder.ts";
import { isFolderRelativePath } from "../../packages/sdk/src/folder-source.ts";
import { restoreSession } from "../../packages/sdk/src/session.ts";
import { emptySnapshot } from "../../packages/sdk/src/types.ts";

const dirs = [];
function scratch(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("TDD Open folder edges (#203)", () => {
  it("rejects relative, NUL, traversal, missing, file, and drive-root folder paths", () => {
    const root = scratch("tdd-of-");
    writeFileSync(join(root, "a.txt"), "x");
    for (const bad of [
      "",
      "  ",
      "relative",
      "./x",
      `${root}\0`,
      `${root}/../x`,
      join(root, "missing"),
      join(root, "a.txt"),
      "/",
      null,
      7,
    ]) {
      assert.equal(resolveOpenFolder(bad).ok, false, `accepted ${String(bad)}`);
    }
    assert.equal(resolveOpenFolder(`${root}/`).ok, true);
  });

  it("ignores malformed and oversized package.json without throwing", () => {
    const broken = scratch("tdd-of-broken-");
    writeFileSync(join(broken, "package.json"), "{ not json");
    const big = scratch("tdd-of-big-");
    writeFileSync(join(big, "package.json"), JSON.stringify({ scripts: { dev: "x".repeat(PACKAGE_JSON_CAP) } }));
    for (const root of [broken, big]) {
      const inspected = inspectProjectFolder(root);
      assert.equal(inspected.ok, true);
      assert.equal(inspected.value.preview, null);
      assert.deepEqual(inspected.value.dependencies, []);
    }
  });

  it("never reads a .visualizer board through a symlink that leaves the folder", () => {
    const root = scratch("tdd-of-vis-");
    const outside = scratch("tdd-of-out-");
    writeFileSync(join(outside, "project.json"), JSON.stringify({ snapshot: { version: 1, text: "leak" } }));
    mkdirSync(join(root, ".visualizer"));
    symlinkSync(join(outside, "project.json"), join(root, ".visualizer", "project.json"));
    const inspected = inspectProjectFolder(root);
    assert.equal(inspected.value.kind, "visualizer");
    assert.deepEqual(inspected.value.visualizer, { hasBoard: false });
  });

  it("does not follow a symlinked package.json even when it points inside the folder", () => {
    const root = scratch("tdd-of-inner-");
    mkdirSync(join(root, "real"));
    writeFileSync(join(root, "real", "package.json"), JSON.stringify({ scripts: { dev: "vite" } }));
    symlinkSync(join(root, "real", "package.json"), join(root, "package.json"));
    assert.equal(inspectProjectFolder(root).value.preview, null);
  });

  it("offers only dev or start, preferring dev, and ignores empty or non-string scripts", () => {
    assert.equal(pickPreviewScript({ start: "node .", dev: "vite" }), "dev");
    assert.equal(pickPreviewScript({ start: "node ." }), "start");
    assert.equal(pickPreviewScript({ dev: "  ", start: 3, serve: "x" }), null);
    assert.equal(pickPreviewScript(["dev"]), null);
    assert.equal(pickPreviewScript(null), null);
  });

  it("accepts only figma.com file links and loopback preview URLs", () => {
    assert.equal(isFigmaUrl("https://www.figma.com/design/AbCdEf123/Shop?node-id=1-2"), true);
    assert.equal(isFigmaUrl("https://figma.com/file/AbCdEf123"), true);
    assert.equal(isFigmaUrl("http://www.figma.com/design/AbCdEf123"), false);
    assert.equal(isFigmaUrl("https://figma.com.evil.test/design/AbCdEf123"), false);
    assert.equal(isFigmaUrl("javascript:alert(1)"), false);
    assert.equal(isLoopbackPreviewUrl("http://localhost:5173/"), true);
    assert.equal(isLoopbackPreviewUrl("http://127.0.0.1:3000/app"), true);
    assert.equal(isLoopbackPreviewUrl("http://localhost:0/"), false);
    assert.equal(isLoopbackPreviewUrl("http://localhost.evil.test:80/"), false);
    assert.equal(isLoopbackPreviewUrl("https://localhost:5173/"), false);
    assert.equal(findPreviewUrl("http://localhost:99999/"), undefined);
  });

  it("adds libraries trimmed, bounded, and de-duplicated case-insensitively", () => {
    assert.deepEqual(addLibrary(["Mantine"], "  mantine "), ["Mantine"]);
    assert.deepEqual(addLibrary([], "  Park   UI  "), ["Park UI"]);
    assert.deepEqual(addLibrary([], "   "), []);
    assert.equal(addLibrary([], "x".repeat(80))[0].length, 32);
    const full = Array.from({ length: 12 }, (_, i) => `lib${i}`);
    assert.deepEqual(addLibrary(full, "one more"), full);
  });

  it("keeps a person's design choice across a rescan unless design files appear", () => {
    const base = {
      v: 1,
      name: "shop",
      kind: "codebase",
      elyxFiles: [],
      preview: null,
      dependencies: [],
      topDirs: [],
      visualizer: null,
    };
    const chosen = { ...folderSourceOf(base), design: "figma", figmaUrl: "https://www.figma.com/design/AbCdEf123" };
    assert.equal(folderSourceOf(base, chosen).design, "figma");
    assert.equal(folderSourceOf({ ...base, elyxFiles: ["a.elyx"] }, chosen).design, "elyx");
  });

  it("restores a saved folder board and drops a folder record that smuggles a path", () => {
    const folder = folderSourceOf({
      v: 1,
      name: "shop",
      kind: "codebase",
      elyxFiles: [],
      preview: null,
      dependencies: [],
      topDirs: [],
      visualizer: null,
    });
    const kept = restoreSession({ ...emptySnapshot(), type: "webApp", folder });
    assert.equal(kept.folder.name, "shop");
    const smuggled = restoreSession({
      ...emptySnapshot(),
      type: "webApp",
      folder: { ...folder, name: "/placeholder/host/shop" },
    });
    assert.equal(smuggled.type, "webApp");
    assert.equal(smuggled.folder, undefined);
    assert.equal(isFolderRelativePath(["C:", "x"].join("\\")), false);
    assert.equal(isFolderRelativePath("../x.elyx"), false);
    assert.equal(isFolderRelativePath("screens/../../x.elyx"), false);
    assert.equal(isFolderRelativePath("screens/..hidden/x.elyx"), true);
    assert.equal(isFolderRelativePath("\\\\host\\share"), false);
  });
});
