/**
 * Original implementation using standard interval arithmetic, forward-mode AD, and bisection;
 * inspired by the Calculus of Interfaces research essay (Vercel Labs / Shu Ding).
 *
 * Layer 2 geometry prover for AppShell RoleContract locks across 280–3840 px.
 */

export type Interval = { lo: number; hi: number };

export type CircuitNode =
  | { op: "input"; index: number }
  | { op: "const"; value: number }
  | { op: "affine"; terms: Array<[number, number]>; bias: number }
  | { op: "mul"; a: number; b: number }
  | { op: "relu"; a: number; label?: string }
  | { op: "step"; a: number; strict: boolean; scale: number; hard: boolean; label?: string };

export type CircuitInput = { name: string; min: number; max: number };

export type Circuit = {
  nodes: CircuitNode[];
  inputs: CircuitInput[];
  outputs: Map<string, number>;
};

export type TaylorModel = { c: number; l: number; q: number; rem: Interval };

export type ProofStatus = "safe" | "violated" | "unknown" | "unknownViolated";

export type ProofBox = { lo: Float64Array; hi: Float64Array; status: ProofStatus };

export type BreakpointKind = "kink" | "jump";

export type Breakpoint = { t: number; kind: BreakpointKind; node: number; label?: string };

export type ProveOptions = { maxBoxes?: number };

export type ProveViolationResult = {
  status: "safe" | "violated" | "unknown";
  boxes: ProofBox[];
  counts: { safe: number; violated: number; unknown: number; unknownViolated: number };
  counterexample?: Float64Array;
};

export type ForwardResult = { values: Float64Array; dots: Float64Array[] };

export type RoleName = "mobile" | "tablet" | "desktop";

export type RoleContract = {
  name: RoleName;
  viewportW: Interval;
  viewportH: Interval;
  headerCenterW: Interval;
  headerEndW: Interval;
  dynamicReveal: Interval;
};

export type ShellCircuitOptions = {
  injectViolation?: boolean;
  injectStaticShift?: boolean;
};

const DEFAULT_MAX_BOXES = 50_000;
const DEFAULT_PROVE_MIN_FRACTION = 0.005;
export const DEFAULT_MIN_SPAN_PX = 0.5;
const SHELL_PAD = 12;
const SHELL_GAP_Y = 12;
const HEADER_H = 36;
const HEADER_TOUCH_H = 44;
const HEADER_GAP = 8;
const HEADER_BREAKPOINT = 360;
const HEADER_TOUCH_BREAKPOINT = 600;
const HEADER_START_MIN = 40;
const STAGE_MIN_W = 256;
const STAGE_MIN_H = 400;
const REVEAL_OFFSET_PX = 16;

export const SHELL_INPUT_NAMES = ["viewportW", "viewportH", "headerCenterW", "headerEndW", "dynamicReveal"] as const;

export const STATIC_SHELL_OUTPUTS = [
  "shell.x",
  "shell.y",
  "shell.w",
  "shell.h",
  "header.x",
  "header.y",
  "header.w",
  "header.h",
  "headerStart.x",
  "headerStart.w",
  "headerCenter.x",
  "headerCenter.w",
  "headerEnd.x",
  "headerEnd.w",
  "stage.x",
  "stage.y",
  "stage.w",
  "stage.h",
] as const;

export const SHELL_VIOLATION_OUTPUTS = [
  "viol.headerContainment",
  "viol.headerOverflow",
  "viol.stageMinWidth",
  "viol.stageMinHeight",
  "viol.touchTargetMin",
  "viol.staticShift",
] as const;

export const ROLE_CONTRACTS: Record<RoleName, RoleContract> = {
  mobile: {
    name: "mobile",
    viewportW: { lo: 280, hi: 767 },
    viewportH: { lo: 560, hi: 932 },
    headerCenterW: { lo: 0, hi: 0 },
    headerEndW: { lo: 36, hi: 80 },
    dynamicReveal: { lo: 0, hi: 1 },
  },
  tablet: {
    name: "tablet",
    viewportW: { lo: 768, hi: 1023 },
    viewportH: { lo: 768, hi: 1366 },
    headerCenterW: { lo: 0, hi: 120 },
    headerEndW: { lo: 36, hi: 120 },
    dynamicReveal: { lo: 0, hi: 1 },
  },
  desktop: {
    name: "desktop",
    viewportW: { lo: 1024, hi: 3840 },
    viewportH: { lo: 720, hi: 2160 },
    headerCenterW: { lo: 0, hi: 120 },
    headerEndW: { lo: 36, hi: 120 },
    dynamicReveal: { lo: 0, hi: 1 },
  },
};

function sigmoid(z: number): number {
  if (z >= 0) {
    const e = Math.exp(-z);
    return 1 / (1 + e);
  }
  const e = Math.exp(z);
  return e / (1 + e);
}

function hardStep(v: number, strict: boolean): number {
  return strict ? (v > 0 ? 1 : 0) : v >= 0 ? 1 : 0;
}

function asArray(x: ArrayLike<number>): Float64Array {
  return x instanceof Float64Array ? x : Float64Array.from(x);
}

function must<T>(value: T | undefined, label: string): T {
  if (value === undefined) throw new Error(label);
  return value;
}

function num(values: ArrayLike<number>, index: number): number {
  const value = values[index];
  if (value === undefined) throw new Error(`missing value ${index}`);
  return value;
}

function reqItem<T>(items: ArrayLike<T>, index: number, label: string): T {
  return must(items[index], `${label} ${index}`);
}

function reqNode(circuit: Circuit, index: number): CircuitNode {
  return must(circuit.nodes[index], `missing node ${index}`);
}

function reqInput(circuit: Circuit, index: number): CircuitInput {
  return must(circuit.inputs[index], `missing input ${index}`);
}

function reqDots(dots: Float64Array[], index: number): Float64Array {
  return must(dots[index], `missing tangent ${index}`);
}

function nodeCount(circuit: Circuit): number {
  return circuit.nodes.length;
}

