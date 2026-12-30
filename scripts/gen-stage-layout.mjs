#!/usr/bin/env node
// Generate stage-layout.json from the UI catalog, board stages, and viewports.
// Solves with the minizinc npm WebAssembly build and --solver gecode.
import { readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { scanMiniZincSubset } from "./scan-stage-layout-mzn.mjs";
import { SOLVER, solveWithGecode } from "./minizinc-wasm.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = process.env.STAGE_LAYOUT_MANIFEST ?? join(repoRoot, "scripts/stage-layout-manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const model = readFileSync(join(repoRoot, "scripts/stage-layout.mzn"), "utf8");
const KNOWN_STAGES = new Set(["composing", "reviewing", "handedOff"]);

const SLOT_NAMES = ["header", "left", "canvas", "right", "bottom"];

function surfaceProfile(width) {
  if (width < 768) return "mobile";
  if (width < 1024) return "tablet";
  return "desktop";
}

function frameHeightsFor(viewport) {
  // Real measured AppShell + BoardDock chrome on active boards with the reserved 1-line status strip:
  // Desktop (>= 768): 36 px bottom shell bar, 110 px zero-CLS dock sitting directly above it (y = 630 at 1280x800).
  // Mobile (< 768): 44 px touch shell bar, 110 px zero-CLS dock sitting directly above it.
  if (viewport.width < 768) {
    return { headerH: 44, bottomH: 110 };
  }
  return { headerH: 36, bottomH: 110 };
}

function slotsFor(viewport) {
  const pad = 12;
  const gap = 12;
  const { headerH, bottomH } = frameHeightsFor(viewport);
  const innerW = viewport.width - pad * 2;
  const innerH = viewport.height - pad * 2;
  // On active boards (composing / reviewing / handedOff), AppShell places the shell header bar
  // along the bottom edge and BoardDock directly above it, leaving the top region for the canvas
  // and side drawer.
  const header = { x: pad, y: pad + innerH - headerH, w: innerW, h: headerH };
  const bottom = { x: pad, y: header.y - gap - bottomH, w: innerW, h: bottomH };
  const midY = pad;
  const midH = bottom.y - gap - midY;
  if (viewport.width < 768) {
    const stackH = Math.min(260, Math.max(220, Math.floor(midH * 0.42)));
    const canvasH = midH - stackH - gap;
    const canvas = { x: pad, y: midY, w: innerW, h: canvasH };
    const stack = { x: pad, y: midY + canvasH + gap, w: innerW, h: stackH };
    return [header, stack, canvas, stack, bottom];
  }
  const drawerW = innerW - 240 - gap * 2 >= 640 ? 320 : Math.min(320, Math.floor((innerW - 240 - gap * 2) / 2));
  const canvasW = innerW - drawerW * 2 - gap * 2;
  return [
    header,
    { x: pad, y: midY, w: drawerW, h: midH },
    { x: pad + drawerW + gap, y: midY, w: canvasW, h: midH },
    { x: pad + drawerW + gap + canvasW + gap, y: midY, w: drawerW, h: midH },
    bottom,
  ];
}

function dznBool(value) {
  return value ? "true" : "false";
}

function dznArray(values) {
  return `[${values.join(", ")}]`;
}

function dznMatrix(rows) {
  return `[| ${rows.map((row) => row.join(", ")).join(" | ")} |]`;
}

function buildDzn(viewport) {
  const components = manifest.components;
  const stages = manifest.stages;
  const slots = slotsFor(viewport);
  const profile = surfaceProfile(viewport.width);
  const required = stages.map((stage) => components.map((component) => dznBool(stage.required.includes(component.id))));
  const innerW = viewport.width - 24;
  const minW = components.map((component) => {
    if (component.sizeClass === "bar" || component.sizeClass === "dock") return innerW;
    if (component.sizeClass === "canvas") return Math.min(240, innerW);
    if (viewport.width < 768) return Math.min(component.width, innerW);
    return component.width;
  });
  const { headerH, bottomH } = frameHeightsFor(viewport);
  const minH = components.map((component) => {
    if (component.sizeClass === "canvas") return 120;
    if (component.sizeClass === "bar") return headerH;
    if (component.sizeClass === "dock") return bottomH;
    return Math.max(component.height, 120);
  });
  return [
    `n = ${components.length};`,
    `n_stages = ${stages.length};`,
    `n_slots = ${slots.length};`,
    `vp_w = ${viewport.width};`,
    `vp_h = ${viewport.height};`,
    `dyn_cap = ${manifest.dynamicCap[profile]};`,
    `shift_penalty = 8;`,
    `priority = ${dznArray(components.map((c) => c.priority))};`,
    `is_static = ${dznArray(components.map((c) => dznBool(c.kind === "static")))};`,
    `is_dynamic = ${dznArray(components.map((c) => dznBool(c.kind === "dynamic")))};`,
    `min_w = ${dznArray(minW)};`,
    `min_h = ${dznArray(minH)};`,
    `home_slot = ${dznArray(
      components.map((component) => {
        if (component.sizeClass === "bar") return 1;
        if (component.sizeClass === "canvas") return 3;
        if (component.sizeClass === "dock") return 5;
        return 2;
      }),
    )};`,
    `required = ${dznMatrix(required)};`,
    `slot_x = ${dznArray(slots.map((s) => s.x))};`,
    `slot_y = ${dznArray(slots.map((s) => s.y))};`,
    `slot_w = ${dznArray(slots.map((s) => s.w))};`,
    `slot_h = ${dznArray(slots.map((s) => s.h))};`,
    "",
  ].join("\n");
}

function asBool(value) {
  return value === true || value === "true" || value === 1;
}

function decodeSolution(viewport, solution, score) {
  const components = manifest.components;
  const stages = manifest.stages;
  const rows = [];
  for (let s = 0; s < stages.length; s++) {
    const mounted = [];
    for (let c = 0; c < components.length; c++) {
      const mount = asBool(solution.mount[s][c]);
      if (!mount) continue;
      const slotIndex = Number(solution.slot[s][c]) - 1;
      mounted.push({
        id: components[c].id,
        slot: SLOT_NAMES[slotIndex],
        sizeClass: components[c].sizeClass,
        kind: components[c].kind,
        x: Number(solution.x[s][c]),
        y: Number(solution.y[s][c]),
        w: Number(solution.w[s][c]),
        h: Number(solution.h[s][c]),
      });
    }
    rows.push({
      stage: stages[s].id,
      viewport: viewport.width,
      height: viewport.height,
      score,
      components: mounted,
    });
  }
  return rows;
}

export function validateManifest(input, file = "scripts/stage-layout-manifest.json") {
  const findings = [];
  const componentIds = new Set();
  for (const component of input.components ?? []) {
    if (componentIds.has(component.id)) {
      findings.push(`${file}: duplicate component id "${component.id}"`);
    }
    componentIds.add(component.id);
  }
  const stageIds = new Set();
  for (const stage of input.stages ?? []) {
    if (stageIds.has(stage.id)) {
      findings.push(`${file}: duplicate stage "${stage.id}"`);
    }
    stageIds.add(stage.id);
    if (!KNOWN_STAGES.has(stage.id)) {
      findings.push(`${file}: unknown stage "${stage.id}"`);
    }
    for (const id of stage.required ?? []) {
      if (!componentIds.has(id)) {
        findings.push(`${file}: stage ${stage.id}: unknown required component "${id}"`);
      }
    }
  }
  return findings;
}

function writeAtomic(path, text) {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, path);
}

