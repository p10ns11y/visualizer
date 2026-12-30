import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { validateManifest } from "./gen-stage-layout.mjs";
import { solveWithGecode } from "./minizinc-wasm.mjs";
import { scanMiniZincSubset } from "./scan-stage-layout-mzn.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const table = JSON.parse(readFileSync(join(root, "stage-layout.json"), "utf8"));
const manifest = JSON.parse(readFileSync(join(root, "scripts/stage-layout-manifest.json"), "utf8"));
const model = readFileSync(join(root, "scripts/stage-layout.mzn"), "utf8");

function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

test("committed solver is gecode", () => {
  assert.equal(table.solver, "gecode");
  assert.equal(table.solverVersion, "6.6.2");
});

test("MiniZinc model stays in the Pumpkin integer subset", () => {
  assert.deepEqual(scanMiniZincSubset(model), []);
  assert.ok(scanMiniZincSubset("var set of 1..3: s;").length > 0);
  assert.ok(scanMiniZincSubset("var float: x;").length > 0);
  assert.ok(scanMiniZincSubset("constraint diffn(x, y, w, h);").length > 0);
  assert.ok(scanMiniZincSubset('include "globals.mzn";').length > 0);
  assert.ok(scanMiniZincSubset("constraint unknown_global(x);").length > 0);
  assert.deepEqual(scanMiniZincSubset("constraint disjunctive(s, d); constraint cumulative(s, d, r, b);"), []);
});

test("unknown required ids, duplicate ids, and unknown stages are located errors", () => {
  const file = "scripts/stage-layout-manifest.json";
  assert.deepEqual(
    validateManifest(
      {
        components: [{ id: "header" }],
        stages: [{ id: "composing", required: ["missing"] }],
      },
      file,
    ),
    [`${file}: stage composing: unknown required component "missing"`],
  );
  assert.deepEqual(
    validateManifest(
      {
        components: [{ id: "header" }, { id: "header" }],
        stages: [{ id: "composing", required: ["header"] }],
      },
      file,
    ),
    [`${file}: duplicate component id "header"`],
  );
  assert.deepEqual(
    validateManifest(
      {
        components: [{ id: "header" }],
        stages: [{ id: "drafting", required: ["header"] }],
      },
      file,
    ),
    [`${file}: unknown stage "drafting"`],
  );
});

test("the generator exits non-zero on an unknown required component", () => {
  const dir = mkdtempSync(join(tmpdir(), "stage-layout-"));
  const manifestPath = join(dir, "manifest.json");
  const bad = structuredClone(manifest);
  bad.stages[0].required.push("missing-part");
  writeFileSync(manifestPath, `${JSON.stringify(bad, null, 2)}\n`);
  const generated = spawnSync(process.execPath, [join(root, "scripts/gen-stage-layout.mjs")], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, STAGE_LAYOUT_MANIFEST: manifestPath },
  });
  assert.notEqual(generated.status, 0);
  assert.match(generated.stderr, /stage composing: unknown required component "missing-part"/);
});

test("a timed-out solve exits non-zero and writes no partial table", async () => {
  const before = readFileSync(join(root, "stage-layout.json"), "utf8");
  const beforeSdk = readFileSync(join(root, "packages/sdk/src/stage-layout-table.json"), "utf8");
  await assert.rejects(() => solveWithGecode({ model: "var 1..1: x; solve satisfy;", timeoutMs: 1 }), /timed out/);
  const dir = mkdtempSync(join(tmpdir(), "stage-layout-"));
  const manifestPath = join(dir, "manifest.json");
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const generated = spawnSync(process.execPath, [join(root, "scripts/gen-stage-layout.mjs")], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, STAGE_LAYOUT_TIMEOUT_MS: "1", STAGE_LAYOUT_MANIFEST: manifestPath },
  });
  assert.notEqual(generated.status, 0);
  assert.equal(readFileSync(join(root, "stage-layout.json"), "utf8"), before);
  assert.equal(readFileSync(join(root, "packages/sdk/src/stage-layout-table.json"), "utf8"), beforeSdk);
});

test("every row fits the viewport", () => {
  for (const row of table.rows) {
    for (const component of row.components) {
      assert.ok(component.x >= 0, `${row.stage} ${component.id} x`);
      assert.ok(component.y >= 0, `${row.stage} ${component.id} y`);
      assert.ok(component.x + component.w <= row.viewport, `${row.stage} ${component.id} width`);
      assert.ok(component.y + component.h <= row.height, `${row.stage} ${component.id} height`);
    }
  }
});

test("mounted components do not overlap", () => {
  for (const row of table.rows) {
    for (let i = 0; i < row.components.length; i++) {
      for (let j = i + 1; j < row.components.length; j++) {
        assert.equal(
          overlaps(row.components[i], row.components[j]),
          false,
          `${row.stage}@${row.viewport}: ${row.components[i].id} overlaps ${row.components[j].id}`,
        );
      }
    }
  }
});

test("dynamic cap holds and required components mount", () => {
  for (const row of table.rows) {
    const stage = manifest.stages.find((s) => s.id === row.stage);
    const mounted = new Set(row.components.map((c) => c.id));
    for (const id of stage.required) assert.ok(mounted.has(id), `${row.stage} missing ${id}`);
    const dynamic = row.components.filter((c) => c.kind === "dynamic");
    const profile = row.viewport < 768 ? "mobile" : row.viewport < 1024 ? "tablet" : "desktop";
    assert.ok(dynamic.length <= manifest.dynamicCap[profile], `${row.stage}@${row.viewport} cap`);
  }
});

test("static components keep the same slot across stages", () => {
  const viewports = [...new Set(table.rows.map((r) => r.viewport))];
  for (const viewport of viewports) {
    const rows = table.rows.filter((r) => r.viewport === viewport);
    const first = rows[0];
    for (const component of first.components.filter((c) => c.kind === "static")) {
      for (const row of rows.slice(1)) {
        const other = row.components.find((c) => c.id === component.id);
        if (!other) continue;
        assert.equal(other.slot, component.slot, `${component.id} slot changed at ${viewport}`);
      }
    }
  }
});

// [SPIKE] Bug: the solver put the dock at y=732 while the real dock sat near y=640, because the table assumed a
// 36 px header on top and a 56 px dock. The real shell has the bar at the bottom and a taller dock. Property: in
// every row the bar is flush with the bottom pad, the dock sits one gap above it, and both use the measured frames.
test("every row puts the measured dock one gap above the measured bottom bar", () => {
  for (const row of table.rows) {
    const profile = row.viewport < 768 ? "mobile" : "desktop";
    const frames = manifest.frames[profile];
    const bar = row.components.find((c) => c.id === "header");
    assert.ok(bar, `${row.stage}@${row.viewport}: no bar`);
    assert.equal(bar.h, frames.bar, `${row.stage}@${row.viewport}: bar height`);
    assert.equal(bar.y + bar.h, row.height - 12, `${row.stage}@${row.viewport}: bar flush with the bottom pad`);
    const dock = row.components.find((c) => c.id === "prompt");
    if (!dock) continue;
    assert.equal(dock.h, frames.dock, `${row.stage}@${row.viewport}: dock height`);
    assert.equal(dock.y + dock.h + 12, bar.y, `${row.stage}@${row.viewport}: dock one gap above the bar`);
  }
});