function requireIndex(circuit: Circuit, index: number, label: string): number {
  if (!Number.isInteger(index) || index < 0 || index >= circuit.nodes.length) {
    throw new Error(`${label} index ${index} is outside the circuit`);
  }
  return index;
}

export function outputIndex(circuit: Circuit, name: string): number {
  const index = circuit.outputs.get(name);
  if (index === undefined) throw new Error(`unknown output ${name}`);
  return index;
}

export class CircuitBuilder {
  readonly nodes: CircuitNode[] = [];
  readonly inputs: CircuitInput[] = [];
  readonly outputs = new Map<string, number>();

  input(name: string, min: number, max: number): number {
    const index = this.inputs.length;
    this.inputs.push({ name, min, max });
    this.nodes.push({ op: "input", index });
    return this.nodes.length - 1;
  }

  const(value: number): number {
    this.nodes.push({ op: "const", value });
    return this.nodes.length - 1;
  }

  affine(terms: Array<[number, number]>, bias = 0): number {
    const acc = new Map<number, number>();
    let nextBias = bias;
    const absorb = (wire: number, coeff: number) => {
      if (coeff === 0) return;
      const node = reqNode({ nodes: this.nodes, inputs: this.inputs, outputs: this.outputs }, wire);
      if (node.op === "const") {
        nextBias += node.value * coeff;
        return;
      }
      if (node.op === "affine") {
        nextBias += node.bias * coeff;
        for (const [inner, innerCoeff] of node.terms) absorb(inner, innerCoeff * coeff);
        return;
      }
      acc.set(wire, (acc.get(wire) ?? 0) + coeff);
    };
    for (const [wire, coeff] of terms) absorb(wire, coeff);
    const kept: Array<[number, number]> = [];
    for (const [wire, coeff] of acc) {
      if (coeff !== 0) kept.push([wire, coeff]);
    }
    if (kept.length === 1 && must(kept[0], "affine term")[1] === 1 && nextBias === 0) {
      return must(kept[0], "affine term")[0];
    }
    if (kept.length === 0) return this.const(nextBias);
    this.nodes.push({ op: "affine", terms: kept, bias: nextBias });
    return this.nodes.length - 1;
  }

  add(a: number, b: number): number {
    return this.affine(
      [
        [a, 1],
        [b, 1],
      ],
      0,
    );
  }

  sub(a: number, b: number): number {
    return this.affine(
      [
        [a, 1],
        [b, -1],
      ],
      0,
    );
  }

  scale(a: number, k: number): number {
    return this.affine([[a, k]], 0);
  }

  mul(a: number, b: number): number {
    this.nodes.push({ op: "mul", a, b });
    return this.nodes.length - 1;
  }

  relu(a: number, label?: string): number {
    this.nodes.push(label === undefined ? { op: "relu", a } : { op: "relu", a, label });
    return this.nodes.length - 1;
  }

  step(a: number, opts?: { strict?: boolean; scale?: number; hard?: boolean; label?: string }): number {
    const node: CircuitNode = {
      op: "step",
      a,
      strict: opts?.strict ?? false,
      scale: opts?.scale ?? 1,
      hard: opts?.hard ?? false,
    };
    if (opts?.label !== undefined) node.label = opts.label;
    this.nodes.push(node);
    return this.nodes.length - 1;
  }

  max(a: number, b: number): number {
    return this.add(a, this.relu(this.sub(b, a)));
  }

  min(a: number, b: number): number {
    return this.sub(a, this.relu(this.sub(a, b)));
  }

  not(a: number): number {
    return this.affine([[a, -1]], 1);
  }

  select(c: number, a: number, b: number): number {
    return this.add(b, this.mul(c, this.sub(a, b)));
  }

  ge(a: number, b: number): number {
    return this.step(this.sub(a, b));
  }

  gt(a: number, b: number): number {
    return this.step(this.sub(a, b), { strict: true });
  }

  output(name: string, wire: number): number {
    this.outputs.set(name, wire);
    return wire;
  }

  build(): Circuit {
    return { nodes: this.nodes.slice(), inputs: this.inputs.slice(), outputs: new Map(this.outputs) };
  }
}

function evalStepValue(v: number, node: Extract<CircuitNode, { op: "step" }>, tau: number): number {
  if (tau > 0 && !node.hard) return sigmoid(v / (node.scale * tau));
  return hardStep(v, node.strict);
}

export function evalExact(circuit: Circuit, x: ArrayLike<number>, tau = 0): Float64Array {
  const inputs = asArray(x);
  const values = new Float64Array(nodeCount(circuit));
  for (let i = 0; i < circuit.nodes.length; i += 1) {
    const node = reqNode(circuit, i);
    switch (node.op) {
      case "input":
        values[i] = inputs[node.index] ?? 0;
        break;
      case "const":
        values[i] = node.value;
        break;
      case "affine": {
        let sum = node.bias;
        for (const [wire, coeff] of node.terms) sum += num(values, wire) * coeff;
        values[i] = sum;
        break;
      }
      case "mul":
        values[i] = num(values, node.a) * num(values, node.b);
        break;
      case "relu":
        values[i] = Math.max(0, num(values, node.a));
        break;
      case "step":
        values[i] = evalStepValue(num(values, node.a), node, tau);
        break;
    }
  }
  return values;
}

