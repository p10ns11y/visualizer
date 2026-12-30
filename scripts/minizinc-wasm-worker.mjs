#!/usr/bin/env node
// Child process that runs one MiniZinc WASM command. The parent kills this
// process when the wall-clock timeout fires.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(repoRoot, "node_modules/minizinc/dist");
const cliGlue = join(repoRoot, "scripts/vendor/minizinc.cjs");
const require = createRequire(import.meta.url);

function readStdin() {
  return readFileSync(0, "utf8");
}

async function runtime() {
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

const request = JSON.parse(readStdin() || "{}");
const { Module, stdout, stderr } = await runtime();
if (request.model) Module.FS.writeFile("/model.mzn", request.model);
if (request.data) Module.FS.writeFile("/model.dzn", request.data);
const result = callMain(Module, stdout, stderr, request.args ?? []);
process.stdout.write(`${JSON.stringify(result)}\n`);
if (result.code !== 0) process.exit(result.code);
