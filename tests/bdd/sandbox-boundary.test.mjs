import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { SANDBOX_MODE, createSandboxBoundary } from "../../packages/runner/src/sandboxBoundary.ts";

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

describe("BDD sandbox boundary (#216)", () => {
  it("Given a workspace boundary When a path stays inside Then access is allowed and traced as inside", () => {
    const root = scratch("bdd-sb-root-");
    mkdirSync(join(root, "designs"), { recursive: true });
    writeFileSync(join(root, "designs", "home.elyx"), "{}");

    const boundary = createSandboxBoundary(root, { env: {} });
    const checked = boundary.checkPath("designs/home.elyx", { origin: "bdd.inside" });

    assert.equal(boundary.mode, SANDBOX_MODE);
    assert.equal(checked.ok, true);
    assert.equal(checked.label, "inside");
    assert.equal(checked.decision, "allowed");
    assert.equal(checked.traceEntry.target, "<boundary>/designs/home.elyx");
  });

  it("Given a host path or disable override When access is attempted Then the boundary stays enforced and blocks it", () => {
    const root = scratch("bdd-sb-root-");
    const outside = scratch("bdd-sb-out-");
    const hostFile = join(outside, "secret.txt");
    writeFileSync(hostFile, "private");
    symlinkSync(outside, join(root, "escape"));

    const boundary = createSandboxBoundary(root, {
      origin: "bdd.init",
      env: { VISUALIZER_DISABLE_SANDBOX: "1", VISUALIZER_SANDBOX: "0" },
      query: "?disable-sandbox=1&sandbox=off",
      flags: { disableSandbox: true, mode: "open" },
    });

    const hostCheck = boundary.checkPath(hostFile, { origin: "bdd.host" });
    const symCheck = boundary.checkPath("escape/secret.txt", { origin: "bdd.symlink" });

    assert.equal(boundary.mode, "enforced");
    assert.equal(hostCheck.ok, false);
    assert.equal(hostCheck.label, "outside");
    assert.equal(hostCheck.decision, "blocked");
    assert.equal(symCheck.ok, false);
    assert.equal(symCheck.reason, "symlink_escape");
    assert.equal(boundary.trace()[0]?.reason, "sandbox_disable_refused");
  });

  it("Given an explicit crossing When labeled outside or injected and approved Then it is recorded in order without weakening normal checks", () => {
    const root = scratch("bdd-sb-root-");
    const outside = scratch("bdd-sb-out-");
    const boundary = createSandboxBoundary(root, { env: {} });

    const denied = boundary.requestCrossing({
      origin: "bdd.crossing",
      target: "/placeholder/host/spec.md",
      label: "outside",
      purpose: "import spec",
    });
    const allowedOutside = boundary.requestCrossing({
      origin: "bdd.crossing",
      target: "/placeholder/host/spec.md",
      label: "outside",
      purpose: "import spec",
      approved: true,
    });
    const allowedInjected = boundary.requestCrossing({
      origin: "bdd.crossing",
      target: "clipboard/snippet.txt",
      label: "injected",
      purpose: "pasted context",
      approved: true,
    });
    const stillBlocked = boundary.checkPath(join(outside, "host.txt"), { origin: "bdd.after" });

    assert.equal(denied.ok, false);
    assert.equal(allowedOutside.ok, true);
    assert.equal(allowedOutside.label, "outside");
    assert.equal(allowedInjected.ok, true);
    assert.equal(allowedInjected.label, "injected");
    assert.equal(stillBlocked.ok, false);
    assert.deepEqual(
      boundary.trace().map((entry) => entry.sequence),
      [1, 2, 3, 4],
    );
  });
});