export function evalForward(
  circuit: Circuit,
  x: ArrayLike<number>,
  tangents: ArrayLike<ArrayLike<number>>,
  tau = 0,
): ForwardResult {
  const inputs = asArray(x);
  const q = tangents.length;
  const values = new Float64Array(nodeCount(circuit));
  const dots: Float64Array[] = [];
  for (let r = 0; r < q; r += 1) dots.push(new Float64Array(nodeCount(circuit)));

  for (let i = 0; i < circuit.nodes.length; i += 1) {
    const node = reqNode(circuit, i);
    switch (node.op) {
      case "input": {
        values[i] = inputs[node.index] ?? 0;
        for (let r = 0; r < q; r += 1) {
          const tangent = must(tangents[r], `missing tangent row ${r}`);
          reqDots(dots, r)[i] = tangent[node.index] ?? 0;
        }
        break;
      }
      case "const":
        values[i] = node.value;
        break;
      case "affine": {
        let sum = node.bias;
        for (const [wire, coeff] of node.terms) sum += num(values, wire) * coeff;
        values[i] = sum;
        for (let r = 0; r < q; r += 1) {
          const dotsR = reqDots(dots, r);
          let d = 0;
          for (const [wire, coeff] of node.terms) d += num(dotsR, wire) * coeff;
          dotsR[i] = d;
        }
        break;
      }
      case "mul": {
        const a = num(values, node.a);
        const b = num(values, node.b);
        values[i] = a * b;
        for (let r = 0; r < q; r += 1) {
          const dotsR = reqDots(dots, r);
          dotsR[i] = num(dotsR, node.a) * b + a * num(dotsR, node.b);
        }
        break;
      }
      case "relu": {
        const a = num(values, node.a);
        values[i] = Math.max(0, a);
        const active = a > 0;
        for (let r = 0; r < q; r += 1) {
          const dotsR = reqDots(dots, r);
          dotsR[i] = active ? num(dotsR, node.a) : 0;
        }
        break;
      }
      case "step": {
        const a = num(values, node.a);
        if (tau > 0 && !node.hard) {
          const v = sigmoid(a / (node.scale * tau));
          values[i] = v;
          const deriv = (v * (1 - v)) / (node.scale * tau);
          for (let r = 0; r < q; r += 1) {
            const dotsR = reqDots(dots, r);
            dotsR[i] = num(dotsR, node.a) * deriv;
          }
        } else {
          values[i] = hardStep(a, node.strict);
        }
        break;
      }
    }
  }
  return { values, dots };
}

function intervalMul(a: Interval, b: Interval): Interval {
  if ((a.lo === 0 && a.hi === 0) || (b.lo === 0 && b.hi === 0)) return { lo: 0, hi: 0 };
  const p1 = a.lo * b.lo;
  const p2 = a.lo * b.hi;
  const p3 = a.hi * b.lo;
  const p4 = a.hi * b.hi;
  return { lo: Math.min(p1, p2, p3, p4), hi: Math.max(p1, p2, p3, p4) };
}

function intervalStep(iv: Interval, strict: boolean): Interval {
  const fullyTrue = strict ? iv.lo > 0 : iv.lo >= 0;
  const fullyFalse = strict ? iv.hi <= 0 : iv.hi < 0;
  if (fullyTrue) return { lo: 1, hi: 1 };
  if (fullyFalse) return { lo: 0, hi: 0 };
  return { lo: 0, hi: 1 };
}

type AffineForm = { bias: number; coeff: Float64Array; rad: number };

function zeroForm(n: number): AffineForm {
  return { bias: 0, coeff: new Float64Array(n), rad: 0 };
}

function constForm(n: number, value: number): AffineForm {
  return { bias: value, coeff: new Float64Array(n), rad: 0 };
}

function formInterval(form: AffineForm, loIn: Float64Array, hiIn: Float64Array): Interval {
  let lo = form.bias - form.rad;
  let hi = form.bias + form.rad;
  for (let i = 0; i < form.coeff.length; i += 1) {
    const c = num(form.coeff, i);
    if (c >= 0) {
      lo += c * (loIn[i] ?? 0);
      hi += c * (hiIn[i] ?? 0);
    } else {
      lo += c * (hiIn[i] ?? 0);
      hi += c * (loIn[i] ?? 0);
    }
  }
  return { lo, hi };
}

function formIsConst(form: AffineForm, value: number): boolean {
  if (form.rad !== 0 || form.bias !== value) return false;
  for (let i = 0; i < form.coeff.length; i += 1) if (num(form.coeff, i) !== 0) return false;
  return true;
}

function scaleForm(form: AffineForm, k: number): AffineForm {
  const coeff = new Float64Array(form.coeff.length);
  for (let i = 0; i < form.coeff.length; i += 1) coeff[i] = num(form.coeff, i) * k;
  return { bias: form.bias * k, coeff, rad: form.rad * Math.abs(k) };
}

function addForms(a: AffineForm, b: AffineForm, kb = 1): AffineForm {
  const coeff = new Float64Array(a.coeff.length);
  for (let i = 0; i < a.coeff.length; i += 1) coeff[i] = num(a.coeff, i) + num(b.coeff, i) * kb;
  return { bias: a.bias + b.bias * kb, coeff, rad: a.rad + b.rad * Math.abs(kb) };
}

function encloseInterval(n: number, iv: Interval): AffineForm {
  const mid = (iv.lo + iv.hi) / 2;
  return { bias: mid, coeff: new Float64Array(n), rad: (iv.hi - iv.lo) / 2 };
}

