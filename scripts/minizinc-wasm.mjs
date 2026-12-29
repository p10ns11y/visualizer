#!/usr/bin/env node
// Runs the minizinc npm WebAssembly build from Node by hosting it in Chromium.
// Every solve passes --solver gecode through MiniZinc.Model.solve options.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SOLVER = "gecode";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(repoRoot, "node_modules/minizinc/dist");

const TYPES = {
  ".mjs": "text/javascript",
  ".js": "text/javascript",
  ".wasm": "application/wasm",
  ".data": "application/octet-stream",
  ".html": "text/html; charset=utf-8",
};

function chromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (candidate.includes("/") ? existsSync(candidate) : true) return candidate;
  }
  return "google-chrome";
}

function pageHtml(model, data) {
  return `<!doctype html><html><body><pre id="out">loading</pre>
<script type="module">
import * as MiniZinc from "./minizinc.mjs";
const out = document.getElementById("out");
const modelSource = ${JSON.stringify(model)};
const dataSource = ${JSON.stringify(data)};
try {
  await MiniZinc.init({
    workerURL: new URL("./minizinc-worker.js", import.meta.url).href,
    wasmURL: new URL("./minizinc.wasm", import.meta.url).href,
    dataURL: new URL("./minizinc.data", import.meta.url).href,
    numWorkers: 1,
  });
  const version = await MiniZinc.version();
  const solvers = await MiniZinc.solvers();
  const gecode = solvers.find((s) => s.name === "Gecode" || String(s.id).includes("gecode"));
  const model = new MiniZinc.Model();
  model.addString(modelSource);
  if (dataSource) model.addDznString(dataSource);
  const started = Date.now();
  const result = await model.solve({
    options: { solver: ${JSON.stringify(SOLVER)}, statistics: true, "output-objective": true },
  });
  out.textContent = JSON.stringify({
    solver: ${JSON.stringify(SOLVER)},
    gecodeId: gecode?.id ?? null,
    gecodeVersion: gecode?.version ?? null,
    version,
    solvers: solvers.map((s) => ({ id: s.id, name: s.name, version: s.version })),
    status: result.status,
    solution: result.solution?.output?.json ?? null,
    statistics: result.statistics ?? null,
    solveMs: Date.now() - started,
  });
  MiniZinc.shutdown();
} catch (err) {
  out.textContent = "ERROR " + (err && err.stack ? err.stack : String(err));
}
</script></body></html>`;
}

async function waitForDebugger(port) {
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json`);
      if (res.ok) return await res.json();
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Chromium DevTools did not start");
}

function cdp(ws) {
  let nextId = 1;
  return (method, params) => {
    const id = nextId++;
    ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      const onMsg = (ev) => {
        const msg = JSON.parse(typeof ev.data === "string" ? ev.data : ev.data.toString());
        if (msg.id === id) {
          ws.removeEventListener("message", onMsg);
          if (msg.error) reject(new Error(msg.error.message));
          else resolve(msg);
        }
      };
      ws.addEventListener("message", onMsg);
    });
  };
}

export async function solveWithGecode({ model, data, timeoutMs = 30000 }) {
  if (!existsSync(join(dist, "minizinc.wasm"))) {
    throw new Error("minizinc npm WebAssembly files are missing; run pnpm install");
  }
  const html = pageHtml(model, data);
  const server = createServer((req, res) => {
    const name = (req.url ?? "/").split("?")[0];
    if (name === "/" || name === "/index.html") {
      res.writeHead(200, { "content-type": TYPES[".html"] });
      res.end(html);
      return;
    }
    if (name === "/favicon.ico") {
      res.writeHead(204);
      res.end();
      return;
    }
    try {
      const file = name.replace(/^\//, "");
      const body = readFileSync(join(dist, file));
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end("missing");
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  const debugPort = 9400 + Math.floor(Math.random() * 400);
  const userDir = mkdtempSync(join(tmpdir(), "minizinc-wasm-"));
  const chrome = spawn(
    chromeBinary(),
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      `--user-data-dir=${userDir}`,
      `--remote-debugging-port=${debugPort}`,
      `http://127.0.0.1:${port}/`,
    ],
    { stdio: ["ignore", "ignore", "ignore"] },
  );
  try {
    const tabs = await waitForDebugger(debugPort);
    const page = tabs.find((t) => t.type === "page");
    if (!page) throw new Error("Chromium opened no page");
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve);
      ws.addEventListener("error", reject);
    });
    const send = cdp(ws);
    await send("Runtime.enable");
    const deadline = Date.now() + timeoutMs;
    let last = "loading";
    while (Date.now() < deadline) {
      const msg = await send("Runtime.evaluate", {
        expression: 'document.getElementById("out") && document.getElementById("out").textContent',
        returnByValue: true,
      });
      last = msg.result?.result?.value ?? last;
      if (last && last !== "loading") break;
      await new Promise((r) => setTimeout(r, 150));
    }
    ws.close();
    if (!last || last === "loading") throw new Error("MiniZinc WASM solve timed out");
    if (last.startsWith("ERROR ")) throw new Error(last);
    const parsed = JSON.parse(last);
    if (parsed.solver !== SOLVER) {
      throw new Error(`solver ${parsed.solver} is not ${SOLVER}`);
    }
    return parsed;
  } finally {
    chrome.kill("SIGTERM");
    server.close();
  }
}

export async function listWasmSolvers() {
  return solveWithGecode({
    model: "var 1..1: x; solve satisfy;",
    data: "",
    timeoutMs: 20000,
  });
}
