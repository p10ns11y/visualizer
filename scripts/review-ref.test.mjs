import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { RESERVED_PORTS, describeRef, parseArgs, pickPort } from "./review-ref.mjs";

const root = resolve(import.meta.dirname, "..");
const script = resolve(root, "scripts/review-ref.mjs");

describe("review:ref", () => {
  it("parses a ref and options", () => {
    assert.deepEqual(parseArgs(["origin/main", "--dry-run"]), {
      ref: "origin/main",
      current: false,
      dryRun: true,
      dev: false,
      port: undefined,
      help: false,
    });
    assert.equal(parseArgs(["--current", "--dev"]).dev, true);
    assert.equal(parseArgs(["--", "HEAD"]).ref, "HEAD");
  });

  it("refuses reserved ports, bad ports, unknown options, and two refs", () => {
    for (const port of ["4317", "4318", "4319"]) assert.throws(() => parseArgs(["--port", port]), /reserved/);
    assert.throws(() => parseArgs(["--port", "abc"]), /port number/);
    assert.throws(() => parseArgs(["--wat"]), /Unknown option/);
    assert.throws(() => parseArgs(["a", "b"]), /Only one ref/);
  });

  it("resolves HEAD to the current branch and commit, and rejects an unknown ref", () => {
    const head = describeRef(root, "HEAD");
    assert.match(head.commit, /^[0-9a-f]{40}$/);
    assert.equal(head.commit, spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).stdout.trim());
    assert.throws(() => describeRef(root, "refs/heads/does-not-exist-review-ref"), /failed/);
  });

  it("picks a free port outside 4317, 4318, and 4319", async () => {
    for (let i = 0; i < 5; i += 1) {
      const port = await pickPort(undefined);
      assert.ok(port > 0 && !RESERVED_PORTS.has(port));
    }
  });

  it("dry run prints the ref, branch, commit, port, and url without starting a server", () => {
    const result = spawnSync(process.execPath, [script, "HEAD", "--dry-run"], { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /dry run/);
    assert.match(result.stdout, /commit:\s+[0-9a-f]{40}/);
    const port = Number(/port:\s+(\d+)/.exec(result.stdout)?.[1]);
    assert.ok(!RESERVED_PORTS.has(port));
    assert.match(result.stdout, new RegExp(`url:\\s+http://127\\.0\\.0\\.1:${port}`));
    const worktrees = spawnSync("git", ["worktree", "list"], { cwd: root, encoding: "utf8" }).stdout;
    assert.ok(!worktrees.includes("visualizer-review-ref-"));
  });
});