export function evalInterval(circuit: Circuit, lo: ArrayLike<number>, hi: ArrayLike<number>): Interval[] {
  const loIn = asArray(lo);
  const hiIn = asArray(hi);
  const nIn = circuit.inputs.length;
  const forms: AffineForm[] = Array.from({ length: nodeCount(circuit) }, () => zeroForm(nIn));
  const out: Interval[] = Array.from({ length: nodeCount(circuit) }, () => ({ lo: 0, hi: 0 }));

  for (let i = 0; i < circuit.nodes.length; i += 1) {
    const node = reqNode(circuit, i);
    switch (node.op) {
      case "input": {
        const form = zeroForm(nIn);
        form.coeff[node.index] = 1;
        forms[i] = form;
        out[i] = { lo: loIn[node.index] ?? 0, hi: hiIn[node.index] ?? 0 };
        break;
      }
      case "const":
        forms[i] = constForm(nIn, node.value);
        out[i] = { lo: node.value, hi: node.value };
        break;
      case "affine": {
        let form = constForm(nIn, node.bias);
        for (const [wire, coeff] of node.terms) form = addForms(form, reqItem(forms, wire, "form"), coeff);
        forms[i] = form;
        out[i] = formInterval(form, loIn, hiIn);
        break;
      }
      case "mul": {
        const fa = reqItem(forms, node.a, "form");
        const fb = reqItem(forms, node.b, "form");
        if (formIsConst(fa, 0) || formIsConst(fb, 0)) {
          forms[i] = constForm(nIn, 0);
          out[i] = { lo: 0, hi: 0 };
        } else if (fa.rad === 0 && fa.coeff.every((c) => c === 0)) {
          const scaled = scaleForm(fb, fa.bias);
          forms[i] = scaled;
          out[i] = formInterval(scaled, loIn, hiIn);
        } else if (fb.rad === 0 && fb.coeff.every((c) => c === 0)) {
          const scaled = scaleForm(fa, fb.bias);
          forms[i] = scaled;
          out[i] = formInterval(scaled, loIn, hiIn);
        } else {
          const iv = intervalMul(reqItem(out, node.a, "interval"), reqItem(out, node.b, "interval"));
          forms[i] = encloseInterval(nIn, iv);
          out[i] = iv;
        }
        break;
      }
      case "relu": {
        const src = reqItem(out, node.a, "interval");
        if (src.lo >= 0) {
          forms[i] = reqItem(forms, node.a, "form");
          out[i] = src;
        } else if (src.hi <= 0) {
          forms[i] = constForm(nIn, 0);
          out[i] = { lo: 0, hi: 0 };
        } else {
          const iv = { lo: 0, hi: src.hi };
          forms[i] = encloseInterval(nIn, iv);
          out[i] = iv;
        }
        break;
      }
      case "step": {
        const iv = intervalStep(reqItem(out, node.a, "interval"), node.strict);
        forms[i] = iv.lo === iv.hi ? constForm(nIn, iv.lo) : encloseInterval(nIn, iv);
        out[i] = iv;
        break;
      }
    }
  }
  return out;
}

function taylorBounds(model: TaylorModel): Interval {
  const quad = quadraticRange(model.l, model.q);
  return { lo: model.c + quad.lo + model.rem.lo, hi: model.c + quad.hi + model.rem.hi };
}

