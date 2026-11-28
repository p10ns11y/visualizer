import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const phase = process.argv[2] === "before" ? "before" : "after";
const port = Number(process.env.VISUALIZER_PREVIEW_PORT ?? 4173);
const base = process.env.VISUALIZER_PREVIEW_URL ?? `http://127.0.0.1:${port}`;
const outDir = path.join(root, "docs/evidence/d1");
await mkdir(outDir, { recursive: true });

const wide = { width: 1280, height: 800 };
const narrow = { width: 390, height: 844 };

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

function preview() {
  const child = spawn(
    "pnpm",
    [
      "--filter",
      "@visualizer/web",
      "exec",
      "vite",
      "preview",
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
      "--strictPort",
    ],
    { cwd: root, stdio: "ignore" },
  );
  return child;
}

async function waitForServer() {
  const started = Date.now();
  while (Date.now() - started < 20000) {
    try {
      const response = await fetch(base);
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
  throw new Error(`Preview did not answer at ${base}`);
}

async function choose(page, label) {
  const ok = await page.evaluate((name) => {
    const found = [...document.querySelectorAll("[data-choice]")].find(
      (item) => item.textContent?.trim() === name,
    );
    const target = found?.querySelector("[role='radio'], button") ?? found;
    if (!(target instanceof HTMLElement)) return false;
    target.click();
    return true;
  }, label);
  if (!ok) throw new Error(`Could not choose ${label}`);
}

async function press(page, label) {
  const ok = await page.evaluate((name) => {
    const found = [...document.querySelectorAll("button")].find((item) => item.textContent === name);
    if (!(found instanceof HTMLButtonElement) || found.disabled) return false;
    found.click();
    return true;
  }, label);
  if (!ok) throw new Error(`Could not press ${label}`);
}

async function shot(page, name, viewport, prepare) {
  await page.setViewport({ ...viewport, deviceScaleFactor: 1 });
  await page.goto(base, { waitUntil: "networkidle0" });
  await page.waitForSelector("h1");
  if (prepare) await prepare(page);
  const file = path.join(outDir, `${phase}-${name}.png`);
  await page.screenshot({
    path: file,
    clip: { x: 0, y: 0, width: viewport.width, height: viewport.height },
  });
  return file;
}

const child = preview();
try {
  await waitForServer();
  const page = await browser.newPage();
  const saved = [];
  saved.push(await shot(page, "asking-empty-wide", wide));
  saved.push(await shot(page, "asking-empty-narrow", narrow));
  saved.push(
    await shot(page, "webapp-users-wide", wide, async (current) => {
      await choose(current, "Web app");
      await choose(current, "Users");
      await current.waitForSelector("[data-preview='webApp']");
    }),
  );
  saved.push(
    await shot(page, "webapp-users-narrow", narrow, async (current) => {
      await choose(current, "Web app");
      await choose(current, "Users");
      await current.waitForSelector("[data-preview='webApp']");
    }),
  );
  saved.push(
    await shot(page, "game-wide", wide, async (current) => {
      await choose(current, "Game");
      await current.waitForSelector("[data-preview='game']");
    }),
  );
  saved.push(
    await shot(page, "game-narrow", narrow, async (current) => {
      await choose(current, "Game");
      await current.waitForSelector("[data-preview='game']");
    }),
  );
  saved.push(
    await shot(page, "settings-narrow", narrow, async (current) => {
      await press(current, "Settings");
      await current.waitForSelector(".settings-panel, [data-slot='settings-sheet']");
    }),
  );
  saved.push(
    await shot(page, "chip-focus-wide", wide, async (current) => {
      await current.waitForSelector("[data-choice]");
      await current.evaluate(() => {
        const found = document.querySelector("[data-choice]");
        if (found instanceof HTMLElement) found.focus({ focusVisible: true });
      });
    }),
  );
  saved.push(
    await shot(page, "chip-focus-narrow", narrow, async (current) => {
      await current.waitForSelector("[data-choice]");
      await current.evaluate(() => {
        const found = document.querySelector("[data-choice]");
        if (found instanceof HTMLElement) found.focus({ focusVisible: true });
      });
    }),
  );
  saved.push(
    await shot(page, "gem-swatch-wide", wide, async (current) => {
      await current.goto(`${base}/?swatch=gems`, { waitUntil: "networkidle0" });
    }),
  );
  saved.push(
    await shot(page, "gem-swatch-narrow", narrow, async (current) => {
      await current.goto(`${base}/?swatch=gems`, { waitUntil: "networkidle0" });
    }),
  );
  console.log(saved.map((file) => path.relative(root, file)).join("\n"));
} finally {
  await browser.close();
  child.kill("SIGTERM");
}
