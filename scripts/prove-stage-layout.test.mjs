import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { expectedStageViewportKeys, proveStageLayout } from "./prove-stage-layout.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const table = JSON.parse(readFileSync(join(root, "stage-layout.json"), "utf8"));
const manifest = JSON.parse(readFileSync(join(root, "scripts/stage-layout-manifest.json"), "utf8"));

test("committed stage layout rows fit and do not overlap", () => {
  assert.deepEqual(proveStageLayout(table, manifest), []);
  assert.equal(expectedStageViewportKeys(manifest).length, manifest.stages.length * manifest.viewports.length);
});

test("a missing stage by viewport row fails the proof", () => {
  const missing = structuredClone(table);
  missing.rows = missing.rows.filter((row) => !(row.stage === "composing" && row.viewport === 1280));
  const findings = proveStageLayout(missing, manifest);
  assert.ok(findings.includes("missing row composing@1280"));
});

test("an extra stage by viewport row fails the proof", () => {
  const extra = structuredClone(table);
  extra.rows.push({
    stage: "composing",
    viewport: 1440,
    height: 900,
    components: [{ id: "header", x: 12, y: 12, w: 100, h: 36 }],
  });
  const findings = proveStageLayout(extra, manifest);
  assert.ok(findings.includes("extra row composing@1440"));
});

test("a row that overflows or overlaps fails the proof", () => {
  const overflow = proveStageLayout(
    {
      rows: [
        {
          stage: "composing",
          viewport: 320,
          height: 568,
          components: [{ id: "canvas", x: 12, y: 12, w: 400, h: 40 }],
        },
      ],
    },
    { stages: [{ id: "composing" }], viewports: [{ width: 320 }] },
  );
  assert.ok(overflow.some((finding) => finding.includes("exceeds viewport width")));

  const overlap = proveStageLayout(
    {
      rows: [
        {
          stage: "composing",
          viewport: 320,
          height: 568,
          components: [
            { id: "header", x: 12, y: 12, w: 100, h: 36 },
            { id: "canvas", x: 40, y: 20, w: 100, h: 36 },
          ],
        },
      ],
    },
    { stages: [{ id: "composing" }], viewports: [{ width: 320 }] },
  );
  assert.ok(overlap.some((finding) => finding.includes("overlaps")));
});
