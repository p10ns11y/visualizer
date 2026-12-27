import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { handoffStageMachine } from "../../apps/web/src/features/runner/handoffStageMachine.ts";
import { HANDOFF_WRITES, writeFolderHandoff } from "../../packages/runner/src/folderHandoff.ts";
import { handoffOf } from "../../packages/sdk/src/apply.ts";
import {
  admitHandoffBundle,
  applyHandoffChange,
  buildHandoffBundle,
  diffHandoffBundles,
} from "../../packages/sdk/src/handoff-bundle.ts";
import { emptySnapshot } from "../../packages/sdk/src/types.ts";

// xstate lives in the web and sdk workspaces, not at the root; resolve it the way verify:formal does.
const webRequire = createRequire(new URL("../../apps/web/package.json", import.meta.url));
const { createActor } = await import(pathToFileURL(webRequire.resolve("xstate")).href);

const dirs = [];
function scratch(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
const pick = (next, list) => list[Math.floor(next() * list.length)];
const TYPES = ["website", "webApp", "saas", "game", "three", "mobile"];
const ROLES = ["frontend", "backend", "database", "queue", "external"];
const WORDS = ["shop", "cart", "team", "notes", "chat", "map", "admin", "", "  "];

function randomBoard(next) {
  const items = [];
  const sheets = ["app", "system", "f1"];
  for (let i = 0; i < Math.floor(next() * 6); i += 1) {
    items.push({
      id: `n${i}`,
      sheet: pick(next, sheets),
      kind: pick(next, ["note", "frame", "box"]),
      x: Math.floor(next() * 900),
      y: Math.floor(next() * 600),
      text: pick(next, WORDS),
    });
  }
  const nodeCount = Math.floor(next() * 4);
  const nodes = Array.from({ length: nodeCount }, (_, i) => ({ id: `s${i}`, label: `S${i}`, role: pick(next, ROLES) }));
  const edges = nodeCount > 1 ? [{ id: "e0", from: "s0", to: "s1" }] : [];
  const answers = {};
  if (next() > 0.4) answers.who = { choice: pick(next, ["users", "team", "me"]), by: "human" };
  if (next() > 0.4) answers.hold = { choice: pick(next, ["nothing", "files", "records"]), by: "human" };
  return {
    ...emptySnapshot(),
    type: pick(next, TYPES),
    text: pick(next, WORDS),
    answers,
    words: next() > 0.5 ? { who: pick(next, WORDS) } : {},
    freehand: [{ id: "f1", title: "Sketch" }],
    items,
    diagramSpecs: nodeCount
      ? { system: { version: 1, id: "system-board", title: "Sys", type: "architecture", nodes, edges } }
      : {},
  };
}

describe("PBT two-flow handoff (VIS-10)", () => {
  it("INV-031 the bundle is deterministic, carries handoffOf JSON byte-for-byte, and any change record patches prev into next exactly", () => {
    const next = rng(31);
    for (let run = 0; run < 150; run += 1) {
      const a = randomBoard(next);
      const b = randomBoard(next);
      const prev = buildHandoffBundle(a);
      const after = buildHandoffBundle(b);
      assert.deepEqual(buildHandoffBundle(structuredClone(a)), prev);
      assert.equal(prev.files.find((f) => f.path === "handoff.json")?.text, handoffOf(a).json);
      assert.deepEqual(admitHandoffBundle(prev), prev);
      const record = diffHandoffBundles(prev, after, run + 2);
      assert.deepEqual(applyHandoffChange(prev, record), after);
      assert.equal(record.changes.length === 0, prev.digest === after.digest);
      const paths = record.changes.map((c) => c.path);
      assert.deepEqual(paths, [...paths].sort());
      if (record.changes.length) assert.equal(applyHandoffChange(after, record), undefined);
    }
  });

  it("INV-032 folder handoff writes stay inside the folder's .visualizer: only the three handoff files, never through a symlink", () => {
    const next = rng(32);
    for (let run = 0; run < 25; run += 1) {
      const root = scratch("pbt-fh-");
      const outside = scratch("pbt-fh-out-");
      const plant = pick(next, ["none", "dir-link", "file-link", "ignore-link"]);
      if (plant === "dir-link") symlinkSync(outside, join(root, ".visualizer"));
      if (plant === "file-link" || plant === "ignore-link") {
        mkdirSync(join(root, ".visualizer"));
        writeFileSync(join(outside, "victim"), "keep");
        const at = plant === "file-link" ? "handoff.json" : ".gitignore";
        symlinkSync(join(outside, "victim"), join(root, ".visualizer", at));
      }
      const prev = buildHandoffBundle(randomBoard(next));
      const after = buildHandoffBundle(randomBoard(next));
      const change = next() > 0.5 ? diffHandoffBundles(prev, after, 2) : undefined;
      const [status] = writeFolderHandoff(root, { bundle: change ? after : prev, change });
      assert.equal(status, plant === "none" ? 200 : 403, plant);
      assert.deepEqual(
        readdirSync(outside).filter((n) => n !== "victim"),
        [],
      );
      if (plant !== "dir-link" && existsSync(join(outside, "victim"))) {
        assert.equal(readdirSync(outside).length, 1);
      }
      if (plant === "none") {
        const written = readdirSync(join(root, ".visualizer"))
          .map((n) => `.visualizer/${n}`)
          .sort();
        assert.deepEqual(written, [...HANDOFF_WRITES].sort());
        assert.deepEqual(readdirSync(root), [".visualizer"]);
      }
    }
  });

  it("INV-033 a staged bundle goes to a session in full at most once; afterwards only UPDATE moves it until the session ends", () => {
    const EVENTS = [
      "STAGE",
      "DETACH",
      "ATTACH",
      "CLEAR",
      "DELIVER",
      "DELIVERED",
      "FAILED",
      "UPDATE",
      "UPDATED",
      "NO_CHANGE",
      "SESSION_ENDED",
    ];
    const next = rng(33);
    for (let run = 0; run < 300; run += 1) {
      const actor = createActor(handoffStageMachine).start();
      let deliveries = 0;
      let lastRevision = 0;
      for (let step = 0; step < 25; step += 1) {
        const type = pick(next, EVENTS);
        const before = actor.getSnapshot();
        actor.send(
          type === "STAGE" || type === "UPDATED"
            ? { type, digest: `d${step}` }
            : type === "FAILED"
              ? { type, error: "" }
              : { type },
        );
        const after = actor.getSnapshot();
        if (after.value === "delivering" && before.value !== "delivering") {
          assert.equal(before.value, "staged");
          assert.equal(type, "DELIVER");
        }
        if (after.value === "delivered" && before.value === "delivering") {
          deliveries += 1;
          assert.equal(after.context.revision, 1);
          assert.ok(deliveries <= 1, "a second full handoff without the session ending");
        }
        if (after.value === "staged" || after.value === "empty") deliveries = 0;
        if (after.value === "delivered" && before.value === "updating") {
          assert.ok(after.context.revision === lastRevision || after.context.revision === lastRevision + 1);
        }
        if (before.value === "detached" && type === "DELIVER") assert.equal(after.value, "detached");
        lastRevision = after.context.revision;
      }
    }
  });
});
