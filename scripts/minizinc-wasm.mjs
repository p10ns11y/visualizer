#!/usr/bin/env node
// Runs the MiniZinc 2.11.1 WebAssembly CLI in Node.
// wasm and data come from the minizinc npm package. Every solve passes --solver gecode.
import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SOLVER = "gecode";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const workerPath = join(repoRoot, "scripts/minizinc-wasm-worker.mjs");

let chain = Promise.resolve();

function enqueue(task) {
  const run = chain.then(task, task);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function runWorker(request, timeoutMs) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [workerPath], {
      cwd: repoRoot,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (timedOut || signal === "SIGKILL") {
        reject(new Error("MiniZinc WASM solve timed out"));
        return;
      }
      if (code !== 0) {
        reject(new Error(stderr || stdout || `MiniZinc WASM worker exited ${code}`));
        return;
      }
      try {
        resolvePromise(JSON.parse(stdout));
      } catch (err) {
        reject(err);
      }
    });
    child.stdin.end(`${JSON.stringify(request)}\n`);
  });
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

function timedOutOutput(stdout, stderr) {
  const text = `${stdout}\n${stderr}`.toLowerCase();
  return text.includes("time limit") || text.includes("timelimit") || text.includes("=====UNKNOWN=====");
}

async function solversAndVersion(timeoutMs) {
  const version = await runWorker({ args: ["--version"] }, timeoutMs);
  if (version.code !== 0) throw new Error(version.stderr || "MiniZinc --version failed");
  const listed = await runWorker({ args: ["--solvers-json"] }, timeoutMs);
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
    const remaining = () => Math.max(1, timeoutMs - (Date.now() - started));
    const meta = await solversAndVersion(remaining());
    if (!meta.gecodeId) {
      throw new Error(`Gecode missing from WASM solvers: ${meta.solvers.map((s) => s.name).join(", ")}`);
    }
    const args = [
      "--solver",
      SOLVER,
      "--time-limit",
      String(remaining()),
      "--output-mode",
      "json",
      "--output-objective",
      "-s",
      "/model.mzn",
    ];
    if (data) args.push("/model.dzn");
    const solved = await runWorker({ model, data, args }, remaining());
    const solveMs = Date.now() - started;
    if (solved.code !== 0) throw new Error(solved.stderr || solved.stdout || "MiniZinc WASM solve failed");
    if (timedOutOutput(solved.stdout, solved.stderr) && statusOf(solved.stdout) === "UNKNOWN") {
      throw new Error("MiniZinc WASM solve timed out");
    }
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
