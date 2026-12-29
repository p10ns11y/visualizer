import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { proveStageLayout } from "./prove-stage-layout.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const table = JSON.parse(readFileSync(join(root, "stage-layout.json"), "utf8"));

test("committed stage layout rows fit and do not overlap", () => {
  assert.deepEqual(proveStageLayout(table), []);
});

test("a row that overflows or overlaps fails the proof", () => {
  const overflow = proveStageLayout({
    rows: [
      {
        stage: "composing",
        viewport: 320,
        height: 568,
        components: [{ id: "canvas", x: 12, y: 12, w: 400, h: 40 }],
      },
    ],
  });
  assert.ok(overflow.some((finding) => finding.includes("exceeds viewport width")));

  const overlap = proveStageLayout({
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
  });
  assert.ok(overlap.some((finding) => finding.includes("overlaps")));
});
