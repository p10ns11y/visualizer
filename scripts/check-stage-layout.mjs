#!/usr/bin/env node
// Fails when the committed stage layout drifted, the MiniZinc model leaves the
// Pumpkin subset, or the generator solver is not gecode.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { scanMiniZincSubset } from "./scan-stage-layout-mzn.mjs";
import { SOLVER, listWasmSolvers } from "./minizinc-wasm.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function fail(message) {
  console.error(message);
  process.exit(1);
}

const model = readFileSync(join(repoRoot, "scripts/stage-layout.mzn"), "utf8");
const subset = scanMiniZincSubset(model);
if (subset.length) fail(subset.join("\n"));

const table = JSON.parse(readFileSync(join(repoRoot, "stage-layout.json"), "utf8"));
if (table.solver !== SOLVER) fail(`committed solver is ${table.solver}, expected ${SOLVER}`);

const host = readFileSync(join(repoRoot, "scripts/minizinc-wasm.mjs"), "utf8");
if (!host.includes('SOLVER = "gecode"')) {
  fail("WASM host does not pin solver gecode");
}
if (!/"--solver"\s*,\s*(SOLVER|"gecode")/.test(host)) {
  fail("every MiniZinc solve must pass --solver gecode explicitly");
}
if (!host.includes('"--time-limit"')) {
  fail("every MiniZinc solve must pass --time-limit");
}

const gen = readFileSync(join(repoRoot, "scripts/gen-stage-layout.mjs"), "utf8");
if (!gen.includes("solveWithGecode") || !gen.includes("SOLVER")) {
  fail("generator does not call the Gecode WASM host");
}

const listed = await listWasmSolvers();
if (listed.solver !== SOLVER) fail(`WASM host reported solver ${listed.solver}`);
const gecode = listed.solvers.find((s) => s.name === "Gecode");
if (!gecode) fail(`Gecode missing from WASM solvers: ${listed.solvers.map((s) => s.name).join(", ")}`);
if (listed.gecodeVersion !== table.solverVersion) {
  fail(`bundled Gecode ${listed.gecodeVersion} != committed ${table.solverVersion}`);
}

const generated = spawnSync(process.execPath, [join(repoRoot, "scripts/gen-stage-layout.mjs")], {
  cwd: repoRoot,
  encoding: "utf8",
});
if (generated.status !== 0) {
  fail(generated.stderr || generated.stdout || "generator failed");
}
const diff = spawnSync(
  "git",
  ["diff", "--exit-code", "--", "stage-layout.json", "stage-layout.d.ts", "packages/sdk/src/stage-layout-table.json"],
  {
    cwd: repoRoot,
    encoding: "utf8",
  },
);
if (diff.status !== 0) {
  fail(diff.stdout || "stage-layout.json drifted from the generator");
}
console.log(`stage-layout check ok (solver ${SOLVER} ${gecode.version})`);
