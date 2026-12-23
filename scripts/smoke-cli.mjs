import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const BIN = join(ROOT, "packages/cli/dist/bin.js");
const START_MS = 15_000;
const STOP_MS = 8_000;

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close((error) => (error ? reject(error) : resolvePort(port)));
    });
    server.on("error", reject);
  });
}

function cleanEnv(home) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith("VISUALIZER_")) continue;
    if (value !== undefined) env[key] = value;
  }
  env.HOME = home;
  env.USERPROFILE = home;
  return env;
}

async function waitForOk(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let last = "no response";
  while (Date.now() < deadline) {
    try {
      const reply = await fetch(url);
      if (reply.ok) return reply;
      last = `${reply.status} ${reply.statusText}`;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 150));
  }
  throw new Error(`${url} did not return 200: ${last}`);
}

async function main() {
  if (!existsSync(BIN)) fail(`built CLI is missing: ${BIN}`);
  const home = mkdtempSync(join(tmpdir(), "visualizer-cli-home-"));
  const port = await freePort();
  const env = cleanEnv(home);
  if (Object.keys(env).some((key) => key.startsWith("VISUALIZER_"))) {
    fail("smoke test leaked a VISUALIZER_* variable");
  }
  const child = spawn(process.execPath, [BIN, "start", "--port", String(port)], {
    cwd: ROOT,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const exited = new Promise((resolveExit) => {
    child.on("exit", (code, signal) => resolveExit({ code, signal }));
  });
  try {
    const origin = `http://127.0.0.1:${port}`;
    const page = await Promise.race([
      waitForOk(`${origin}/`, START_MS),
      exited.then((result) => {
        throw new Error(`visualizer start exited before serving: ${JSON.stringify(result)}\n${stdout}\n${stderr}`);
      }),
    ]);
    if (page.status !== 200) fail(`GET / returned ${page.status}`);
    const health = await waitForOk(`${origin}/runner/workspace`, START_MS);
    if (health.status !== 200) fail(`GET /runner/workspace returned ${health.status}`);
    if (!stdout.includes(`http://127.0.0.1:${port}`)) {
      fail(`start banner did not bind 127.0.0.1:\n${stdout}`);
    }
    child.kill("SIGTERM");
    const stopped = await Promise.race([
      exited,
      new Promise((_, reject) => setTimeout(() => reject(new Error("visualizer start hung on shutdown")), STOP_MS)),
    ]);
    const cleanStop = stopped.code === 0 || stopped.code === 143 || stopped.signal === "SIGTERM";
    if (!cleanStop) {
      fail(`visualizer start exited ${stopped.code ?? stopped.signal}\n${stdout}\n${stderr}`);
    }
    process.stdout.write(`cli smoke ok ${origin}\n`);
  } catch (error) {
    child.kill("SIGKILL");
    fail(`${error instanceof Error ? error.message : String(error)}\n${stdout}\n${stderr}`);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

await main();
