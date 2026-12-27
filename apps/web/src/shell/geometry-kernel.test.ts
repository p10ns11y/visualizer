import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import {
  CircuitBuilder,
  ROLE_CONTRACTS,
  STATIC_SHELL_OUTPUTS,
  buildShellGeometryCircuit,
  directionalSensitivity,
  evalExact,
  evalForward,
  evalInterval,
  evalNamed,
  evalTaylor1D,
  findBreakpoints,
  outputIndex,
  piecewiseLinearPredict,
  prove,
  proveShellRoleContracts,
  proveViolation,
  taylorNodeBounds,
  verifyZeroStaticShift,
} from "./geometry-kernel";

function unaryCircuit(build: (b: CircuitBuilder, x: number) => number, min = -4, max = 4) {
  const b = new CircuitBuilder();
  const x = b.input("x", min, max);
  const y = build(b, x);
  b.output("y", y);
  return { circuit: b.build(), y };
}

function at(values: ArrayLike<number>, index: number): number {
  const value = values[index];
  if (value === undefined) throw new Error(`missing value ${index}`);
  return value;
}

function atItem<T>(items: ArrayLike<T>, index: number): T {
  const value = items[index];
  if (value === undefined) throw new Error(`missing item ${index}`);
  return value;
}

describe("geometry kernel BDD", () => {
  it("Given the three RoleContracts When proveShellRoleContracts runs Then every violation stays safe with zero unknown boxes", () => {
    const report = proveShellRoleContracts();
    expect(report.status).toBe("safe");
    expect(report.roles).toHaveLength(3);
    for (const role of report.roles) {
      expect(role.status).toBe("safe");
      for (const result of Object.values(role.violations)) {
        expect(result.status).toBe("safe");
        expect(result.counts.violated).toBe(0);
        expect(result.counts.unknown).toBe(0);
        expect(result.counts.unknownViolated).toBe(0);
      }
    }
  });

  it("Given a viewport sweep across the header grid switch When findBreakpoints runs Then the exact 360px jump is isolated", () => {
    const circuit = buildShellGeometryCircuit();
    const points = findBreakpoints(circuit, [320, 800, 0, 36, 0], 0, 280, 767);
    expect(points.some((point) => point.t === 360 && point.kind === "jump")).toBe(true);
  });

  it("Given sampled RoleContract points When verifyZeroStaticShift runs Then every static must-show control has a zero reveal Jacobian", () => {
    const report = verifyZeroStaticShift();
    expect(report.ok).toBe(true);
    expect(report.maxAbs).toBe(0);
    expect(report.samples).toBeGreaterThan(0);
  });
});

