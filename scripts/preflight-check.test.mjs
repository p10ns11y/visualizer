import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { findElyxBinary, runPreflight } from "./preflight-check.mjs";

test("preflight finds the six worked-example screens and previews at the repo root", () => {
  const errors = runPreflight("install");
  const missingDesign = errors.filter((error) => error.includes("worked-example"));
  assert.deepEqual(missingDesign, []);
});

test("preflight reports a missing Elyx CLI with install instructions", () => {
  const empty = mkdtempSync(join(tmpdir(), "preflight-elyx-"));
  const previous = process.env.PATH;
  process.env.PATH = empty;
  try {
    assert.equal(findElyxBinary(empty), undefined);
    const errors = runPreflight("install", empty);
    assert.equal(
      errors.some(
        (error) => error.includes("Elyx CLI was not found") && error.includes("npm install --global @elyx-design/cli"),
      ),
      true,
    );
  } finally {
    process.env.PATH = previous;
  }
});

test("preflight CLI exits non-zero when the Elyx binary is hidden", () => {
  const empty = mkdtempSync(join(tmpdir(), "preflight-path-"));
  const result = spawnSync(process.execPath, ["scripts/preflight-check.mjs", "--stage", "install"], {
    encoding: "utf8",
    env: { ...process.env, PATH: empty },
    cwd: new URL("..", import.meta.url),
  });
  assert.notEqual(result.status, 0);
  assert.match(`${result.stderr}${result.stdout}`, /Elyx CLI was not found/);
});
