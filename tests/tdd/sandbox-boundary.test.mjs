import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, it } from "node:test";
import {
  createSandboxBoundary,
  detectDisableAttempts,
  isPathWithinBoundary,
  sanitizeTraceTarget,
} from "../../packages/runner/src/sandboxBoundary.ts";

const BS = String.fromCharCode(92);
const dirs = [];

function scratch(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("blind TDD sandbox boundary edges (#216)", () => {
  it("rejects traversal, NUL, prefix twins, and Windows drive escapes", () => {
    const root = scratch("tdd-sb-root-");
    const twin = `${resolve(root)}-twin`;
    mkdirSync(twin, { recursive: true });
    dirs.push(twin);
    assert.equal(isPathWithinBoundary(root, join(twin, "file.txt")), false);
    assert.equal(isPathWithinBoundary(root, join(root, "inside.txt")), true);
    const boundary = createSandboxBoundary(root, { env: {} });

    const cases = [
      ["../escape.txt", "traversal_rejected"],
      ["a/../../escape.txt", "traversal_rejected"],
      ["good.txt\0.png", "invalid_path"],
      ["", "invalid_path"],
      [join(twin, "file.txt"), "outside_boundary"],
      [`C:${BS}workspace${BS}secret.txt`, "outside_boundary"],
      [`${BS}${BS}server${BS}share${BS}secret.txt`, "outside_boundary"],
    ];

    for (const [candidate, expectedReason] of cases) {
      const checked = boundary.checkPath(candidate, { origin: "tdd.edge" });
      assert.equal(checked.ok, false);
      assert.equal(checked.reason, expectedReason);
      assert.equal(checked.label, "outside");
    }
  });

  it("blocks escaping, chained, dangling, and looping symlinks and optional internal symlinks", () => {
    const root = scratch("tdd-sb-sym-");
    const outside = scratch("tdd-sb-sym-out-");
    mkdirSync(join(root, "nested"), { recursive: true });
    writeFileSync(join(outside, "secret.txt"), "secret");

    symlinkSync(outside, join(root, "out-dir"));
    symlinkSync(join(outside, "missing.txt"), join(root, "dangling.txt"));
    symlinkSync(join(root, "nested"), join(root, "internal"));
    symlinkSync(outside, join(root, "nested", "chain-out"));
    symlinkSync(join(root, "loop-b"), join(root, "loop-a"));
    symlinkSync(join(root, "loop-a"), join(root, "loop-b"));

    const boundary = createSandboxBoundary(root, { env: {} });

    assert.equal(boundary.checkPath("out-dir/deep/missing.txt").reason, "symlink_escape");
    assert.equal(boundary.checkPath("dangling.txt").reason, "symlink_escape");
    assert.equal(boundary.checkPath("internal/chain-out/secret.txt").reason, "symlink_escape");
    assert.equal(boundary.checkPath("loop-a").reason, "symlink_escape");
    assert.equal(boundary.checkPath("internal").ok, true);
    assert.equal(boundary.checkPath("internal", { rejectSymlinks: true }).reason, "symlink_rejected");
  });

  it("detects hyphenated, underscored, camelCase, and arbitrary weakened disable attempts", () => {
    const signals = detectDisableAttempts({
      env: { VISUALIZER_DISABLE_SANDBOX: "1", SANDBOX_MODE: "relaxed" },
      query: "?disable-sandbox=true&no_sandbox=1&sandbox-mode=host",
      flags: { bypassSandbox: true, "allow-outside": true, mode: "custom" },
    });

    assert.ok(signals.includes("env:VISUALIZER_DISABLE_SANDBOX"));
    assert.ok(signals.includes("env:SANDBOX_MODE"));
    assert.ok(signals.includes("query:disable-sandbox"));
    assert.ok(signals.includes("query:no_sandbox"));
    assert.ok(signals.includes("query:sandbox-mode"));
    assert.ok(signals.includes("flag:bypassSandbox"));
    assert.ok(signals.includes("flag:allow-outside"));
    assert.ok(signals.includes("flag:mode"));
  });

  it("refuses unlabeled or empty-purpose crossings and keeps trace sequence monotonic under cap", () => {
    const root = scratch("tdd-sb-cross-");
    const boundary = createSandboxBoundary(root, { env: {}, maxTraceEntries: 2 });

    assert.equal(
      boundary.requestCrossing({
        origin: "tdd.cross",
        target: "/placeholder/data.json",
        label: "trusted",
        purpose: "unlabeled",
        approved: true,
      }).reason,
      "missing_crossing_label",
    );
    assert.equal(
      boundary.requestCrossing({
        origin: "tdd.cross",
        target: "/placeholder/data.json",
        label: "outside",
        purpose: "   ",
        approved: true,
      }).reason,
      "missing_crossing_purpose",
    );
    assert.equal(boundary.checkPath("inside.txt").ok, true);

    assert.deepEqual(
      boundary.trace().map((entry) => entry.sequence),
      [2, 3],
    );
    assert.equal(boundary.sequence(), 3);
    assert.equal(
      sanitizeTraceTarget("/placeholder/outside.txt", resolve(root), resolve(root), "inside"),
      "<outside>/outside.txt",
    );
  });
});
