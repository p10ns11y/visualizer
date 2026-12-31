#!/usr/bin/env node
// End-to-end live proof for the five-stage real-SI journey across:
// 1) A new prompt: leaving to Start, returning, and reloading at EVERY stage (including while Building!)
// 2) An existing project folder (disposable copy in os.tmpdir(), never a real project on this machine):
//    real SI reads the codebase, draws its architecture with archify-lite, launches its dev server preview,
//    survives leaving/returning/reloading at every stage, and applies a requested change directly in that folder.
// 3) Switching between live projects without losing stage or live preview.
// 4) Opening a saved older session in the same staged journey flow.
// 5) WebMCP + MCP parity, consent, 1280/390 overflow, light/dark, and stopping every spawned server cleanly.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(resolve(process.cwd(), "apps/web/package.json"));
const { chromium } = require("@playwright/test");

export const FRESH_PROMPT =
  process.env.JOURNEY_PROMPT ||
  "App that draws building plans, 2D and 3D with surrounding weather and seasonal light and wind and other environmental and interior details";

function freePort() {
  return new Promise((resolvePort, reject) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => resolvePort(port));
    });
    srv.on("error", reject);
  });
}

async function waitForHttp(url, timeoutMs = 15_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function isPortAlive(url) {
  try {
    const res = await fetch(`${url}/`);
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForJourney(baseUrl, predicate, label, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? 180_000;
  const projectId = opts.projectId;
  const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : "";
  const start = Date.now();
  let lastLog = "";
  while (Date.now() - start < timeoutMs) {
    const res = await fetch(`${baseUrl}/runner/journey${query}`);
    const payload = await res.json();
    const j = payload.journey;
    if (j) {
      const sig = `${j.stage}|${j.si.working}|${j.si.liveActivity}|${j.statusLine}`;
      if (sig !== lastLog) {
        lastLog = sig;
        const sec = Math.round((Date.now() - start) / 1000);
        process.stderr.write(
          `[journey +${sec}s] ${j.stage}: ${j.statusLine}${j.si.liveActivity ? ` (${j.si.liveActivity})` : ""}\n`,
        );
      }
    }
    if (j?.stage === "failed") {
      let failureDetail = "";
      try {
        const failRes = await fetch(`${baseUrl}/runner/journey/artifacts/failure.json${query}`);
        if (failRes.ok) failureDetail = `\nfailure.json: ${await failRes.text()}`;
      } catch {
        // ignore
      }
      throw new Error(
        `Journey failed during ${j.failedAtStage ?? "unknown"}: ${j.error ?? j.statusLine}${failureDetail}`,
      );
    }
    if (j && predicate(j)) return j;
    await new Promise((r) => setTimeout(r, 450));
  }
  throw new Error(`Timed out waiting for ${label} (last state: ${lastLog})`);
}

async function countPrimaryCtas(page) {
  return page.evaluate(() => {
    const buttons = [...document.querySelectorAll("button")];
    return buttons.filter((btn) => {
      const r = btn.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const cls = btn.className || "";
      return cls.includes("bg-primary") && !cls.includes("bg-primary/");
    }).length;
  });
}

function createDisposableFolderApp() {
  const dir = mkdtempSync(join(tmpdir(), "visualizer-disposable-folder-"));
  mkdirSync(join(dir, "public"), { recursive: true });
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify(
      {
        name: "roast-ledger",
        version: "1.0.0",
        private: true,
        type: "module",
        scripts: { dev: "node server.mjs" },
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );
  writeFileSync(
    join(dir, "README.md"),
    "# Roast Ledger\n\nA small local coffee roaster batch log with origin notes, roast level, and bag counts.\n",
    "utf8",
  );
  writeFileSync(
    join(dir, "server.mjs"),
    `import { createServer } from "node:http";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DATA_FILE = join(process.cwd(), "batches.json");
const HTML_FILE = join(process.cwd(), "public", "index.html");

function readBatches() {
  if (!existsSync(DATA_FILE)) {
    return [
      { id: "b1", origin: "Ethiopia Yirgacheffe", roast: "Light", bags: 18 },
      { id: "b2", origin: "Colombia Huila", roast: "Medium", bags: 24 },
    ];
  }
  return JSON.parse(readFileSync(DATA_FILE, "utf8"));
}

const server = createServer((req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (url.pathname === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ ok: true }));
  }
  if (url.pathname === "/api/batches" && req.method === "GET") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ batches: readBatches() }));
  }
  if (url.pathname === "/api/batches" && req.method === "POST") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const parsed = JSON.parse(body || "{}");
      const list = readBatches();
      list.unshift({
        id: "b" + (list.length + 1),
        origin: String(parsed.origin || "House Blend"),
        roast: String(parsed.roast || "Medium"),
        bags: Number(parsed.bags || 10),
      });
      writeFileSync(DATA_FILE, JSON.stringify(list, null, 2));
      res.writeHead(201, { "content-type": "application/json" });
      res.end(JSON.stringify({ batches: list }));
    });
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(readFileSync(HTML_FILE, "utf8"));
});

server.listen(0, "127.0.0.1", () => {
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  process.stdout.write("Roast Ledger dev server listening at http://127.0.0.1:" + port + "\\n");
});
process.on("SIGTERM", () => server.close(() => process.exit(0)));
process.on("SIGINT", () => server.close(() => process.exit(0)));
`,
    "utf8",
  );
  writeFileSync(
    join(dir, "public", "index.html"),
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Roast Ledger</title>
  <style>
    body { margin: 0; font-family: system-ui, sans-serif; background: #faf7f2; color: #1c1917; padding: 24px; }
    main { max-width: 720px; margin: 0 auto; }
    h1 { margin: 0 0 8px; font-size: 28px; }
    p { color: #57534e; margin: 0 0 18px; }
    ul { list-style: none; padding: 0; display: grid; gap: 10px; }
    li { background: #fff; border: 1px solid #e7e5e4; border-radius: 12px; padding: 14px 16px; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <main>
    <h1>Roast Ledger</h1>
    <p>Small-batch coffee roaster log running from a local project folder.</p>
    <ul id="batches"></ul>
  </main>
  <script>
    fetch("/api/batches").then((r) => r.json()).then(({ batches }) => {
      document.getElementById("batches").innerHTML = batches
        .map((b) => "<li><strong>" + b.origin + "</strong><span>" + b.roast + " · " + b.bags + " bags</span></li>")
        .join("");
    });
  </script>
</body>
</html>
`,
    "utf8",
  );
  return dir;
}

async function leaveAndReturn(page, stageSlotSelector, label, shotPath) {
  await page.getByRole("button", { name: "Back to the start", exact: true }).click();
  await page.getByRole("heading", { name: "What are you making?" }).waitFor({ state: "visible", timeout: 10_000 });
  const continueBtn = page.getByRole("button", { name: /Continue / }).first();
  await continueBtn.waitFor({ state: "visible", timeout: 10_000 });
  const continueText = await continueBtn.innerText();
  if (shotPath) {
    await page.waitForTimeout(250);
    await page.screenshot({ path: shotPath });
  }
  await page.waitForTimeout(600);
  await continueBtn.click();
  await page.locator(stageSlotSelector).waitFor({ state: "visible", timeout: 15_000 });
  return continueText.replace(/\s+/g, " ").trim();
}

async function main() {
  const repoRoot = process.cwd();
  const binPath = resolve(repoRoot, "packages/cli/dist/bin.js");
  const shotDir = resolve(repoRoot, "docs/spikes/img");
  mkdirSync(shotDir, { recursive: true });

  const dataDir = mkdtempSync(join(tmpdir(), "visualizer-real-si-proof-"));
  const disposableFolder = createDisposableFolderApp();
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  let promptLiveUrl = "";
  let folderLiveUrl = "";

  const server = spawn(process.execPath, [binPath, "start", "--no-open", "--port", String(port)], {
    cwd: repoRoot,
    env: {
      ...process.env,
      VISUALIZER_DATA_DIR: dataDir,
      VISUALIZER_FOLDER_PICKER: "manual",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let serverErr = "";
  server.stderr.on("data", (chunk) => {
    serverErr += chunk.toString("utf8");
  });

  let browser;
  const pageErrors = [];
  const consoleErrors = [];
  let runError = null;
  const report = {
    ok: false,
    prompt: FRESH_PROMPT,
    stagesCaptured: [],
    primaryCtaCounts: {},
    siHarness: "",
    siTurns: 0,
    title: "",
    goalSummary: "",
    stack: null,
    designSkillsUsed: [],
    candidatePreviewChars: [],
    verification: null,
    planSteps: [],
    architectureNodes: 0,
    architecturePreset: "",
    architectureBytes: 0,
    candidates: [],
    artifacts: [],
    generatedCodeFiles: [],
    liveAppUrl: "",
    liveHtmlTitle: "",
    generatedAppOverflow1280: 0,
    generatedAppOverflow390: 0,
    changeApplied: false,
    leaveReturnChecks: {
      prompt: {},
      folder: {},
    },
    reloadChecks: {
      prompt: {},
      folder: {},
    },
    folderFlow: {
      title: "",
      siTurns: 0,
      architectureNodes: 0,
      architecturePreset: "",
      architectureBytes: 0,
      liveUrl: "",
      editAppliedOnDisk: false,
      editVisibleLive: false,
      noArtifactsInFolder: false,
    },
    projectSwitchPreservedBoth: false,
    savedOlderSessionOpenedInJourney: false,
    webmcpTools: 0,
    overflow1280: 0,
    overflow390: 0,
  };

  try {
    await waitForHttp(`${baseUrl}/runner/agents`);

    browser = await chromium.launch({
      headless: true,
      args: [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-webgl",
        "--enable-unsafe-swiftshader",
        "--ignore-gpu-blocklist",
      ],
    });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();

    await page.addInitScript(() => {
      const tools = new Map();
      globalThis.__webmcpTools = tools;
      Object.defineProperty(navigator, "modelContext", {
        configurable: true,
        value: {
          registerTool(tool, opts) {
            tools.set(tool.name, tool);
            opts?.signal?.addEventListener("abort", () => tools.delete(tool.name));
          },
        },
      });
    });

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      const text = msg.text();
      if (
        msg.type() === "error" &&
        !text.includes("unload is not allowed") &&
        !text.includes("status of 501") &&
        !text.includes("WebSocket connection to 'ws://localhost:") &&
        !text.includes("WebSocket connection to 'ws://127.0.0.1:")
      ) {
        consoleErrors.push(text);
      }
    });

    await page.goto(baseUrl, { waitUntil: "networkidle" });

    // =========================================================================
    // PART A: NEW PROMPT JOURNEY + LEAVE/RETURN/RELOAD AT EVERY STAGE
    // =========================================================================

    // --- STAGE 1: START ---
    const promptBox = page.getByRole("textbox", { name: "Describe the idea" });
    await promptBox.waitFor({ state: "visible" });
    const startText = await page.locator("body").innerText();
    assert.equal(/answer four/i.test(startText), false, "Start screen must not contain old 'Answer four' instructions");
    report.primaryCtaCounts.start = await countPrimaryCtas(page);
    await page.screenshot({ path: join(shotDir, "stage-1-start-1280.png") });
    report.stagesCaptured.push("stage-1-start-1280.png");

    await promptBox.fill(FRESH_PROMPT);
    await promptBox.press("Enter");

    // --- STAGE 2: UNDERSTANDING ---
    const understood = await waitForJourney(
      baseUrl,
      (j) => j.stage === "understanding" && j.plan.length > 0 && !j.si.working,
      "Stage 2 Understanding plan",
    );
    const promptProjectId = understood.projectId;
    assert.ok(promptProjectId, "Prompt journey must be bound to a projectId");
    await fetch(`${baseUrl}/runner/journey/pause`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ paused: true, projectId: promptProjectId }),
    });
    await page.locator('[data-slot="stage-understanding"]').waitFor({ state: "visible", timeout: 10_000 });
    await page.waitForTimeout(250);
    report.primaryCtaCounts.understanding = await countPrimaryCtas(page);
    assert.ok(report.primaryCtaCounts.understanding <= 1);
    await page.screenshot({ path: join(shotDir, "stage-2-understanding-1280.png") });
    report.stagesCaptured.push("stage-2-understanding-1280.png");
    report.siHarness = understood.si.label;
    report.title = understood.title;
    report.goalSummary = understood.goalSummary;
    report.stack = understood.stack ?? null;
    report.planSteps = understood.plan.map((s) => s.title);

    // Leave to Start -> Return -> Reload at Understanding
    report.leaveReturnChecks.prompt.understanding = await leaveAndReturn(
      page,
      '[data-slot="stage-understanding"]',
      "prompt understanding",
    );
    await page.reload({ waitUntil: "networkidle" });
    await page.locator('[data-slot="stage-understanding"]').waitFor({ state: "visible", timeout: 10_000 });
    report.reloadChecks.prompt.understanding = true;

    // Advance into Stage 3 Shaping
    await fetch(`${baseUrl}/runner/journey/advance`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId: promptProjectId }),
    });

    // --- STAGE 3: SHAPING ---
    const shaped = await waitForJourney(
      baseUrl,
      (j) => j.stage === "shaping" && Boolean(j.architecture) && !j.si.working,
      "Stage 3 Shaping architecture & candidate designs",
      { projectId: promptProjectId },
    );
    await fetch(`${baseUrl}/runner/journey/pause`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ paused: true, projectId: promptProjectId }),
    });
    await page.locator('[data-slot="stage-shaping"]').waitFor({ state: "visible", timeout: 10_000 });
    await page.waitForTimeout(400);
    report.primaryCtaCounts.shaping = await countPrimaryCtas(page);
    assert.ok(report.primaryCtaCounts.shaping <= 1);
    await page.screenshot({ path: join(shotDir, "stage-3-shaping-1280.png") });
    report.stagesCaptured.push("stage-3-shaping-1280.png");
    report.architectureNodes = shaped.architecture?.nodes.length ?? 0;
    report.architecturePreset = shaped.architecture?.preset ?? "editorial";
    report.architectureBytes = Buffer.byteLength(JSON.stringify(shaped.architecture ?? {}), "utf8");
    assert.ok(shaped.architecture?.version === 1);
    assert.ok(report.architectureBytes <= 6144);
    const archSvgRes = await fetch(
      `${baseUrl}/runner/journey/artifacts/architecture.svg?projectId=${encodeURIComponent(promptProjectId)}`,
    );
    assert.equal(archSvgRes.ok, true);
    const archSvg = await archSvgRes.text();
    assert.ok(archSvg.includes("<svg ") && archSvg.includes("data-archify-id="));
    writeFileSync(join(shotDir, "stage-3-architecture.svg"), archSvg, "utf8");
    report.candidates = shaped.candidates.map((c) => c.name);

    // Leave to Start -> Return -> Reload at Shaping
    report.leaveReturnChecks.prompt.shaping = await leaveAndReturn(
      page,
      '[data-slot="stage-shaping"]',
      "prompt shaping",
    );
    await page.reload({ waitUntil: "networkidle" });
    await page.locator('[data-slot="stage-shaping"]').waitFor({ state: "visible", timeout: 10_000 });
    report.reloadChecks.prompt.shaping = true;

    // Advance into Stage 4: Dedicated Design stage
    await fetch(`${baseUrl}/runner/journey/advance`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId: promptProjectId }),
    });

    // --- STAGE 4: DESIGN (Real design skills & full-fidelity design references) ---
    const designed = await waitForJourney(
      baseUrl,
      (j) => j.stage === "designing" && j.candidates.length > 0 && !j.si.working,
      "Stage 4 Design references",
      { projectId: promptProjectId, timeoutMs: 360_000 },
    );
    await fetch(`${baseUrl}/runner/journey/pause`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ paused: true, projectId: promptProjectId }),
    });
    await page.locator('[data-slot="stage-designing"]').waitFor({ state: "visible", timeout: 10_000 });
    await page.waitForTimeout(500);
    report.primaryCtaCounts.designing = await countPrimaryCtas(page);
    assert.ok(report.primaryCtaCounts.designing <= 1);
    await page.screenshot({ path: join(shotDir, "stage-4-designing-1280.png") });
    report.stagesCaptured.push("stage-4-designing-1280.png");
    report.designSkillsUsed = designed.designSkillsUsed ?? [];
    report.candidates = designed.candidates.map((c) => c.name);
    for (const c of designed.candidates) {
      const htmlRes = await fetch(
        `${baseUrl}/runner/journey/candidate/${encodeURIComponent(c.id)}?projectId=${encodeURIComponent(promptProjectId)}`,
      );
      const htmlText = htmlRes.ok ? await htmlRes.text() : "";
      report.candidatePreviewChars.push({ id: c.id, name: c.name, chars: htmlText.length });
    }

    // Leave to Start -> Return -> Reload at Design
    report.leaveReturnChecks.prompt.designing = await leaveAndReturn(
      page,
      '[data-slot="stage-designing"]',
      "prompt designing",
    );
    await page.reload({ waitUntil: "networkidle" });
    await page.locator('[data-slot="stage-designing"]').waitFor({ state: "visible", timeout: 10_000 });
    report.reloadChecks.prompt.designing = true;

    // Advance into Stage 5: Building (multi-file build + Playwright verification + revision)
    await fetch(`${baseUrl}/runner/journey/advance`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId: promptProjectId }),
    });

    // --- STAGE 5: BUILDING (THE EXACT BUG REPRO!) ---
    await waitForJourney(baseUrl, (j) => j.stage === "building", "Stage 5 Building start", {
      projectId: promptProjectId,
      timeoutMs: 60_000,
    });
    await page.locator('[data-slot="stage-building"]').waitFor({ state: "visible", timeout: 10_000 });
    await page.waitForTimeout(1500);
    report.primaryCtaCounts.building = await countPrimaryCtas(page);
    assert.ok(report.primaryCtaCounts.building <= 1);
    await page.screenshot({ path: join(shotDir, "stage-5-building-1280.png") });
    report.stagesCaptured.push("stage-5-building-1280.png");

    // Leave to Start WHILE BUILDING -> capture Start showing live Building badge -> Return -> Building view (or Running) survives!
    report.leaveReturnChecks.prompt.building = await leaveAndReturn(
      page,
      '[data-slot="stage-building"], [data-slot="live-journey-app"]',
      "prompt building",
      join(shotDir, "stage-5-building-start-return-1280.png"),
    );
    report.stagesCaptured.push("stage-5-building-start-return-1280.png");
    await page.reload({ waitUntil: "networkidle" });
    await page
      .locator('[data-slot="stage-building"], [data-slot="live-journey-app"]')
      .waitFor({ state: "visible", timeout: 15_000 });
    report.reloadChecks.prompt.building = true;

    // --- STAGE 6: RUNNING (After multi-file build + Playwright verification + revision!) ---
    const running = await waitForJourney(
      baseUrl,
      (j) => j.stage === "running" && j.app.status === "running",
      "Stage 6 Running live verified app",
      { projectId: promptProjectId, timeoutMs: 900_000 },
    );
    promptLiveUrl = running.app.url;
    report.liveAppUrl = promptLiveUrl;
    report.siTurns = running.si.turnsCompleted;
    report.verification = running.verification ?? null;
    report.artifacts = running.artifacts.map((a) => `${a.name} (${a.bytes} B)`);
    report.generatedCodeFiles = running.artifacts
      .filter((a) => a.kind === "code" || a.kind === "design")
      .map((a) => a.name);

    await page.locator('[data-slot="live-journey-app"]').waitFor({ state: "visible", timeout: 15_000 });
    await page.locator('[data-slot="folder-preview"]').waitFor({ state: "visible", timeout: 15_000 });
    await page.waitForTimeout(1500);

    const runningHtml = await (await fetch(`${promptLiveUrl}/`)).text();
    const titleMatch = runningHtml.match(/<title>([^<]+)<\/title>/i);
    report.liveHtmlTitle = titleMatch?.[1]?.trim() || running.title;
    assert.ok(runningHtml.length > 200);

    report.overflow1280 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(report.overflow1280 <= 0);
    report.primaryCtaCounts.running = await countPrimaryCtas(page);
    assert.ok(report.primaryCtaCounts.running <= 1);
    await page.screenshot({ path: join(shotDir, "stage-6-running-1280-light.png") });
    report.stagesCaptured.push("stage-6-running-1280-light.png");

    // Direct standalone screenshots of the generated 2D/3D building plan app itself (Desktop 1280, Interactive 3D/Weather, Mobile 390)
    const appCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const appPage = await appCtx.newPage();
    await appPage.goto(promptLiveUrl, { waitUntil: "domcontentloaded", timeout: 25_000 });
    await appPage.waitForTimeout(2000);
    report.generatedAppOverflow1280 = await appPage.evaluate(() =>
      Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    );
    await appPage.screenshot({ path: join(shotDir, "generated-app-desktop-1280.png") });
    report.stagesCaptured.push("generated-app-desktop-1280.png");

    // Exercise 3D / weather / season / interior controls for a second showcase screenshot
    const mode3d = appPage.getByRole("button", { name: /^(?:3D View|3D|Perspective)/i }).first();
    if (await mode3d.isVisible().catch(() => false)) {
      await mode3d.click().catch(() => {});
      await appPage.waitForTimeout(900);
    }
    const seasonBtn = appPage.getByRole("button", { name: /^(?:Autumn|Winter|Spring)/i }).first();
    if (await seasonBtn.isVisible().catch(() => false)) {
      await seasonBtn.click().catch(() => {});
      await appPage.waitForTimeout(500);
    }
    const weatherBtn = appPage.getByRole("button", { name: /^(?:Rain|Snow|Storm|Overcast)/i }).first();
    if (await weatherBtn.isVisible().catch(() => false)) {
      await weatherBtn.click().catch(() => {});
      await appPage.waitForTimeout(900);
    }
    const canvas3d = appPage.locator("canvas").first();
    if (await canvas3d.isVisible().catch(() => false)) {
      await canvas3d.scrollIntoViewIfNeeded().catch(() => {});
      await appPage.waitForTimeout(600);
    }
    await appPage.screenshot({ path: join(shotDir, "generated-app-3d-weather-1280.png") });
    report.stagesCaptured.push("generated-app-3d-weather-1280.png");

    await appPage.setViewportSize({ width: 390, height: 844 });
    await appPage.waitForTimeout(800);
    report.generatedAppOverflow390 = await appPage.evaluate(() =>
      Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    );
    await appPage.screenshot({ path: join(shotDir, "generated-app-mobile-390.png") });
    report.stagesCaptured.push("generated-app-mobile-390.png");
    await appCtx.close();

    // Leave to Start -> Return -> Reload at Running -> preview MUST still be watchable!
    report.leaveReturnChecks.prompt.running = await leaveAndReturn(
      page,
      '[data-slot="folder-preview"]',
      "prompt running",
    );
    await page.reload({ waitUntil: "networkidle" });
    await page.locator('[data-slot="folder-preview"]').waitFor({ state: "visible", timeout: 15_000 });
    report.reloadChecks.prompt.running = true;

    // Explore -> Structure view -> Return to Running
    await page.getByRole("button", { name: "Explore", exact: true }).click();
    await page.getByRole("button", { name: "Structure & flow view", exact: true }).click();
    await page.locator('[data-slot="skeletal-view"] [data-archify-canvas="true"]').waitFor({ state: "visible" });
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(shotDir, "stage-explore-structure-1280.png") });
    report.stagesCaptured.push("stage-explore-structure-1280.png");
    await page.getByRole("button", { name: /^Return to / }).click();
    await page.locator('[data-slot="live-journey-app"]').waitFor({ state: "visible" });

    // WebMCP journey tools parity check
    const webmcpCheck = await page.evaluate(async () => {
      const names = [...globalThis.__webmcpTools.keys()];
      const stateRes = await globalThis.__webmcpTools.get("board_journey_state").execute({});
      const finishRes = await globalThis.__webmcpTools.get("board_journey_act").execute({ action: "finish" });
      const declineRes = await globalThis.__webmcpTools.get("board_journey_act").execute({ action: "decline" });
      return { count: names.length, names, stateRes, finishRes, declineRes };
    });
    report.webmcpTools = webmcpCheck.count;
    assert.ok(webmcpCheck.names.includes("board_journey_start"));
    assert.ok(webmcpCheck.names.includes("board_journey_state"));
    assert.ok(webmcpCheck.names.includes("board_journey_act"));
    assert.equal(webmcpCheck.stateRes.stage, "running");
    assert.equal(webmcpCheck.finishRes.ok, true);
    assert.equal(webmcpCheck.declineRes.ok, true);

    // Real SI edit turn in Running
    const changeBox = page.getByRole("textbox", { name: "Describe a change to make" });
    await changeBox.fill("Add a live solar elevation and wind speed readout badge in the top toolbar");
    await changeBox.press("Enter");
    const edited = await waitForJourney(
      baseUrl,
      (j) => j.stage === "running" && j.revision >= 2 && !j.si.working,
      "Live SI edit turn (v2)",
      { projectId: promptProjectId, timeoutMs: 300_000 },
    );
    promptLiveUrl = edited.app.url;
    report.liveAppUrl = promptLiveUrl;
    report.siTurns = edited.si.turnsCompleted;
    report.changeApplied = edited.revision >= 2;
    await page.waitForTimeout(900);

    // Dark theme screenshot at 1280x800
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("radio", { name: "Dark" }).click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(shotDir, "stage-6-running-1280-dark.png") });
    report.stagesCaptured.push("stage-6-running-1280-dark.png");

    // Mobile 390x844 screenshot (Light) + zero horizontal overflow
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("radio", { name: "Light" }).click();
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(450);
    report.overflow390 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(report.overflow390 <= 0);
    await page.screenshot({ path: join(shotDir, "stage-6-running-390-light.png") });
    report.stagesCaptured.push("stage-6-running-390-light.png");

    // Restore 1280x800 light for Part B
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(200);

    // =========================================================================
    // PART B: EXISTING FOLDER IN THE SAME STAGED JOURNEY (DISPOSABLE TEMP COPY)
    // =========================================================================
    await page.getByRole("button", { name: "Back to the start", exact: true }).click();
    await page.getByRole("heading", { name: "What are you making?" }).waitFor({ state: "visible", timeout: 10_000 });
    await page.getByRole("button", { name: "Open folder", exact: true }).click();
    const pathInput = page.getByLabel("Folder path");
    await pathInput.waitFor({ state: "visible", timeout: 5_000 });
    await pathInput.fill(disposableFolder);
    await page.getByRole("button", { name: "Open", exact: true }).click();

    // Must enter the SAME staged journey surface (no fallback to old board!)
    await page.locator('[data-journey-surface="true"]').waitFor({ state: "visible", timeout: 15_000 });

    // Wait for Folder Stage 2: Understanding
    const folderUnderstood = await waitForJourney(
      baseUrl,
      (j) => j.source?.kind === "folder" && j.stage === "understanding" && j.plan.length > 0 && !j.si.working,
      "Folder Stage 2 Understanding",
    );
    const folderProjectId = folderUnderstood.projectId;
    assert.ok(folderProjectId && folderProjectId !== promptProjectId);
    await fetch(`${baseUrl}/runner/journey/pause`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ paused: true, projectId: folderProjectId }),
    });
    await page.locator('[data-slot="stage-understanding"]').waitFor({ state: "visible", timeout: 10_000 });
    report.folderFlow.title = folderUnderstood.title;

    // Leave to Start -> Return -> Reload at Folder Understanding
    report.leaveReturnChecks.folder.understanding = await leaveAndReturn(
      page,
      '[data-slot="stage-understanding"]',
      "folder understanding",
    );
    await page.reload({ waitUntil: "networkidle" });
    await page.locator('[data-slot="stage-understanding"]').waitFor({ state: "visible", timeout: 10_000 });
    report.reloadChecks.folder.understanding = true;

    // Advance into Folder Stage 3: Shaping (archify-lite)
    await fetch(`${baseUrl}/runner/journey/advance`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId: folderProjectId }),
    });
    const folderShaped = await waitForJourney(
      baseUrl,
      (j) => j.stage === "shaping" && Boolean(j.architecture) && !j.si.working,
      "Folder Stage 3 Shaping",
      { projectId: folderProjectId },
    );
    await fetch(`${baseUrl}/runner/journey/pause`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ paused: true, projectId: folderProjectId }),
    });
    await page.locator('[data-slot="stage-shaping"]').waitFor({ state: "visible", timeout: 10_000 });
    await page.locator('[data-slot="stage-shaping"] [data-archify-canvas="true"]').waitFor({ state: "visible" });
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(shotDir, "folder-stage-3-shaping-1280.png") });
    report.stagesCaptured.push("folder-stage-3-shaping-1280.png");

    report.folderFlow.architectureNodes = folderShaped.architecture?.nodes.length ?? 0;
    report.folderFlow.architecturePreset = folderShaped.architecture?.preset ?? "editorial";
    report.folderFlow.architectureBytes = Buffer.byteLength(JSON.stringify(folderShaped.architecture ?? {}), "utf8");
    assert.ok(folderShaped.architecture?.version === 1);
    assert.ok(report.folderFlow.architectureBytes <= 6144);
    const folderArchSvgRes = await fetch(
      `${baseUrl}/runner/journey/artifacts/architecture.svg?projectId=${encodeURIComponent(folderProjectId)}`,
    );
    assert.equal(folderArchSvgRes.ok, true);
    const folderArchSvg = await folderArchSvgRes.text();
    assert.ok(folderArchSvg.includes("<svg ") && folderArchSvg.includes("data-archify-id="));
    writeFileSync(join(shotDir, "folder-stage-3-architecture.svg"), folderArchSvg, "utf8");

    // Leave to Start -> Return -> Reload at Folder Shaping
    report.leaveReturnChecks.folder.shaping = await leaveAndReturn(
      page,
      '[data-slot="stage-shaping"]',
      "folder shaping",
    );
    await page.reload({ waitUntil: "networkidle" });
    await page.locator('[data-slot="stage-shaping"]').waitFor({ state: "visible", timeout: 10_000 });
    report.reloadChecks.folder.shaping = true;

    // Advance into Folder Stage 4 Building -> Leave & Return while starting/running -> Stage 5 Running (dev server)
    await fetch(`${baseUrl}/runner/journey/advance`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId: folderProjectId }),
    });
    await waitForJourney(
      baseUrl,
      (j) => j.stage === "building" || j.stage === "running",
      "Folder Stage 4 Building start",
      { projectId: folderProjectId, timeoutMs: 30_000 },
    );
    report.leaveReturnChecks.folder.building = await leaveAndReturn(
      page,
      '[data-slot="stage-building"], [data-slot="live-journey-app"]',
      "folder building",
    );
    const folderRunning = await waitForJourney(
      baseUrl,
      (j) => j.stage === "running" && j.app.status === "running",
      "Folder Stage 5 Running live dev server",
      { projectId: folderProjectId, timeoutMs: 60_000 },
    );
    folderLiveUrl = folderRunning.app.url;
    report.folderFlow.liveUrl = folderLiveUrl;
    await page.locator('[data-slot="folder-preview"]').waitFor({ state: "visible", timeout: 15_000 });
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(shotDir, "folder-stage-5-running-1280.png") });
    report.stagesCaptured.push("folder-stage-5-running-1280.png");

    // Leave to Start -> Return -> Reload at Folder Running
    report.leaveReturnChecks.folder.running = await leaveAndReturn(
      page,
      '[data-slot="folder-preview"]',
      "folder running",
    );
    await page.reload({ waitUntil: "networkidle" });
    await page.locator('[data-slot="folder-preview"]').waitFor({ state: "visible", timeout: 15_000 });
    report.reloadChecks.folder.running = true;

    // Apply a requested change directly in the disposable folder via real ACP SI!
    const folderChangeBox = page.getByRole("textbox", { name: "Describe a change to make" });
    await folderChangeBox.fill("Add a visible status banner saying 'Roastery Open — Fresh Batches Ready' at the top");
    await folderChangeBox.press("Enter");
    const folderEdited = await waitForJourney(
      baseUrl,
      (j) => j.stage === "running" && j.revision >= 2 && !j.si.working,
      "Folder real SI edit turn",
      { projectId: folderProjectId, timeoutMs: 150_000 },
    );
    folderLiveUrl = folderEdited.app.url;
    report.folderFlow.liveUrl = folderLiveUrl;
    report.folderFlow.siTurns = folderEdited.si.turnsCompleted;
    const diskHtml = readFileSync(join(disposableFolder, "public", "index.html"), "utf8");
    const liveFolderHtml = await (await fetch(`${folderLiveUrl}/`)).text();
    report.folderFlow.editAppliedOnDisk = /Roastery Open|Fresh Batches Ready/i.test(diskHtml);
    report.folderFlow.editVisibleLive = /Roastery Open|Fresh Batches Ready/i.test(liveFolderHtml);
    report.folderFlow.noArtifactsInFolder = !existsSync(join(disposableFolder, "artifacts"));
    assert.equal(report.folderFlow.editAppliedOnDisk, true, "Requested edit must be written into the opened folder");
    assert.equal(
      report.folderFlow.editVisibleLive,
      true,
      "Requested edit must be served live by the folder dev server",
    );
    assert.equal(report.folderFlow.noArtifactsInFolder, true, "Opened folder must not be polluted with artifacts/");
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(shotDir, "folder-stage-5-edited-1280.png") });
    report.stagesCaptured.push("folder-stage-5-edited-1280.png");

    // =========================================================================
    // PART C: SWITCHING PROJECTS + SAVED OLDER SESSION IN THE SAME JOURNEY FLOW
    // =========================================================================

    // Switch back to Prompt Project A using the Projects switcher -> still running & watchable!
    await page.getByRole("button", { name: "Switch project" }).click();
    await page.getByRole("button", { name: new RegExp(report.title) }).click();
    await page.locator('[data-slot="live-journey-app"]').waitFor({ state: "visible", timeout: 10_000 });
    await page.locator('[data-slot="folder-preview"]').waitFor({ state: "visible", timeout: 10_000 });
    assert.equal(await isPortAlive(promptLiveUrl), true, "Prompt app server must still be alive after switching");
    assert.equal(await isPortAlive(folderLiveUrl), true, "Folder dev server must still be alive after switching");
    report.projectSwitchPreservedBoth = true;

    // Seed a saved older session (pre-journey snapshot with no runner journey record) and open it -> same staged flow!
    const oldProjectId = "saved-older-session-1";
    const oldSnap = {
      version: 1,
      text: "A neighborhood tool lending library",
      attachments: [],
      type: "webApp",
      answers: { who: { choice: "users", by: "human" }, hold: { choice: "records", by: "human" } },
      words: {},
      decisions: [],
      suggestions: {},
      items: [],
      activeSheet: "app",
      freehand: [],
      model: "unset",
      flow: "composing",
      assist: "idle",
      acp: "idle",
      log: [],
      seq: 1,
      revision: 1,
      files: {},
      diagramSpecs: {
        system: {
          version: 1,
          id: "tool-library-arch",
          title: "Tool Library Architecture",
          type: "architecture",
          preset: "editorial",
          nodes: [
            { id: "ui", label: "Catalog UI", role: "frontend" },
            { id: "api", label: "Loans API", role: "backend" },
          ],
          edges: [{ id: "e1", from: "ui", to: "api", label: "HTTP", kind: "normal" }],
        },
      },
    };
    const putOld = await fetch(`${baseUrl}/runner/workspace/project`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: oldProjectId,
        title: "Tool Lending Library",
        type: "webApp",
        done: false,
        updatedAt: Date.now() - 60_000,
        snapshot: oldSnap,
      }),
    });
    assert.equal(putOld.status, 200);
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Switch project" }).click();
    await page.getByRole("button", { name: /Tool Lending Library/ }).click();
    await page.locator('[data-journey-surface="true"]').waitFor({ state: "visible", timeout: 10_000 });
    await page
      .locator('[data-slot="stage-shaping"] [data-archify-canvas="true"]')
      .waitFor({ state: "visible", timeout: 10_000 });
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(shotDir, "saved-older-session-1280.png") });
    report.stagesCaptured.push("saved-older-session-1280.png");
    report.savedOlderSessionOpenedInJourney = true;

    assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join("; ")}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join("; ")}`);
    report.ok = true;
    const summaryPath = resolve(repoRoot, "docs/spikes/journey-proof-summary.json");
    writeFileSync(summaryPath, JSON.stringify(report, null, 2) + "\n", "utf8");
    console.log(JSON.stringify(report, null, 2));
  } catch (err) {
    runError = err;
    throw err;
  } finally {
    if (browser) await browser.close();
    server.kill("SIGTERM");
    await new Promise((done) => {
      const t = setTimeout(() => {
        try {
          server.kill("SIGKILL");
        } catch {
          // ignore
        }
        done();
      }, 3000);
      server.once("exit", () => {
        clearTimeout(t);
        done();
      });
    });
    await new Promise((r) => setTimeout(r, 500));
    if (promptLiveUrl && !runError) {
      assert.equal(await isPortAlive(promptLiveUrl), false, `Spawned prompt server at ${promptLiveUrl} did not stop!`);
    }
    if (folderLiveUrl && !runError) {
      assert.equal(await isPortAlive(folderLiveUrl), false, `Spawned folder server at ${folderLiveUrl} did not stop!`);
    }
    rmSync(dataDir, { recursive: true, force: true });
    rmSync(disposableFolder, { recursive: true, force: true });
    if (serverErr.trim() && runError) {
      console.error("Server stderr:", serverErr.slice(0, 1200));
    }
  }
}

main().catch((err) => {
  console.error("Real SI journey proof failed:", err);
  process.exit(1);
});
