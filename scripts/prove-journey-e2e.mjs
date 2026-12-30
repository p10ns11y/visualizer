#!/usr/bin/env node
// End-to-end live proof for the five-stage real-SI journey.
// Runs a fresh prompt through real ACP turns (Start -> Understanding -> Shaping -> Building -> Running),
// captures one screenshot per stage plus 390px and dark views, verifies real live SI outputs,
// real app interaction, a real SI change turn, Explore/Return-in-place, WebMCP + MCP journey tools,
// and cleanly shuts down every server.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(resolve(process.cwd(), "apps/web/package.json"));
const { chromium } = require("@playwright/test");

export const FRESH_PROMPT =
  process.env.JOURNEY_PROMPT ||
  "A community repair cafe intake desk where visitors log broken items like toasters and bikes, match with volunteer fixers, and track repair outcomes";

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
    const res = await fetch(`${url}/health`);
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForJourney(baseUrl, predicate, label, timeoutMs = 180_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await fetch(`${baseUrl}/runner/journey`);
    const payload = await res.json();
    const j = payload.journey;
    if (j?.stage === "failed") {
      throw new Error(`Journey failed during ${j.failedAtStage ?? "unknown"}: ${j.error ?? j.statusLine}`);
    }
    if (j && predicate(j)) return j;
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${label}`);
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

async function main() {
  const repoRoot = process.cwd();
  const binPath = resolve(repoRoot, "packages/cli/dist/bin.js");
  const shotDir = resolve(repoRoot, "docs/spikes/img");
  mkdirSync(shotDir, { recursive: true });

  const dataDir = mkdtempSync(join(tmpdir(), "visualizer-real-si-proof-"));
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  let liveAppUrl = "";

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
    planSteps: [],
    architectureNodes: 0,
    architecturePreset: "",
    architectureBytes: 0,
    candidates: [],
    artifacts: [],
    liveAppUrl: "",
    liveHtmlTitle: "",
    changeApplied: false,
    webmcpTools: 0,
    overflow1280: 0,
    overflow390: 0,
  };

  try {
    await waitForHttp(`${baseUrl}/runner/agents`);

    browser = await chromium.launch({ headless: true });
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
      if (msg.type() === "error" && !msg.text().includes("unload is not allowed")) {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto(baseUrl, { waitUntil: "networkidle" });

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
    // Pause briefly during the calm beat so we capture a crisp screenshot of Stage 2 before Shaping starts.
    await fetch(`${baseUrl}/runner/journey/pause`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ paused: true }),
    });
    await page.locator('[data-slot="stage-understanding"]').waitFor({ state: "visible", timeout: 10_000 });
    await page.waitForTimeout(300);
    const understandingText = await page.locator("body").innerText();
    assert.equal(/vacuus|solidus|A2UI|AG-UI/i.test(understandingText), false, "No jargon in Understanding");
    report.primaryCtaCounts.understanding = await countPrimaryCtas(page);
    assert.ok(
      report.primaryCtaCounts.understanding <= 1,
      `Expected <=1 primary CTA in Understanding, got ${report.primaryCtaCounts.understanding}`,
    );
    await page.screenshot({ path: join(shotDir, "stage-2-understanding-1280.png") });
    report.stagesCaptured.push("stage-2-understanding-1280.png");
    report.siHarness = understood.si.label;
    report.title = understood.title;
    report.goalSummary = understood.goalSummary;
    report.planSteps = understood.plan.map((s) => s.title);

    // Resume into Stage 3 Shaping
    await fetch(`${baseUrl}/runner/journey/advance`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });

    // --- STAGE 3: SHAPING ---
    const shaped = await waitForJourney(
      baseUrl,
      (j) => j.stage === "shaping" && Boolean(j.architecture) && !j.si.working,
      "Stage 3 Shaping architecture & candidate designs",
    );
    await fetch(`${baseUrl}/runner/journey/pause`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ paused: true }),
    });
    await page.locator('[data-slot="stage-shaping"]').waitFor({ state: "visible", timeout: 10_000 });
    await page.waitForTimeout(500);
    report.primaryCtaCounts.shaping = await countPrimaryCtas(page);
    assert.ok(
      report.primaryCtaCounts.shaping <= 1,
      `Expected <=1 primary CTA in Shaping, got ${report.primaryCtaCounts.shaping}`,
    );
    await page.screenshot({ path: join(shotDir, "stage-3-shaping-1280.png") });
    report.stagesCaptured.push("stage-3-shaping-1280.png");
    report.architectureNodes = shaped.architecture?.nodes.length ?? 0;
    report.architecturePreset = shaped.architecture?.preset ?? "editorial";
    report.architectureBytes = Buffer.byteLength(JSON.stringify(shaped.architecture ?? {}), "utf8");
    assert.ok(shaped.architecture?.version === 1, "SI architecture must be an archify-lite v1 spec");
    assert.ok(report.architectureBytes <= 6144, `archify-lite spec exceeded 6 KB (${report.architectureBytes} B)`);
    const archSvgRes = await fetch(`${baseUrl}/runner/journey/artifacts/architecture.svg`);
    assert.equal(archSvgRes.ok, true, "architecture.svg artifact must be served");
    const archSvg = await archSvgRes.text();
    assert.ok(
      archSvg.includes("<svg ") && archSvg.includes("data-archify-id="),
      "architecture.svg must come from archify-lite",
    );
    writeFileSync(join(shotDir, "stage-3-architecture.svg"), archSvg, "utf8");
    report.candidates = shaped.candidates.map((c) => c.name);

    // Advance into Stage 4 Building
    await fetch(`${baseUrl}/runner/journey/advance`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });

    // --- STAGE 4: BUILDING ---
    await waitForJourney(baseUrl, (j) => j.stage === "building", "Stage 4 Building start");
    await page.locator('[data-slot="stage-building"]').waitFor({ state: "visible", timeout: 10_000 });
    await page.waitForTimeout(1500);
    report.primaryCtaCounts.building = await countPrimaryCtas(page);
    assert.ok(
      report.primaryCtaCounts.building <= 1,
      `Expected <=1 primary CTA in Building, got ${report.primaryCtaCounts.building}`,
    );
    await page.screenshot({ path: join(shotDir, "stage-4-building-1280.png") });
    report.stagesCaptured.push("stage-4-building-1280.png");

    // --- STAGE 5: RUNNING ---
    const running = await waitForJourney(
      baseUrl,
      (j) => j.stage === "running" && j.app.status === "running",
      "Stage 5 Running live app",
      180_000,
    );
    liveAppUrl = running.app.url;
    report.liveAppUrl = liveAppUrl;
    report.siTurns = running.si.turnsCompleted;
    report.artifacts = running.artifacts.map((a) => `${a.name} (${a.bytes} B)`);

    await page.locator('[data-slot="live-journey-app"]').waitFor({ state: "visible", timeout: 15_000 });
    await page.locator('[data-slot="folder-preview"]').waitFor({ state: "visible", timeout: 15_000 });
    await page.waitForTimeout(800);

    const runningHtml = await (await fetch(`${liveAppUrl}/`)).text();
    const titleMatch = runningHtml.match(/<title>([^<]+)<\/title>/i);
    report.liveHtmlTitle = titleMatch?.[1]?.trim() || running.title;
    assert.ok(runningHtml.length > 400, "Generated live app HTML should be substantial");

    report.overflow1280 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(report.overflow1280 <= 0, `Expected <=0 horizontal overflow at 1280, got ${report.overflow1280}`);
    report.primaryCtaCounts.running = await countPrimaryCtas(page);
    assert.ok(
      report.primaryCtaCounts.running <= 1,
      `Expected <=1 primary CTA in Running, got ${report.primaryCtaCounts.running}`,
    );
    await page.screenshot({ path: join(shotDir, "stage-5-running-1280-light.png") });
    report.stagesCaptured.push("stage-5-running-1280-light.png");

    // Verify Explore -> Structure view (ArchifyLiteCanvas, zero hand-drawn SVG) -> Return to Running keeps exact place
    await page.getByRole("button", { name: "Explore", exact: true }).click();
    await page.getByRole("button", { name: "Structure & flow view", exact: true }).click();
    await page.locator('[data-slot="skeletal-view"]').waitFor({ state: "visible", timeout: 5_000 });
    await page
      .locator('[data-slot="skeletal-view"] [data-archify-canvas="true"]')
      .waitFor({ state: "visible", timeout: 5_000 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(shotDir, "stage-explore-structure-1280.png") });
    report.stagesCaptured.push("stage-explore-structure-1280.png");
    await page.getByRole("button", { name: /^Return to / }).click();
    await page.locator('[data-slot="live-journey-app"]').waitFor({ state: "visible", timeout: 5_000 });

    // Verify WebMCP journey tools (start, state with availableActions, act)
    const webmcpCheck = await page.evaluate(async () => {
      const names = [...globalThis.__webmcpTools.keys()];
      const stateRes = await globalThis.__webmcpTools.get("board_journey_state").execute({});
      const finishRes = await globalThis.__webmcpTools.get("board_journey_act").execute({ action: "finish" });
      const declineRes = await globalThis.__webmcpTools.get("board_journey_act").execute({ action: "decline" });
      return { count: names.length, names, stateRes, finishRes, declineRes };
    });
    report.webmcpTools = webmcpCheck.count;
    assert.ok(webmcpCheck.names.includes("board_journey_start"), "Missing board_journey_start");
    assert.ok(webmcpCheck.names.includes("board_journey_state"), "Missing board_journey_state");
    assert.ok(webmcpCheck.names.includes("board_journey_act"), "Missing board_journey_act");
    assert.equal(webmcpCheck.stateRes.stage, "running");
    assert.ok(Array.isArray(webmcpCheck.stateRes.availableActions) && webmcpCheck.stateRes.availableActions.length > 0);
    assert.equal(webmcpCheck.finishRes.ok, true);
    assert.equal(webmcpCheck.declineRes.ok, true);

    // Real SI edit turn via the running change input (or WebMCP board_journey_act)
    const changeBox = page.getByRole("textbox", { name: "Describe a change to make" });
    await changeBox.fill("Add a live counter showing how many items were fixed today");
    await changeBox.press("Enter");
    const edited = await waitForJourney(
      baseUrl,
      (j) => j.stage === "running" && j.revision >= 2 && !j.si.working,
      "Live SI edit turn (v2)",
      150_000,
    );
    liveAppUrl = edited.app.url;
    report.liveAppUrl = liveAppUrl;
    report.siTurns = edited.si.turnsCompleted;
    report.changeApplied = edited.revision >= 2;
    await page.waitForTimeout(800);

    // Dark theme screenshot at 1280x800
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("radio", { name: "Dark" }).click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(shotDir, "stage-5-running-1280-dark.png") });
    report.stagesCaptured.push("stage-5-running-1280-dark.png");

    // Mobile 390x844 screenshot (Light) + zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("visualizer:theme", "light");
    });
    await page.waitForTimeout(400);
    report.overflow390 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(report.overflow390 <= 0, `Expected <=0 horizontal overflow at 390, got ${report.overflow390}`);
    await page.screenshot({ path: join(shotDir, "stage-5-running-390-light.png") });
    report.stagesCaptured.push("stage-5-running-390-light.png");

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
    if (liveAppUrl) {
      await new Promise((r) => setTimeout(r, 400));
      const stillAlive = await isPortAlive(liveAppUrl);
      if (!runError) {
        assert.equal(stillAlive, false, `Spawned app server at ${liveAppUrl} was not stopped cleanly!`);
      }
    }
    rmSync(dataDir, { recursive: true, force: true });
    if (serverErr.trim() && runError) {
      console.error("Server stderr:", serverErr.slice(0, 1200));
    }
  }
}

main().catch((err) => {
  console.error("Real SI journey proof failed:", err);
  process.exit(1);
});
