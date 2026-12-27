import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import {
  createSandboxBoundary,
  detectDisableAttempts,
  isCrossingLabel,
  isPathWithinBoundary,
} from "../../packages/runner/src/sandboxBoundary.ts";

const dirs = [];

function scratch(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function pick(next, list) {
  return list[Math.floor(next() * list.length)];
}

function randomToken(next, min = 3, max = 10) {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const len = min + Math.floor(next() * (max - min + 1));
  let out = "s";
  for (let i = 0; i < len; i += 1) {
    out += alphabet[Math.floor(next() * alphabet.length)];
  }
  return out;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("PBT sandbox boundary invariants", () => {
  it("INV-021 sandbox boundary stays enforced, blocks escapes, labels crossings, and keeps traces monotonic and privacy-safe", () => {
    const root = scratch("pbt-sb-root-");
    const outside = scratch("pbt-sb-out-");
    const realRoot = realpathSync(root);
    const next = rng(216);

    const boundary = createSandboxBoundary(root, { env: {} });
    const truthyVals = ["1", "true", "yes", "on"];
    const weakModes = ["0", "false", "off", "disabled", "open", "relaxed", "host"];

    for (let i = 0; i < 60; i += 1) {
      const token = randomToken(next);
      const user = randomToken(next, 5, 10);
      const truthy = pick(next, truthyVals);
      const weak = pick(next, weakModes);
      const disableAttempt = {
        env: { VISUALIZER_DISABLE_SANDBOX: truthy, SANDBOX_MODE: weak },
        query: `?disable-sandbox=${truthy}&sandbox=${weak}`,
        flags: { disableSandbox: true, mode: weak },
      };

      const inside = boundary.checkPath(`${token}.txt`, { origin: "pbt.inside" });
      assert.equal(inside.ok, true);
      assert.equal(inside.mode, "enforced");
      assert.equal(inside.label, "inside");
      assert.equal(isPathWithinBoundary(boundary.realRoot(), inside.realPath), true);

      const traversal = boundary.checkPath(`../${token}.txt`, { origin: "pbt.traversal", disableAttempt });
      assert.equal(traversal.ok, false);
      assert.equal(traversal.label, "outside");
      assert.equal(traversal.decision, "blocked");
      assert.ok(detectDisableAttempts(disableAttempt).length >= 6);

      const hostHome = ["", pick(next, ["Users", "home"]), user, "private", `${token}.txt`].join("/");
      const hostName = `${user}-${pick(next, ["macbook", "desktop", "laptop"])}`;
      const tsIp = `100.${64 + (i % 60)}.2.${1 + (i % 200)}`;
      const leaked = boundary.checkPath(hostHome, { origin: `${hostName}/${tsIp}` });
      assert.equal(leaked.ok, false);
      assert.equal(leaked.traceEntry.origin.includes(user), false);
      assert.equal(leaked.traceEntry.origin.includes(tsIp), false);
      assert.equal(leaked.traceEntry.target.includes(user), false);
      assert.equal(leaked.traceEntry.target.includes(root), false);
      assert.equal(leaked.traceEntry.target.includes(realRoot), false);

      const label = pick(next, ["outside", "injected"]);
      const approved = next() > 0.5;
      const crossing = boundary.requestCrossing({
        origin: "pbt.crossing",
        target: join(outside, `${token}.json`),
        label,
        purpose: "explicit seeded check",
        approved,
      });
      assert.equal(crossing.label, label);
      assert.equal(crossing.ok, approved);
      assert.equal(crossing.decision, approved ? "allowed" : "blocked");
    }

    const trace = boundary.trace();
    assert.equal(boundary.mode, "enforced");
    assert.ok(trace.length > 0);
    for (let i = 0; i < trace.length; i += 1) {
      const entry = trace[i];
      assert.equal(entry.mode, "enforced");
      if (i > 0) assert.ok(entry.sequence > trace[i - 1].sequence);
      if (entry.decision === "allowed" && entry.label !== "inside") {
        assert.equal(isCrossingLabel(entry.label), true);
        assert.equal(entry.reason, "explicit_crossing_allowed");
      }
    }
  });
});