function writeTypes() {
  const text = `export type StageId = "composing" | "reviewing" | "handedOff";

export type StageLayoutComponent = {
  id: string;
  slot: "header" | "left" | "canvas" | "right" | "bottom";
  sizeClass: string;
  kind: "static" | "dynamic";
  x: number;
  y: number;
  w: number;
  h: number;
};

export type StageLayoutRow = {
  stage: StageId;
  viewport: 1280 | 1024 | 390 | 360 | 320;
  height: number;
  score: number;
  components: StageLayoutComponent[];
};

export type StageLayoutTable = {
  solver: "gecode";
  solverId: string;
  solverVersion: string;
  minizinc: string;
  rows: StageLayoutRow[];
};

declare const table: StageLayoutTable;
export default table;
`;
  writeAtomic(join(repoRoot, "stage-layout.d.ts"), text);
}

export async function solveViewportRows(viewportWidth) {
  const viewport = manifest.viewports.find((item) => item.width === viewportWidth);
  if (!viewport) throw new Error(`unknown viewport ${viewportWidth}`);
  const timeoutMs = Number(process.env.STAGE_LAYOUT_TIMEOUT_MS ?? 45000);
  const result = await solveWithGecode({ model, data: buildDzn(viewport), timeoutMs });
  if (result.solver !== SOLVER) {
    throw new Error(`generator used solver ${result.solver}, expected ${SOLVER}`);
  }
  if (result.status !== "OPTIMAL_SOLUTION" && result.status !== "SATISFIED") {
    throw new Error(`viewport ${viewport.width} status ${result.status}`);
  }
  if (!result.solution) throw new Error(`viewport ${viewport.width} returned no solution`);
  const score = Number(result.solution.score ?? result.solution._objective ?? 0);
  return decodeSolution(viewport, result.solution, score);
}

