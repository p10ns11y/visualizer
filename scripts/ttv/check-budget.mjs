import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const baselinePath = join(root, "scripts/ttv/baseline.json");
const firstRun = join(root, "scripts/ttv/first-run.mjs");

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  return sorted[mid];
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"], ...options });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("no port"));
        return;
      }
      const port = address.port;
      server.close((error) => {
        if (error) reject(error);
        else resolve(port);
      });
    });
    server.on("error", reject);
  });
}

async function waitForUrl(url, timeoutMs) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // preview not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`preview did not start: ${url}`);
}

async function measure(base) {
  const result = await run(process.execPath, [firstRun, base]);
  if (result.code !== 0) {
    throw new Error(result.stderr.trim() || result.stdout.trim() || `first-run exited ${result.code}`);
  }
  const line = result.stdout.trim().split("\n").at(-1);
  return JSON.parse(line);
}

async function serve() {
  const given = process.argv[2];
  if (given) return { url: given, stop: async () => undefined };
  const built = await run("pnpm", ["build"]);
  if (built.code !== 0) {
    throw new Error(built.stderr || built.stdout || "build failed");
  }
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const child = spawn(
    "pnpm",
    ["--filter", "@visualizer/web", "exec", "vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    { cwd: root, stdio: ["ignore", "pipe", "pipe"] },
  );
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  try {
    await waitForUrl(url, 60_000);
  } catch (error) {
    child.kill("SIGTERM");
    throw new Error(`${error.message}\n${stderr}`);
  }
  return {
    url,
    stop: async () => {
      child.kill("SIGTERM");
    },
  };
}

const baseline = JSON.parse(await readFile(baselinePath, "utf8"));
const server = await serve();
const runs = [];
try {
  await measure(server.url);
  for (let index = 0; index < 3; index += 1) {
    runs.push(await measure(server.url));
  }
} finally {
  await server.stop();
}

const clicks = Math.max(...runs.map((run) => run.clicks));
const steps = Math.max(...runs.map((run) => run.steps ?? 0));
const medianMs = median(runs.map((run) => run.ms));
const budgetMs = baseline.ms + baseline.slackMs;
const failures = [];
if (clicks > baseline.clicks) failures.push(`clicks ${clicks} exceed the budget of ${baseline.clicks}`);
if (steps > baseline.steps) failures.push(`steps ${steps} exceed the budget of ${baseline.steps}`);
if (medianMs > budgetMs) failures.push(`median ${medianMs} ms exceeds ${baseline.ms} ms plus ${baseline.slackMs} ms slack`);

const report = { baseline, runs, clicks, steps, medianMs, budgetMs, failures };
console.log(JSON.stringify(report, null, 2));
if (failures.length > 0) process.exit(1);