describe("geometry kernel TDD edges", () => {
  it("evaluates all six ops exactly", () => {
    const b = new CircuitBuilder();
    const x = b.input("x", -4, 4);
    const k = b.const(2);
    const aff = b.affine(
      [
        [x, 3],
        [k, -1],
      ],
      1,
    );
    const prod = b.mul(x, k);
    const relu = b.relu(x);
    const step = b.step(x);
    const strict = b.step(x, { strict: true });
    b.output("aff", aff);
    b.output("prod", prod);
    b.output("relu", relu);
    b.output("step", step);
    b.output("strict", strict);
    const circuit = b.build();
    const pos = evalNamed(circuit, [1.5]);
    expect(pos.aff).toBe(1 + 3 * 1.5 - 2);
    expect(pos.prod).toBe(3);
    expect(pos.relu).toBe(1.5);
    expect(pos.step).toBe(1);
    expect(pos.strict).toBe(1);
    const zero = evalNamed(circuit, [0]);
    expect(zero.relu).toBe(0);
    expect(zero.step).toBe(1);
    expect(zero.strict).toBe(0);
    const neg = evalNamed(circuit, [-2]);
    expect(neg.relu).toBe(0);
    expect(neg.step).toBe(0);
  });

  it("builds derived helpers and flattens affine identities", () => {
    const b = new CircuitBuilder();
    const x = b.input("x", -2, 2);
    const y = b.input("y", -2, 2);
    b.output("add", b.add(x, y));
    b.output("sub", b.sub(x, y));
    b.output("scale", b.scale(x, 4));
    b.output("max", b.max(x, y));
    b.output("min", b.min(x, y));
    b.output("not", b.not(b.ge(x, y)));
    b.output("select", b.select(b.gt(x, y), x, y));
    const named = evalNamed(b.build(), [1, -0.5]);
    expect(named.add).toBe(0.5);
    expect(named.sub).toBe(1.5);
    expect(named.scale).toBe(4);
    expect(named.max).toBe(1);
    expect(named.min).toBe(-0.5);
    expect(named.not).toBe(0);
    expect(named.select).toBe(1);
  });

  it("smooths non-hard steps with a sigmoid when tau > 0", () => {
    const { circuit, y } = unaryCircuit((b, x) => b.step(x, { scale: 2 }));
    const hard = at(evalExact(circuit, [0], 0), y);
    const soft = at(evalExact(circuit, [0], 0.5), y);
    expect(hard).toBe(1);
    expect(soft).toBeCloseTo(0.5, 10);
    const forward = evalForward(circuit, [0], [[1]], 0.5);
    expect(at(atItem(forward.dots, 0), y)).toBeCloseTo(0.25 / (2 * 0.5), 10);
  });

  it("propagates forward-mode derivatives through mul, relu, and hard steps", () => {
    const b = new CircuitBuilder();
    const x = b.input("x", -4, 4);
    const sq = b.mul(x, x);
    const relu = b.relu(x);
    const step = b.step(x, { hard: true });
    b.output("sq", sq);
    const circuit = b.build();
    const fwd = evalForward(circuit, [3], [[1]], 0);
    expect(at(fwd.values, sq)).toBe(9);
    expect(at(atItem(fwd.dots, 0), sq)).toBe(6);
    expect(at(atItem(fwd.dots, 0), relu)).toBe(1);
    expect(at(atItem(fwd.dots, 0), step)).toBe(0);
    const left = evalForward(circuit, [-1], [[1]], 0);
    expect(at(atItem(left.dots, 0), relu)).toBe(0);
  });

  it("keeps interval arithmetic conservative on every op", () => {
    const b = new CircuitBuilder();
    const x = b.input("x", -3, 3);
    const y = b.input("y", -2, 5);
    const nodes = [
      b.affine(
        [
          [x, -2],
          [y, 3],
        ],
        1,
      ),
      b.mul(x, y),
      b.relu(x),
      b.step(x),
      b.step(x, { strict: true }),
    ];
    const circuit = b.build();
    const iv = evalInterval(circuit, [-3, -2], [3, 5]);
    for (const node of nodes) {
      const bounds = atItem(iv, node);
      expect(bounds.lo).toBeLessThanOrEqual(bounds.hi);
    }
    expect(atItem(iv, atItem(nodes, 2)).lo).toBe(0);
    expect(atItem(iv, atItem(nodes, 3))).toEqual({ lo: 0, hi: 1 });
  });

  it("encloses exact values with the 1D Taylor model, including relu and step crossings", () => {
    const { circuit } = unaryCircuit((b, x) => b.add(b.relu(x), b.step(x)));
    const models = evalTaylor1D(circuit, [0], 0, -1, 1);
    for (let i = 0; i < models.length; i += 1) {
      const bounds = taylorNodeBounds(atItem(models, i));
      for (const t of [-1, -0.25, 0, 0.4, 1]) {
        const exact = at(evalExact(circuit, [t]), i);
        expect(exact).toBeGreaterThanOrEqual(bounds.lo - 1e-9);
        expect(exact).toBeLessThanOrEqual(bounds.hi + 1e-9);
      }
    }
  });

  it("returns unknown when the prove box budget is exhausted", () => {
    const { circuit, y } = unaryCircuit((b, x) => b.sub(b.const(0.5), b.step(x)), -1, 1);
    const boxes = [...prove(circuit, y, [-1], [1], [0.005], { maxBoxes: 1 })];
    expect(boxes.length).toBeLessThanOrEqual(3);
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes.some((box) => box.status === "unknown")).toBe(true);
    const tight = proveViolation(circuit, "y", [-1], [1], [0], { maxBoxes: 1 });
    expect(tight.status).toBe("unknown");
  });

  it("predicts piecewise-linear values and directional sensitivity", () => {
    const { circuit, y } = unaryCircuit((b, x) => b.affine([[x, 2]], 3), 0, 10);
    const predicted = piecewiseLinearPredict(circuit, [0], 0, 2, 5);
    expect(at(predicted, y)).toBe(13);
    const slope = directionalSensitivity(circuit, [2], 0, 0.25);
    expect(at(slope, y)).toBe(2);
  });

  it("catches an injected containment violation and an injected static shift", () => {
    const honest = buildShellGeometryCircuit();
    const violatedCircuit = buildShellGeometryCircuit({ injectViolation: true });
    const shiftedCircuit = buildShellGeometryCircuit({ injectStaticShift: true });
    const tablet = ROLE_CONTRACTS.tablet;
    const lo = [tablet.viewportW.lo, tablet.viewportH.lo, tablet.headerCenterW.lo, tablet.headerEndW.lo, 0];
    const hi = [tablet.viewportW.hi, tablet.viewportH.hi, tablet.headerCenterW.hi, tablet.headerEndW.hi, 1];
    const frac = [0.005, 0.005, 0.005, 0.005, 0.005];
    expect(proveViolation(honest, "viol.headerContainment", lo, hi, frac).status).toBe("safe");
    expect(proveViolation(violatedCircuit, "viol.headerContainment", lo, hi, frac, { maxBoxes: 4000 }).status).toBe(
      "violated",
    );
    expect(proveViolation(shiftedCircuit, "viol.staticShift", lo, hi, frac, { maxBoxes: 4000 }).status).toBe(
      "violated",
    );
    const jac = verifyZeroStaticShift({ injectStaticShift: true });
    expect(jac.ok).toBe(false);
    expect(jac.maxAbs).toBeGreaterThan(0);
  });

  it("matches AppShell padding, header height, and stage size at a desktop sample", () => {
    const named = evalNamed(buildShellGeometryCircuit(), [1280, 800, 80, 96, 0]);
    expect(named["shell.w"]).toBe(1280);
    expect(named["header.x"]).toBe(12);
    expect(named["header.y"]).toBe(12);
    expect(named["header.w"]).toBe(1256);
    expect(named["header.h"]).toBe(36);
    expect(named["stage.w"]).toBe(1256);
    expect(named["stage.h"]).toBe(728);
    expect(named["reveal.opacity"]).toBe(0);
    const mobile = evalNamed(buildShellGeometryCircuit(), [320, 568, 0, 44, 0]);
    expect(mobile["header.h"]).toBe(44);
    expect(mobile["stage.y"]).toBe(68);
    expect(mobile["stage.h"]).toBe(488);
    expect(ROLE_CONTRACTS.mobile.viewportW).toEqual({ lo: 280, hi: 767 });
    expect(STATIC_SHELL_OUTPUTS).toContain("header.x");
  });
});

