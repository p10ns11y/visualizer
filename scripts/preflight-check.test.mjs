import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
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

test("workflow jobs install @elyx-design/cli@1.0.3 before pnpm install", () => {
  const workflowsDir = fileURLToPath(new URL("../.github/workflows/", import.meta.url));
  const files = readdirSync(workflowsDir).filter((name) => name.endsWith(".yml"));
  assert.ok(files.length > 0);
  for (const file of files) {
    const lines = readFileSync(join(workflowsDir, file), "utf8").split("\n");
    let sawCliInstall = false;
    for (const line of lines) {
      if (/^ {2}[A-Za-z0-9_-]+:\s*$/.test(line)) sawCliInstall = false;
      if (line.includes("npm install --global @elyx-design/cli@1.0.3")) sawCliInstall = true;
      if (line.includes("pnpm install")) {
        assert.equal(sawCliInstall, true, `${file} runs pnpm install before installing @elyx-design/cli@1.0.3`);
      }
    }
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
