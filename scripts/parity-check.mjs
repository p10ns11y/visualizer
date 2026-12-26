import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const BIN = join(ROOT, "packages/cli/dist/bin.js");
const SCREEN_FILES = [
  "design/screens/deskline.elyx",
  "design/screens/landing.elyx",
  "design/screens/monthbook.elyx",
  "design/screens/pocket.elyx",
  "design/screens/rooftop.elyx",
  "design/screens/turntable.elyx",
];
const EXAMPLE_KEYS = ["desk", "kiln", "month", "pocket", "roof", "turn"];
const START_MS = 25_000;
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
  env.VISUALIZER_DATA_DIR = join(home, ".visualizer");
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

function stopChild(child, exited) {
  child.kill("SIGTERM");
  return Promise.race([
    exited,
    new Promise((_, reject) => setTimeout(() => reject(new Error("server hung on shutdown")), STOP_MS)),
  ]);
}

async function readJson(url) {
  const reply = await waitForOk(url, START_MS);
  return reply.json();
}

async function assertExamples(origin, label) {
  const page = await waitForOk(`${origin}/`, START_MS);
  if (page.status !== 200) fail(`${label} GET / returned ${page.status}`);
  const status = await readJson(`${origin}/integrations/elyx`);
  if (status.status !== "ready") {
    fail(`${label} /integrations/elyx status is ${JSON.stringify(status)}`);
  }
  const files = Array.isArray(status.files) ? status.files : [];
  for (const file of SCREEN_FILES) {
    if (!files.includes(file)) fail(`${label} is missing Design screen ${file}`);
  }
  for (const key of EXAMPLE_KEYS) {
    const preview = await waitForOk(`${origin}/runner/examples/${key}`, START_MS);
    const html = await preview.text();
    if (!html.toLowerCase().includes("<html") && !html.toLowerCase().includes("<!doctype")) {
      fail(`${label} preview ${key} did not return HTML`);
    }
  }
  return { files: [...files].sort(), keys: EXAMPLE_KEYS };
}

async function main() {
  if (!existsSync(BIN)) fail("built CLI is missing; run pnpm build");
  if (!existsSync(join(ROOT, "apps/web/dist/index.html"))) fail("built web app is missing; run pnpm build");

  const home = mkdtempSync(join(tmpdir(), "visualizer-parity-home-"));
  const prodPort = await freePort();
  const devPort = await freePort();
  const env = cleanEnv(home);

  const prod = spawn(process.execPath, [BIN, "start", "--port", String(prodPort)], {
    cwd: join(ROOT, "packages/cli"),
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const viteBin = [join(ROOT, "apps/web/node_modules/.bin/vp"), join(ROOT, "node_modules/.bin/vp")].find((file) =>
    existsSync(file),
  );
  if (!viteBin) fail("vp binary is missing; run pnpm install");
  const dev = spawn(viteBin, ["dev", "--host", "127.0.0.1", "--port", String(devPort), "--strictPort"], {
    cwd: join(ROOT, "apps/web"),
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });

  let prodOut = "";
  let devOut = "";
  prod.stdout.on("data", (chunk) => {
    prodOut += chunk;
  });
  prod.stderr.on("data", (chunk) => {
    prodOut += chunk;
  });
  dev.stdout.on("data", (chunk) => {
    devOut += chunk;
  });
  dev.stderr.on("data", (chunk) => {
    devOut += chunk;
  });
  const prodExited = new Promise((resolveExit) => prod.on("exit", (code, signal) => resolveExit({ code, signal })));
  const devExited = new Promise((resolveExit) => dev.on("exit", (code, signal) => resolveExit({ code, signal })));

  try {
    const prodOrigin = `http://127.0.0.1:${prodPort}`;
    const devOrigin = `http://127.0.0.1:${devPort}`;
    await Promise.race([
      waitForOk(`${prodOrigin}/`, START_MS),
      prodExited.then((result) => {
        throw new Error(`pnpm start exited before serving: ${JSON.stringify(result)}\n${prodOut}`);
      }),
    ]);
    await Promise.race([
      waitForOk(`${devOrigin}/`, START_MS),
      devExited.then((result) => {
        throw new Error(`pnpm dev exited before serving: ${JSON.stringify(result)}\n${devOut}`);
      }),
    ]);
    const prodSnap = await assertExamples(prodOrigin, "pnpm start");
    const devSnap = await assertExamples(devOrigin, "pnpm dev");
    if (JSON.stringify(prodSnap.files) !== JSON.stringify(devSnap.files)) {
      fail(`dev/start Design files drifted:\nstart=${prodSnap.files.join(",")}\ndev=${devSnap.files.join(",")}`);
    }
    process.stdout.write(`parity ok start=${prodOrigin} dev=${devOrigin}\n`);
    await stopChild(prod, prodExited);
    await stopChild(dev, devExited);
  } catch (error) {
    prod.kill("SIGKILL");
    dev.kill("SIGKILL");
    fail(`${error instanceof Error ? error.message : String(error)}\n${prodOut}\n${devOut}`);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

await main();