function quadraticRange(l: number, q: number): Interval {
  const atNeg = -l + q;
  const atPos = l + q;
  let lo = Math.min(atNeg, atPos, 0);
  let hi = Math.max(atNeg, atPos, 0);
  if (q !== 0) {
    const vertex = -l / (2 * q);
    if (vertex > -1 && vertex < 1) {
      const v = l * vertex + q * vertex * vertex;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  }
  return { lo, hi };
}

function addRem(a: Interval, b: Interval): Interval {
  return { lo: a.lo + b.lo, hi: a.hi + b.hi };
}

function scaleRem(iv: Interval, k: number): Interval {
  return k >= 0 ? { lo: k * iv.lo, hi: k * iv.hi } : { lo: k * iv.hi, hi: k * iv.lo };
}

function mulRem(a: Interval, b: Interval): Interval {
  return intervalMul(a, b);
}

function zeroTaylor(): TaylorModel {
  return { c: 0, l: 0, q: 0, rem: { lo: 0, hi: 0 } };
}

function constTaylor(value: number): TaylorModel {
  return { c: value, l: 0, q: 0, rem: { lo: 0, hi: 0 } };
}

function affineTaylor(models: TaylorModel[], terms: Array<[number, number]>, bias: number): TaylorModel {
  let c = bias;
  let l = 0;
  let q = 0;
  let rem: Interval = { lo: 0, hi: 0 };
  for (const [wire, coeff] of terms) {
    const m = reqItem(models, wire, "taylor");
    c += m.c * coeff;
    l += m.l * coeff;
    q += m.q * coeff;
    rem = addRem(rem, scaleRem(m.rem, coeff));
  }
  return { c, l, q, rem };
}

function mulTaylor(a: TaylorModel, b: TaylorModel): TaylorModel {
  const c = a.c * b.c;
  const l = a.c * b.l + a.l * b.c;
  const q = a.c * b.q + a.q * b.c + a.l * b.l;
  const cubic = a.l * b.q + a.q * b.l;
  const quartic = a.q * b.q;
  let rem: Interval = {
    lo: -Math.abs(cubic) + Math.min(0, quartic),
    hi: Math.abs(cubic) + Math.max(0, quartic),
  };
  const aQuad = quadraticRange(a.l, a.q);
  const bQuad = quadraticRange(b.l, b.q);
  const aPoly: Interval = { lo: a.c + aQuad.lo, hi: a.c + aQuad.hi };
  const bPoly: Interval = { lo: b.c + bQuad.lo, hi: b.c + bQuad.hi };
  rem = addRem(rem, mulRem(aPoly, b.rem));
  rem = addRem(rem, mulRem(bPoly, a.rem));
  rem = addRem(rem, mulRem(a.rem, b.rem));
  return { c, l, q, rem };
}

function encloseRange(bounds: Interval): TaylorModel {
  const mid = (bounds.lo + bounds.hi) / 2;
  const half = (bounds.hi - bounds.lo) / 2;
  return { c: mid, l: 0, q: 0, rem: { lo: -half, hi: half } };
}

function reluTaylor(input: TaylorModel): TaylorModel {
  const bounds = taylorBounds(input);
  if (bounds.lo >= 0) return input;
  if (bounds.hi <= 0) return zeroTaylor();
  const a = bounds.lo;
  const b = bounds.hi;
  const slope = b / (b - a);
  const intercept = -slope * a;
  const upper = affineTaylor([input], [[0, slope]], intercept);
  const upperBounds = taylorBounds(upper);
  const hi = Math.max(0, upperBounds.hi, bounds.hi);
  return encloseRange({ lo: 0, hi });
}

function stepTaylor(input: TaylorModel, strict: boolean): TaylorModel {
  const bounds = taylorBounds(input);
  const fullyTrue = strict ? bounds.lo > 0 : bounds.lo >= 0;
  const fullyFalse = strict ? bounds.hi <= 0 : bounds.hi < 0;
  if (fullyTrue) return constTaylor(1);
  if (fullyFalse) return constTaylor(0);
  return encloseRange({ lo: 0, hi: 1 });
}

export function evalTaylor1D(
  circuit: Circuit,
  x0: ArrayLike<number>,
  inputIndex: number,
  lo: number,
  hi: number,
): TaylorModel[] {
  const base = asArray(x0);
  const mid = (lo + hi) / 2;
  const half = (hi - lo) / 2;
  const models: TaylorModel[] = Array.from({ length: nodeCount(circuit) }, () => zeroTaylor());

  for (let i = 0; i < circuit.nodes.length; i += 1) {
    const node = reqNode(circuit, i);
    switch (node.op) {
      case "input": {
        if (node.index === inputIndex) {
          models[i] = { c: mid, l: half, q: 0, rem: { lo: 0, hi: 0 } };
        } else {
          models[i] = constTaylor(base[node.index] ?? 0);
        }
        break;
      }
      case "const":
        models[i] = constTaylor(node.value);
        break;
      case "affine":
        models[i] = affineTaylor(models, node.terms, node.bias);
        break;
      case "mul":
        models[i] = mulTaylor(reqItem(models, node.a, "taylor"), reqItem(models, node.b, "taylor"));
        break;
      case "relu":
        models[i] = reluTaylor(reqItem(models, node.a, "taylor"));
        break;
      case "step":
        models[i] = stepTaylor(reqItem(models, node.a, "taylor"), node.strict);
        break;
    }
  }
  return models;
}

function straddlesZero(bounds: Interval, strict: boolean, kind: "relu" | "step"): boolean {
  if (kind === "relu") return bounds.lo <= 0 && bounds.hi >= 0 && (bounds.lo < 0 || bounds.hi > 0);
  if (strict) return bounds.lo <= 0 && bounds.hi > 0;
  return bounds.lo < 0 && bounds.hi >= 0;
}

function refineZeroCrossing(
  circuit: Circuit,
  baseX: ArrayLike<number>,
  inputIndex: number,
  wire: number,
  lo: number,
  hi: number,
): number {
  const x = Float64Array.from(asArray(baseX));
  let a = lo;
  let b = hi;
  x[inputIndex] = a;
  let va = num(evalExact(circuit, x), wire);
  x[inputIndex] = b;
  let vb = num(evalExact(circuit, x), wire);
  if (va === 0) return a;
  if (vb === 0) return b;
  for (let i = 0; i < 80; i += 1) {
    const mid = (a + b) / 2;
    x[inputIndex] = mid;
    const vm = num(evalExact(circuit, x), wire);
    if (vm === 0) return mid;
    if ((va < 0 && vm < 0) || (va > 0 && vm > 0)) {
      a = mid;
      va = vm;
    } else {
      b = mid;
      vb = vm;
    }
  }
  const root = (a + b) / 2;
  const nearest = Math.round(root);
  return Math.abs(root - nearest) <= 1e-6 ? nearest : root;
}

function mergeBreakpoints(points: Breakpoint[], tol: number): Breakpoint[] {
  if (points.length === 0) return [];
  const sorted = points.slice().sort((a, b) => a.t - b.t || a.node - b.node);
  const merged: Breakpoint[] = [];
  for (const point of sorted) {
    const last = merged[merged.length - 1];
    if (last && Math.abs(point.t - last.t) <= tol) {
      if (point.kind === "jump" && last.kind !== "jump") {
        last.kind = "jump";
        last.t = point.t;
        last.node = point.node;
        last.label = point.label;
      } else if (point.kind === "jump" && last.kind === "jump") {
        last.t = (last.t + point.t) / 2;
      }
      continue;
    }
    merged.push({ ...point });
  }
  return merged;
}

export function findBreakpoints(
  circuit: Circuit,
  baseX: ArrayLike<number>,
  inputIndex: number,
  lo: number,
  hi: number,
  tol?: number,
): Breakpoint[] {
  const span = hi - lo;
  const tolerance = tol ?? span * 1e-7;
  const found: Breakpoint[] = [];
  const stack: Array<{ lo: number; hi: number }> = [{ lo, hi }];

  while (stack.length > 0) {
    const box = stack.pop();
    if (!box) break;
    const models = evalTaylor1D(circuit, baseX, inputIndex, box.lo, box.hi);
    const crossings: Breakpoint[] = [];
    for (let i = 0; i < circuit.nodes.length; i += 1) {
      const node = reqNode(circuit, i);
      if (node.op === "relu") {
        const bounds = taylorBounds(reqItem(models, node.a, "taylor"));
        if (straddlesZero(bounds, false, "relu")) {
          crossings.push({
            t: refineZeroCrossing(circuit, baseX, inputIndex, node.a, box.lo, box.hi),
            kind: "kink",
            node: i,
            label: node.label,
          });
        }
      } else if (node.op === "step") {
        const bounds = taylorBounds(reqItem(models, node.a, "taylor"));
        if (straddlesZero(bounds, node.strict, "step")) {
          crossings.push({
            t: refineZeroCrossing(circuit, baseX, inputIndex, node.a, box.lo, box.hi),
            kind: "jump",
            node: i,
            label: node.label,
          });
        }
      }
    }
    if (crossings.length === 0) continue;
    if (box.hi - box.lo <= Math.max(tolerance, Number.EPSILON)) {
      const xLo = Float64Array.from(asArray(baseX));
      const xHi = Float64Array.from(asArray(baseX));
      xLo[inputIndex] = box.lo;
      xHi[inputIndex] = box.hi;
      const vLo = evalExact(circuit, xLo);
      const vHi = evalExact(circuit, xHi);
      for (const crossing of crossings) {
        const node = reqNode(circuit, crossing.node);
        if (node.op !== "relu" && node.op !== "step") continue;
        const a = num(vLo, node.a);
        const b = num(vHi, node.a);
        if (a === 0 || b === 0 || a * b < 0) found.push(crossing);
      }
      continue;
    }
    const mid = (box.lo + box.hi) / 2;
    stack.push({ lo: mid, hi: box.hi });
    stack.push({ lo: box.lo, hi: mid });
  }

  const merged = mergeBreakpoints(found, Math.max(tolerance, span * 1e-12));
  return merged.map((point) => {
    const node = reqNode(circuit, point.node);
    if (node.op !== "relu" && node.op !== "step") return point;
    let pad = Math.max(tolerance * 8, span * 1e-6, 1e-6);
    let a = Math.max(lo, point.t - pad);
    let b = Math.min(hi, point.t + pad);
    const x = Float64Array.from(asArray(baseX));
    for (let i = 0; i < 24; i += 1) {
      x[inputIndex] = a;
      const va = num(evalExact(circuit, x), node.a);
      x[inputIndex] = b;
      const vb = num(evalExact(circuit, x), node.a);
      if (va === 0 || vb === 0 || va * vb < 0) break;
      pad *= 2;
      a = Math.max(lo, point.t - pad);
      b = Math.min(hi, point.t + pad);
    }
    return { ...point, t: refineZeroCrossing(circuit, baseX, inputIndex, node.a, a, b) };
  });
}

function midpointOf(lo: Float64Array, hi: Float64Array): Float64Array {
  const mid = new Float64Array(lo.length);
  for (let i = 0; i < lo.length; i += 1) mid[i] = (num(lo, i) + num(hi, i)) / 2;
  return mid;
}

function pickSplitDim(circuit: Circuit, lo: Float64Array, hi: Float64Array, minFraction: ArrayLike<number>): number {
  let best = -1;
  let bestL = 1;
  for (let b = 0; b < circuit.inputs.length; b += 1) {
    const frac = minFraction[b] ?? 0;
    if (!(frac > 0)) continue;
    const input = reqInput(circuit, b);
    const range = input.max - input.min;
    if (!(range > 0)) continue;
    const width = num(hi, b) - num(lo, b);
    const L = width / (range * frac);
    if (L > bestL) {
      bestL = L;
      best = b;
    }
  }
  return best;
}

export function* prove(
  circuit: Circuit,
  outputIndexValue: number,
  lo: ArrayLike<number>,
  hi: ArrayLike<number>,
  minFraction: ArrayLike<number>,
  options?: ProveOptions,
): Generator<ProofBox> {
  const outIdx = requireIndex(circuit, outputIndexValue, "prove output");
  const maxBoxes = options?.maxBoxes ?? DEFAULT_MAX_BOXES;
  const stack: Array<{ lo: Float64Array; hi: Float64Array }> = [{ lo: asArray(lo), hi: asArray(hi) }];
  let seen = 0;

  while (stack.length > 0) {
    if (seen >= maxBoxes) {
      while (stack.length > 0) {
        const rest = stack.pop();
        if (!rest) break;
        yield { lo: rest.lo, hi: rest.hi, status: "unknown" };
      }
      return;
    }
    const box = stack.pop();
    if (!box) break;
    seen += 1;
    const iv = reqItem(evalInterval(circuit, box.lo, box.hi), outIdx, "interval");
    if (iv.hi <= 0) {
      yield { lo: box.lo, hi: box.hi, status: "safe" };
      continue;
    }
    if (iv.lo > 0) {
      yield { lo: box.lo, hi: box.hi, status: "violated" };
      continue;
    }
    const dim = pickSplitDim(circuit, box.lo, box.hi, minFraction);
    if (dim < 0) {
      const mid = midpointOf(box.lo, box.hi);
      const value = num(evalExact(circuit, mid), outIdx);
      yield { lo: box.lo, hi: box.hi, status: value > 0 ? "unknownViolated" : "unknown" };
      continue;
    }
    const mid = (num(box.lo, dim) + num(box.hi, dim)) / 2;
    const leftLo = Float64Array.from(box.lo);
    const leftHi = Float64Array.from(box.hi);
    leftHi[dim] = mid;
    const rightLo = Float64Array.from(box.lo);
    const rightHi = Float64Array.from(box.hi);
    rightLo[dim] = mid;
    stack.push({ lo: rightLo, hi: rightHi });
    stack.push({ lo: leftLo, hi: leftHi });
  }
}

export function proveViolation(
  circuit: Circuit,
  outputName: string,
  lo: ArrayLike<number>,
  hi: ArrayLike<number>,
  minFraction: ArrayLike<number>,
  options?: ProveOptions,
): ProveViolationResult {
  const outIdx = outputIndex(circuit, outputName);
  const boxes = [...prove(circuit, outIdx, lo, hi, minFraction, options)];
  const counts = { safe: 0, violated: 0, unknown: 0, unknownViolated: 0 };
  let counterexample: Float64Array | undefined;
  for (const box of boxes) {
    counts[box.status] += 1;
    if (!counterexample && (box.status === "violated" || box.status === "unknownViolated")) {
      counterexample = midpointOf(box.lo, box.hi);
    }
  }
  let status: ProveViolationResult["status"] = "safe";
  if (counts.violated > 0 || counts.unknownViolated > 0) status = "violated";
  else if (counts.unknown > 0) status = "unknown";
  return { status, boxes, counts, counterexample };
}

export function piecewiseLinearPredict(
  circuit: Circuit,
  baseX: ArrayLike<number>,
  inputIndex: number,
  w0: number,
  w1: number,
): Float64Array {
  const x0 = Float64Array.from(asArray(baseX));
  x0[inputIndex] = w0;
  const tangent = new Float64Array(circuit.inputs.length);
  tangent[inputIndex] = 1;
  const { values, dots } = evalForward(circuit, x0, [tangent], 0);
  const predicted = new Float64Array(values.length);
  const delta = w1 - w0;
  const slope = reqDots(dots, 0);
  for (let i = 0; i < values.length; i += 1) predicted[i] = num(values, i) + num(slope, i) * delta;
  return predicted;
}

export function directionalSensitivity(
  circuit: Circuit,
  x: ArrayLike<number>,
  inputIndex: number,
  tau = 0.25,
): Float64Array {
  const tangent = new Float64Array(circuit.inputs.length);
  tangent[inputIndex] = 1;
  return reqDots(evalForward(circuit, x, [tangent], tau).dots, 0);
}

function absWire(b: CircuitBuilder, wire: number): number {
  return b.add(b.relu(wire), b.relu(b.scale(wire, -1)));
}

export function buildShellGeometryCircuit(options?: ShellCircuitOptions): Circuit {
  const b = new CircuitBuilder();
  const viewportW = b.input("viewportW", 280, 3840);
  const viewportH = b.input("viewportH", 560, 2160);
  const headerCenterW = b.input("headerCenterW", 0, 120);
  const headerEndW = b.input("headerEndW", 36, 120);
  const dynamicReveal = b.input("dynamicReveal", 0, 1);

  const pad = b.const(SHELL_PAD);
  const twoPad = b.const(SHELL_PAD * 2);
  const headerGap = b.const(HEADER_GAP);
  const twoHeaderGap = b.const(HEADER_GAP * 2);
  // min-h-9 is 36px; mobile role widths (<=599) grow to the 44px touch target.
  const headerH = b.select(
    b.ge(b.const(HEADER_TOUCH_BREAKPOINT - 1), viewportW),
    b.const(HEADER_TOUCH_H),
    b.const(HEADER_H),
  );

  const shellX = b.const(0);
  const shellY = b.const(0);
  const shellW = viewportW;
  const shellH = viewportH;

  let headerX = pad;
  if (options?.injectStaticShift) {
    headerX = b.add(pad, b.scale(dynamicReveal, 4));
  }
  const headerY = pad;
  const headerW = b.sub(viewportW, twoPad);
  const headerHeight = headerH;

  const compact = b.gt(b.const(HEADER_BREAKPOINT), viewportW);
  const inner = b.sub(headerW, twoHeaderGap);
  const defaultSlot = b.scale(b.sub(inner, headerCenterW), 0.5);
  const compactStart = b.sub(b.sub(inner, headerCenterW), headerEndW);
  const headerStartW = b.select(compact, compactStart, defaultSlot);
  const headerEndSlotW = b.select(compact, headerEndW, defaultSlot);
  const headerCenterSlotW = headerCenterW;

  const headerStartX = headerX;
  const headerCenterX = b.add(b.add(headerStartX, headerStartW), headerGap);
  const headerEndX = b.add(b.add(headerCenterX, headerCenterSlotW), headerGap);

  const stageX = pad;
  const stageY = b.add(b.add(pad, headerHeight), b.const(SHELL_GAP_Y));
  const stageW = b.sub(viewportW, twoPad);
  const stageH = b.sub(b.sub(viewportH, twoPad), b.add(headerHeight, b.const(SHELL_GAP_Y)));

  const revealOpacity = dynamicReveal;
  const revealOffset = b.scale(dynamicReveal, REVEAL_OFFSET_PX);

  const paddedRight = b.sub(viewportW, pad);
  const paddedBottom = b.sub(viewportH, pad);
  const containLeft = b.sub(pad, headerX);
  const containRight = b.sub(b.add(headerX, headerW), paddedRight);
  const containTop = b.sub(pad, headerY);
  const containBottom = b.sub(b.add(headerY, headerHeight), paddedBottom);
  let headerContainment = b.add(
    b.add(b.relu(containLeft), b.relu(containRight)),
    b.add(b.relu(containTop), b.relu(containBottom)),
  );
  if (options?.injectViolation) {
    headerContainment = b.add(headerContainment, b.const(8));
  }

  const startShort = b.sub(b.const(HEADER_START_MIN), headerStartW);
  const endShort = b.sub(headerEndW, headerEndSlotW);
  const centerShort = b.sub(headerCenterW, headerCenterSlotW);
  // Sum of positive parts stays interval-tight: a safe slot has relu input hi <= 0.
  const headerOverflow = b.add(b.add(b.relu(startShort), b.relu(endShort)), b.relu(centerShort));

  const stageMinWidth = b.sub(b.const(STAGE_MIN_W), stageW);
  const stageMinHeight = b.sub(b.const(STAGE_MIN_H), stageH);
  const touchTargetMin = b.sub(b.const(HEADER_H), headerH);

  const staticShift = b.add(
    b.add(absWire(b, b.sub(headerX, pad)), absWire(b, b.sub(headerY, pad))),
    b.add(absWire(b, b.sub(headerW, b.sub(viewportW, twoPad))), absWire(b, b.sub(stageW, b.sub(viewportW, twoPad)))),
  );

  b.output("shell.x", shellX);
  b.output("shell.y", shellY);
  b.output("shell.w", shellW);
  b.output("shell.h", shellH);
  b.output("header.x", headerX);
  b.output("header.y", headerY);
  b.output("header.w", headerW);
  b.output("header.h", headerHeight);
  b.output("headerStart.x", headerStartX);
  b.output("headerStart.w", headerStartW);
  b.output("headerCenter.x", headerCenterX);
  b.output("headerCenter.w", headerCenterSlotW);
  b.output("headerEnd.x", headerEndX);
  b.output("headerEnd.w", headerEndSlotW);
  b.output("stage.x", stageX);
  b.output("stage.y", stageY);
  b.output("stage.w", stageW);
  b.output("stage.h", stageH);
  b.output("reveal.opacity", revealOpacity);
  b.output("reveal.offset", revealOffset);
  b.output("viol.headerContainment", headerContainment);
  b.output("viol.headerOverflow", headerOverflow);
  b.output("viol.stageMinWidth", stageMinWidth);
  b.output("viol.stageMinHeight", stageMinHeight);
  b.output("viol.touchTargetMin", touchTargetMin);
  b.output("viol.staticShift", staticShift);

  return b.build();
}

function mergeViolationResults(parts: ProveViolationResult[]): ProveViolationResult {
  const boxes = parts.flatMap((part) => part.boxes);
  const counts = { safe: 0, violated: 0, unknown: 0, unknownViolated: 0 };
  let counterexample: Float64Array | undefined;
  for (const part of parts) {
    counts.safe += part.counts.safe;
    counts.violated += part.counts.violated;
    counts.unknown += part.counts.unknown;
    counts.unknownViolated += part.counts.unknownViolated;
    if (!counterexample && part.counterexample) counterexample = part.counterexample;
  }
  let status: ProveViolationResult["status"] = "safe";
  if (counts.violated > 0 || counts.unknownViolated > 0) status = "violated";
  else if (counts.unknown > 0) status = "unknown";
  return { status, boxes, counts, counterexample };
}

function roleProofBoxes(role: RoleContract): Array<{ lo: Float64Array; hi: Float64Array; minFraction: Float64Array }> {
  const base = roleBox(role);
  const cuts = [HEADER_BREAKPOINT, HEADER_TOUCH_BREAKPOINT].filter(
    (cut) => role.viewportW.lo < cut && role.viewportW.hi >= cut,
  );
  if (cuts.length === 0) return [base];
  const edges = [role.viewportW.lo, ...cuts, role.viewportW.hi];
  const boxes: Array<{ lo: Float64Array; hi: Float64Array; minFraction: Float64Array }> = [];
  for (let i = 0; i < edges.length - 1; i += 1) {
    const lo = Float64Array.from(base.lo);
    const hi = Float64Array.from(base.hi);
    const start = edges[i];
    const end = edges[i + 1];
    if (start === undefined || end === undefined) continue;
    lo[0] = start;
    hi[0] = i === edges.length - 2 ? end : end - 1e-9;
    boxes.push({ lo, hi, minFraction: base.minFraction });
  }
  return boxes;
}

export function roleBox(role: RoleContract): { lo: Float64Array; hi: Float64Array; minFraction: Float64Array } {
  const lo = Float64Array.from([
    role.viewportW.lo,
    role.viewportH.lo,
    role.headerCenterW.lo,
    role.headerEndW.lo,
    role.dynamicReveal.lo,
  ]);
  const hi = Float64Array.from([
    role.viewportW.hi,
    role.viewportH.hi,
    role.headerCenterW.hi,
    role.headerEndW.hi,
    role.dynamicReveal.hi,
  ]);
  const minFraction = new Float64Array(5);
  for (let i = 0; i < 5; i += 1) {
    minFraction[i] = num(hi, i) > num(lo, i) ? DEFAULT_PROVE_MIN_FRACTION : 0;
  }
  return { lo, hi, minFraction };
}

export type RoleProofReport = {
  role: RoleName;
  status: "safe" | "violated" | "unknown";
  violations: Record<string, ProveViolationResult>;
};

export function proveShellRoleContracts(options?: ShellCircuitOptions & ProveOptions): {
  status: "safe" | "violated" | "unknown";
  roles: RoleProofReport[];
} {
  const circuit = buildShellGeometryCircuit(options);
  const roles: RoleProofReport[] = [];
  let status: "safe" | "violated" | "unknown" = "safe";
  for (const role of Object.values(ROLE_CONTRACTS)) {
    const boxes = roleProofBoxes(role);
    const violations: Record<string, ProveViolationResult> = {};
    let roleStatus: RoleProofReport["status"] = "safe";
    for (const name of SHELL_VIOLATION_OUTPUTS) {
      const parts = boxes.map((box) =>
        proveViolation(circuit, name, box.lo, box.hi, box.minFraction, {
          maxBoxes: options?.maxBoxes,
        }),
      );
      const merged = mergeViolationResults(parts);
      violations[name] = merged;
      if (merged.status === "violated") roleStatus = "violated";
      else if (merged.status === "unknown" && roleStatus === "safe") roleStatus = "unknown";
    }
    roles.push({ role: role.name, status: roleStatus, violations });
    if (roleStatus === "violated") status = "violated";
    else if (roleStatus === "unknown" && status === "safe") status = "unknown";
  }
  return { status, roles };
}

function sampleRolePoints(role: RoleContract): Float64Array[] {
  const wMid = (role.viewportW.lo + role.viewportW.hi) / 2;
  const hMid = (role.viewportH.lo + role.viewportH.hi) / 2;
  const endMid = (role.headerEndW.lo + role.headerEndW.hi) / 2;
  const centerMid = (role.headerCenterW.lo + role.headerCenterW.hi) / 2;
  const widths = [role.viewportW.lo, wMid, role.viewportW.hi];
  if (role.viewportW.lo < HEADER_BREAKPOINT && role.viewportW.hi >= HEADER_BREAKPOINT) {
    widths.push(359, 360);
  }
  if (role.viewportW.lo < HEADER_TOUCH_BREAKPOINT && role.viewportW.hi >= HEADER_TOUCH_BREAKPOINT) {
    widths.push(599, 600);
  }
  const points: Float64Array[] = [];
  for (const w of widths) {
    for (const reveal of [0, 0.5, 1]) {
      points.push(Float64Array.from([w, hMid, centerMid, endMid, reveal]));
    }
  }
  return points;
}

export function verifyZeroStaticShift(options?: ShellCircuitOptions): {
  ok: boolean;
  maxAbs: number;
  samples: number;
} {
  const circuit = buildShellGeometryCircuit(options);
  const revealIndex = 4;
  let maxAbs = 0;
  let samples = 0;
  for (const role of Object.values(ROLE_CONTRACTS)) {
    for (const point of sampleRolePoints(role)) {
      for (const tau of [0, 0.25]) {
        const deriv = directionalSensitivity(circuit, point, revealIndex, tau);
        for (const name of STATIC_SHELL_OUTPUTS) {
          const idx = outputIndex(circuit, name);
          const mag = Math.abs(num(deriv, idx));
          if (mag > maxAbs) maxAbs = mag;
          samples += 1;
        }
      }
    }
  }
  return { ok: maxAbs === 0, maxAbs, samples };
}

export function evalNamed(circuit: Circuit, x: ArrayLike<number>, tau = 0): Record<string, number> {
  const values = evalExact(circuit, x, tau);
  const named: Record<string, number> = {};
  for (const [name, index] of circuit.outputs) named[name] = num(values, index);
  return named;
}

export function taylorNodeBounds(model: TaylorModel): Interval {
  return taylorBounds(model);
}