async function main() {
  const subset = scanMiniZincSubset(model);
  if (subset.length) {
    for (const finding of subset) console.error(finding);
    process.exit(1);
  }
  const manifestLabel = process.env.STAGE_LAYOUT_MANIFEST ?? "scripts/stage-layout-manifest.json";
  const manifestFindings = validateManifest(manifest, manifestLabel);
  if (manifestFindings.length) {
    for (const finding of manifestFindings) console.error(finding);
    process.exit(1);
  }
  const timeoutMs = Number(process.env.STAGE_LAYOUT_TIMEOUT_MS ?? 45000);
  const started = Date.now();
  const rows = [];
  let solverMeta = null;
  const solveTimes = [];
  const jsonPath = join(repoRoot, "stage-layout.json");
  const sdkPath = join(repoRoot, "packages/sdk/src/stage-layout-table.json");
  const typesPath = join(repoRoot, "stage-layout.d.ts");
  const temps = [`${jsonPath}.tmp`, `${sdkPath}.tmp`, `${typesPath}.tmp`];
  let table;
  try {
    for (const viewport of manifest.viewports) {
      const t0 = Date.now();
      const result = await solveWithGecode({ model, data: buildDzn(viewport), timeoutMs });
      const elapsed = Date.now() - t0;
      solveTimes.push({ viewport: viewport.width, ms: elapsed, solveMs: result.solveMs, status: result.status });
      if (result.solver !== SOLVER) {
        throw new Error(`generator used solver ${result.solver}, expected ${SOLVER}`);
      }
      if (result.status !== "OPTIMAL_SOLUTION" && result.status !== "SATISFIED") {
        throw new Error(`viewport ${viewport.width} status ${result.status}`);
      }
      if (!result.solution) throw new Error(`viewport ${viewport.width} returned no solution`);
      const score = Number(result.solution.score ?? result.solution._objective ?? 0);
      rows.push(...decodeSolution(viewport, result.solution, score));
      solverMeta = result;
      console.error(`viewport ${viewport.width}: ${result.status} in ${elapsed}ms`);
    }
    table = {
      solver: SOLVER,
      solverId: solverMeta.gecodeId,
      solverVersion: solverMeta.gecodeVersion,
      minizinc: String(solverMeta.version).split("\n")[0],
      rows,
    };
    const encoded = `${JSON.stringify(table, null, 2)}\n`;
    writeAtomic(jsonPath, encoded);
    writeAtomic(sdkPath, encoded);
    writeTypes();
  } catch (err) {
    for (const tmp of temps) {
      try {
        unlinkSync(tmp);
      } catch {
        // Temp files are absent when the solve failed before the write.
      }
    }
    throw err;
  }
  const total = Date.now() - started;
  console.log(
    JSON.stringify(
      {
        solver: SOLVER,
        solverVersion: table.solverVersion,
        generatorMs: total,
        solveTimes,
      },
      null,
      2,
    ),
  );
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === self) {
  main().catch((err) => {
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
