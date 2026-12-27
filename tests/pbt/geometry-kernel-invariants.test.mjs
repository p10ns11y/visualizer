import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { proveShellRoleContracts, verifyZeroStaticShift } from "../../apps/web/src/shell/geometry-kernel.ts";

const root = resolve(import.meta.dirname, "../..");

describe("geometry kernel invariants", () => {
  it("INV-048 Interval-proved shell RoleContract geometry stays safe across 280-3840px", () => {
    const report = proveShellRoleContracts();
    assert.equal(report.status, "safe");
    for (const role of report.roles) {
      assert.equal(role.status, "safe");
      for (const result of Object.values(role.violations)) {
        assert.equal(result.counts.violated, 0);
        assert.equal(result.counts.unknown, 0);
        assert.equal(result.counts.unknownViolated, 0);
      }
    }
  });

  it("INV-049 Jacobian zero-shift holds on static must-show controls under dynamic reveals", () => {
    const report = verifyZeroStaticShift();
    assert.equal(report.ok, true);
    assert.equal(report.maxAbs, 0);
  });

  it("INV-050 Playwright 1px parity spec compares DOM bounding boxes with geometry-kernel outputs", () => {
    const spec = readFileSync(resolve(root, "apps/web/ui-check/geometry-kernel-parity.spec.ts"), "utf8");
    assert.match(spec, /buildShellGeometryCircuit/);
    assert.match(spec, /320, 359, 360, 390, 768, 1024, 1280/);
    assert.match(spec, /toBeLessThanOrEqual\(tol\)/);
    assert.match(spec, /0\.5/);
    const config = readFileSync(resolve(root, "apps/web/playwright.config.ts"), "utf8");
    assert.match(config, /geometry-kernel-parity/);
  });
});
