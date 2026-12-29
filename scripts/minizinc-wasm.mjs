#!/usr/bin/env node
// Runs the MiniZinc 2.11.1 WebAssembly CLI in Node.
// wasm and data come from the minizinc npm package. Every solve passes --solver gecode.
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SOLVER = "gecode";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(repoRoot, "node_modules/minizinc/dist");
const cliGlue = join(repoRoot, "scripts/vendor/minizinc.cjs");
const require = createRequire(import.meta.url);

let runtimePromise;
let chain = Promise.resolve();

function enqueue(task) {
  const run = chain.then(task, task);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function runtime() {
  if (!runtimePromise) {
    runtimePromise = (async () => {
      if (!existsSync(join(dist, "minizinc.wasm")) || !existsSync(join(dist, "minizinc.data"))) {
        throw new Error("minizinc npm WebAssembly files are missing; run pnpm install");
      }
      if (!existsSync(cliGlue)) {
        throw new Error("MiniZinc WASM CLI glue is missing");
      }
      const factory = require(cliGlue);
      const stdout = [];
      const stderr = [];
      const Module = await factory({
        thisProgram: "minizinc",
        noInitialRun: true,
        print: (text) => stdout.push(String(text)),
        printErr: (text) => stderr.push(String(text)),
        locateFile: (path) => join(dist, path),
      });
      return { Module, stdout, stderr };
    })();
  }
  return runtimePromise;
}

function callMain(Module, stdout, stderr, args) {
  stdout.length = 0;
  stderr.length = 0;
  let code = 0;
  try {
    code = Module.callMain(args);
  } catch (err) {
    if (err && typeof err === "object" && "status" in err && typeof err.status === "number") {
      code = err.status;
    } else {
      throw err;
    }
  }
  return { code, stdout: stdout.join("\n"), stderr: stderr.join("\n") };
}

function parseJsonObjects(text) {
  const objects = [];
  let start = -1;
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "{") {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        objects.push(JSON.parse(text.slice(start, i + 1)));
        start = -1;
      }
    }
  }
  return objects;
}

function statusOf(stdout) {
  if (stdout.includes("=====UNSATISFIABLE=====")) return "UNSATISFIABLE";
  if (stdout.includes("=====UNBOUNDED=====")) return "UNBOUNDED";
  if (stdout.includes("=====UNKNOWN=====")) return "UNKNOWN";
  if (stdout.includes("==========")) return "OPTIMAL_SOLUTION";
  if (stdout.includes("----------")) return "SATISFIED";
  return "UNKNOWN";
}

async function solversAndVersion() {
  const { Module, stdout, stderr } = await runtime();
  const version = callMain(Module, stdout, stderr, ["--version"]);
  if (version.code !== 0) throw new Error(version.stderr || "MiniZinc --version failed");
  const listed = callMain(Module, stdout, stderr, ["--solvers-json"]);
  if (listed.code !== 0) throw new Error(listed.stderr || "MiniZinc --solvers-json failed");
  const solvers = JSON.parse(listed.stdout);
  const gecode = solvers.find((s) => s.name === "Gecode" || String(s.id).includes("gecode"));
  return {
    version: version.stdout,
    solvers: solvers.map((s) => ({ id: s.id, name: s.name, version: s.version })),
    gecodeId: gecode?.id ?? null,
    gecodeVersion: gecode?.version ?? null,
  };
}

export async function solveWithGecode({ model, data, timeoutMs = 30000 }) {
  return enqueue(async () => {
    const started = Date.now();
    const meta = await solversAndVersion();
    if (!meta.gecodeId) {
      throw new Error(`Gecode missing from WASM solvers: ${meta.solvers.map((s) => s.name).join(", ")}`);
    }
    const { Module, stdout, stderr } = await runtime();
    Module.FS.writeFile("/model.mzn", model);
    const args = ["--solver", SOLVER, "--output-mode", "json", "--output-objective", "-s", "/model.mzn"];
    if (data) {
      Module.FS.writeFile("/model.dzn", data);
      args.push("/model.dzn");
    }
    const solved = callMain(Module, stdout, stderr, args);
    const solveMs = Date.now() - started;
    if (solveMs > timeoutMs) throw new Error("MiniZinc WASM solve timed out");
    if (solved.code !== 0) throw new Error(solved.stderr || solved.stdout || "MiniZinc WASM solve failed");
    const objects = parseJsonObjects(solved.stdout);
    const solution = objects.length ? objects[objects.length - 1] : null;
    return {
      solver: SOLVER,
      gecodeId: meta.gecodeId,
      gecodeVersion: meta.gecodeVersion,
      version: meta.version,
      solvers: meta.solvers,
      status: statusOf(solved.stdout),
      solution,
      statistics: null,
      solveMs,
    };
  });
}

export async function listWasmSolvers() {
  return solveWithGecode({
    model: "var 1..1: x; solve satisfy;",
    data: "",
    timeoutMs: 20000,
  });
}
