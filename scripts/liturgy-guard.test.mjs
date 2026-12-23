import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";

function runGuard(env = {}, extraArgs = []) {
  const childEnv = { ...process.env, ...env };
  delete childEnv.NODE_TEST_CONTEXT;
  delete childEnv.NODE_CHANNEL_FD;
  delete childEnv.NODE_TEST_WORKER_ID;
  return spawnSync("bash", ["scripts/liturgy-guard.sh", ...extraArgs], {
    encoding: "utf8",
    env: childEnv,
  });
}

describe("liturgy-guard layer selection", () => {
  it("rejects unknown layer names before running any layer", () => {
    const result = runGuard({ LITURGY_LAYERS: "bdd,nope" });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /unknown liturgy layer: nope/);
    assert.doesNotMatch(result.stdout, /liturgy guard passed/);
  });

  it("rejects empty layer segments before running any layer", () => {
    const result = runGuard({ LITURGY_LAYERS: "bdd,,tdd" });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /empty layer name/);
    assert.doesNotMatch(result.stdout, /liturgy guard passed/);
  });

  it("runs a valid subset, writes the report, and dedupes in canonical order", () => {
    const dir = mkdtempSync(join(tmpdir(), "liturgy-guard-"));
    const report = join(dir, "liturgy-report.v1.json");
    const result = runGuard({
      LITURGY_LAYERS: " drift, formal, formal ",
      LITURGY_REPORT_OUT: report,
    });
    assert.equal(result.status, 0, result.stderr + result.stdout);
    const parsed = JSON.parse(readFileSync(report, "utf8"));
    assert.equal(parsed.schema_version, "liturgy-report.v1");
    assert.equal(parsed.status, "pass");
    assert.deepEqual(
      parsed.layers.map((layer) => layer.name),
      ["formal", "drift"],
    );
  });

  it("emits a warning when the elapsed budget is exceeded", () => {
    const result = runGuard({
      LITURGY_LAYERS: "formal",
      LITURGY_WARN_SECONDS: "0",
      GITHUB_ACTIONS: "true",
    });
    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.match(result.stdout + result.stderr, /::warning::liturgy-guard elapsed /);
  });
});