describe("geometry kernel PBT", () => {
  it("keeps exact evaluations inside interval bounds", () => {
    fc.assert(
      fc.property(fc.double({ min: -3, max: 3, noNaN: true }), fc.double({ min: -2, max: 4, noNaN: true }), (x, y) => {
        const b = new CircuitBuilder();
        const ix = b.input("x", -3, 3);
        const iy = b.input("y", -2, 4);
        b.output("z", b.add(b.mul(ix, iy), b.relu(b.sub(ix, iy))));
        const circuit = b.build();
        const exact = evalExact(circuit, [x, y]);
        const iv = evalInterval(circuit, [-3, -2], [3, 4]);
        for (let i = 0; i < exact.length; i += 1) {
          const bounds = atItem(iv, i);
          expect(at(exact, i)).toBeGreaterThanOrEqual(bounds.lo - 1e-9);
          expect(at(exact, i)).toBeLessThanOrEqual(bounds.hi + 1e-9);
        }
      }),
      { numRuns: 40 },
    );
  });

  it("keeps exact evaluations inside Taylor enclosures", () => {
    fc.assert(
      fc.property(fc.double({ min: -2, max: 2, noNaN: true }), (x) => {
        const { circuit } = unaryCircuit((b, wire) => b.mul(wire, b.relu(b.sub(wire, b.const(-0.5)))), -2, 2);
        const models = evalTaylor1D(circuit, [0], 0, -2, 2);
        const exact = evalExact(circuit, [x]);
        for (let i = 0; i < exact.length; i += 1) {
          const bounds = taylorNodeBounds(atItem(models, i));
          expect(at(exact, i)).toBeGreaterThanOrEqual(bounds.lo - 1e-8);
          expect(at(exact, i)).toBeLessThanOrEqual(bounds.hi + 1e-8);
        }
      }),
      { numRuns: 40 },
    );
  });

  it("reconstructs f(w1) from f(w0) + J*(w1-w0) inside a breakpoint-free piece", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.2, max: 3.5, noNaN: true }),
        fc.double({ min: 0.2, max: 3.5, noNaN: true }),
        (w0, w1) => {
          const { circuit, y } = unaryCircuit((b, x) => b.add(b.relu(x), b.scale(x, 3)), 0, 4);
          const predicted = piecewiseLinearPredict(circuit, [0], 0, w0, w1);
          const exact = at(evalExact(circuit, [w1]), y);
          expect(at(predicted, y)).toBeCloseTo(exact, 8);
        },
      ),
      { numRuns: 30 },
    );
  });

  it("keeps shell geometry inside RoleContract ranges", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 768, max: 1023, noNaN: true }),
        fc.double({ min: 768, max: 1366, noNaN: true }),
        fc.double({ min: 0, max: 120, noNaN: true }),
        fc.double({ min: 36, max: 120, noNaN: true }),
        (w, h, center, end) => {
          const named = evalNamed(buildShellGeometryCircuit(), [w, h, center, end, 0.3]);
          expect(named["viol.headerContainment"]).toBeLessThanOrEqual(0);
          expect(named["viol.stageMinWidth"]).toBeLessThanOrEqual(0);
          expect(named["stage.w"]).toBeGreaterThanOrEqual(256);
          const circuit = buildShellGeometryCircuit();
          const deriv = directionalSensitivity(circuit, [w, h, center, end, 0.3], 4, 0);
          expect(at(deriv, outputIndex(circuit, "header.x"))).toBe(0);
        },
      ),
      { numRuns: 25 },
    );
  });
});
