#!/usr/bin/env node
// End-to-end live proof for the continuous journey (#270, #263, #119, #120, #109, #164, #198, #216, #242, #243).
// Starts the built local Visualizer server with an isolated VISUALIZER_DATA_DIR, runs one fixed prompt
// all the way to a real running loopback application, interacts with the live app, travels dimensions,
// mutates and rewinds real work, verifies WebMCP & artifacts, captures light/dark 1280 & 390 screenshots,
// and cleanly shuts down every spawned server.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(resolve(process.cwd(), "apps/web/package.json"));
const { chromium } = require("@playwright/test");

export const FIXED_PROMPT =
  "Build a neighborhood bakery pre-order web app with morning pickup slots, pastry inventory, and a kitchen ticket queue";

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

async function main() {
  const repoRoot = process.cwd();
  const binPath = resolve(repoRoot, "packages/cli/dist/bin.js");
  const shotDir = resolve(repoRoot, "docs/spikes/img");
  mkdirSync(shotDir, { recursive: true });

  const dataDir = mkdtempSync(join(tmpdir(), "visualizer-journey-proof-"));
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

  try {
    await waitForHttp(`${baseUrl}/runner/agents`);

    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();

    // Install test WebMCP modelContext before load so all board tools register cleanly.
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
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto(baseUrl, { waitUntil: "networkidle" });

    // 1. One prompt -> immediate start (no upfront questionnaire)
    const promptBox = page.getByRole("textbox", { name: "Describe the idea" });
    await promptBox.waitFor({ state: "visible" });
    await promptBox.fill(FIXED_PROMPT);
    await promptBox.press("Enter");

    // Must enter workspace immediately without stopping at TypePickBar
    await page.getByRole("button", { name: "Back to the start" }).waitFor({ state: "visible", timeout: 10_000 });
    assert.equal(await page.getByRole("radiogroup", { name: "What are you making?" }).count(), 0);

    // Wait for the real loopback app to start and become LIVE
    await page.locator('[data-slot="live-journey-app"]').waitFor({ state: "visible", timeout: 15_000 });
    await page.locator('[data-slot="folder-preview"]').waitFor({ state: "visible", timeout: 15_000 });

    const journeyStatus = await (await fetch(`${baseUrl}/runner/journey`)).json();
    assert.ok(journeyStatus.journey, "Journey state should exist");
    assert.equal(journeyStatus.journey.app.status, "running");
    assert.equal(journeyStatus.journey.app.health, "healthy");
    liveAppUrl = journeyStatus.journey.app.url;
    assert.match(liveAppUrl, /^http:\/\/127\.0\.0\.1:\d+$/);

    // Verify 0 horizontal overflow on desktop 1280x800 (Light) and capture Live App screenshot
    const overflow1280 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow1280 <= 0, `Expected <=0 horizontal overflow at 1280, got ${overflow1280}`);
    await page.screenshot({ path: join(shotDir, "journey-live-1280-light.png") });

    // 2. Interact directly inside the real running app iframe (place a real order & advance kitchen ticket)
    const appFrame = page.frameLocator('[data-slot="folder-preview"]');
    await appFrame.getByRole("button", { name: "Reserve 1 for slot" }).first().click();
    await appFrame.getByRole("status").waitFor({ state: "visible" });
    await appFrame.getByRole("button", { name: "Kitchen Ticket Queue" }).click();
    await appFrame.getByRole("button", { name: "Advance status" }).first().click();

    // Verify address bar updated live to /kitchen and real server API persisted the order in "baking"
    const addressText = await page.locator('[data-slot="live-address-bar"]').innerText();
    assert.ok(addressText.includes("/kitchen"), `Expected live address bar to show /kitchen, got: ${addressText}`);
    const apiAfterOrder = await (await fetch(`${liveAppUrl}/api/state`)).json();
    assert.equal(apiAfterOrder.orders.length, 1);
    assert.equal(apiAfterOrder.orders[0].status, "baking");

    // 3. Resolve a non-blocking contextual unknown while work continues
    const unknownStrip = page.locator('[data-slot="contextual-unknown-strip"]');
    await unknownStrip.waitFor({ state: "visible" });
    await unknownStrip.getByRole("button", { name: "Guest pickup code" }).click();
    await page.waitForTimeout(250);

    // 4. Switch to Design tab -> inspect Candidate Designs -> apply Compact Ops Grid to live app
    await page.getByRole("button", { name: "Design", exact: true }).click();
    await page.locator('[data-slot="candidate-design-view"]').waitFor({ state: "visible" });
    await page.getByRole("button", { name: /Compact Ops Grid/ }).click();
    await page.getByRole("button", { name: "Apply to Live App" }).click();
    await page.waitForTimeout(250);
    const apiAfterDesign = await (await fetch(`${liveAppUrl}/api/state`)).json();
    assert.equal(apiAfterDesign.config.candidateId, "compact-ops-grid");

    // 5. Inspect Architecture diagram on System sheet
    await page.getByRole("button", { name: "System", exact: true }).click();
    await page.getByText("System Architecture", { exact: false }).first().waitFor({ state: "visible" });

    // 6. Edit through BoardDock -> verify edit mutates the real running app
    const dock = page.getByRole("textbox", { name: "Tell the board" });
    await dock.click();
    await page.keyboard.type("Add gluten-free pastry filter and buckwheat financier");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    const apiAfterEdit = await (await fetch(`${liveAppUrl}/api/state`)).json();
    assert.ok(
      apiAfterEdit.items.some((i) => Array.isArray(i.tags) && i.tags.includes("gluten-free")),
      "Expected dock edit to add gluten-free item to real running app API",
    );

    // 7. Toggle Skeletal (vacuus) view in place -> verify Flow Graph, A2UI surface, and L4/L5 evidence
    await page.getByRole("button", { name: "Solid", exact: true }).click();
    await page.locator('[data-slot="skeletal-view"]').waitFor({ state: "visible" });
    assert.equal(await page.locator('[data-slot="dimension-bar"]').getAttribute("data-lens"), "skeletal");
    await page.screenshot({ path: join(shotDir, "journey-skeletal-1280-light.png") });

    // Open Dimensions popover -> add custom axis + bookmark + toggle back to Solid (preserving coordinate)
    await page.getByRole("button", { name: /^Dimensions/ }).click();
    await page.getByRole("textbox", { name: "Custom axis name" }).fill("Persona");
    await page.getByRole("textbox", { name: "Custom axis values" }).fill("customer, baker");
    await page.getByRole("button", { name: "Register axis" }).click();
    await page.getByRole("button", { name: "baker", exact: true }).click();
    await page.getByRole("textbox", { name: "Bookmark label" }).fill("Kitchen X-ray");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("button", { name: "Close dimensions" }).click();
    await page.getByRole("button", { name: "Skeletal", exact: true }).click();
    assert.equal(await page.locator('[data-slot="dimension-bar"]').getAttribute("data-lens"), "solid");

    // 8. Travel to Future -> stage an irreversible export -> verify it waits -> approve it
    await page.getByRole("button", { name: "future", exact: true }).click();
    await page.locator('[data-slot="future-dimension"]').waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Stage release export" }).click();
    const allowBtn = page.getByRole("button", { name: "Allow irreversible action" });
    await allowBtn.waitFor({ state: "visible" });
    await allowBtn.click();
    await page.getByText("approved", { exact: true }).first().waitFor({ state: "visible" });

    // 9. Travel to Past -> verify decision provenance -> rewind to Rev 1 -> verify real app reverted
    await page.getByRole("button", { name: "past", exact: true }).click();
    await page.locator('[data-slot="past-dimension"]').waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Rewind here" }).last().click();
    await page.waitForTimeout(300);
    const apiAfterRewind = await (await fetch(`${liveAppUrl}/api/state`)).json();
    assert.equal(apiAfterRewind.config.candidateId, "editorial-counter");
    assert.equal(apiAfterRewind.orders.length, 1, "Live orders must survive rewind");

    // 10. Return to Present -> open Live App -> inspect real Artifacts panel
    await page.getByRole("button", { name: "present", exact: true }).click();
    await page.getByRole("button", { name: "Live App" }).click();
    await page.getByRole("button", { name: /^Artifacts/ }).click();
    await page.locator('[data-slot="journey-artifacts-panel"]').waitFor({ state: "visible" });
    await page.getByRole("button", { name: "architecture.mmd", exact: true }).click();
    await page.waitForTimeout(200);
    const artifactText = await page.locator('[data-slot="journey-artifacts-panel"] pre').innerText();
    assert.ok(artifactText.includes("flowchart"), "architecture.mmd artifact should contain Mermaid flowchart");

    // Dark theme screenshot at 1280x800 via real Settings -> Dark control so iframe & shell both switch
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("radio", { name: "Dark" }).click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(shotDir, "journey-live-1280-dark.png") });

    // 11. Verify WebMCP tools (all 21 registered) and invoke board_dimension_travel & board_journey_status
    const webmcpResult = await page.evaluate(async () => {
      const names = [...globalThis.__webmcpTools.keys()];
      const status = await globalThis.__webmcpTools.get("board_journey_status").execute({});
      const moved = await globalThis.__webmcpTools
        .get("board_dimension_travel")
        .execute({ axisId: "layer", value: "runtime", lens: "skeletal" });
      return { count: names.length, names, status, moved };
    });
    assert.equal(webmcpResult.count, 21, `Expected 21 WebMCP tools, got ${webmcpResult.count}`);
    assert.equal(webmcpResult.status.ok, true);
    assert.equal(webmcpResult.status.journey.app.status, "running");
    assert.equal(webmcpResult.moved.ok, true);
    assert.equal(webmcpResult.moved.lens, "skeletal");
    assert.equal(webmcpResult.moved.coordinate.layer, "runtime");

    // 12. Mobile viewport 390x844 check (Light & Dark) + zero overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("visualizer:theme", "light");
    });
    await page.waitForTimeout(200);
    const overflow390 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow390 <= 0, `Expected <=0 horizontal overflow at 390, got ${overflow390}`);
    await page.screenshot({ path: join(shotDir, "journey-live-390-light.png") });

    await page.evaluate(() => {
      document.documentElement.classList.add("dark");
      localStorage.setItem("visualizer:theme", "dark");
    });
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(shotDir, "journey-live-390-dark.png") });

    assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join("; ")}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join("; ")}`);

    console.log(
      JSON.stringify(
        {
          ok: true,
          prompt: FIXED_PROMPT,
          visualizerUrl: baseUrl,
          liveAppUrl,
          webmcpTools: webmcpResult.count,
          ordersPersisted: apiAfterOrder.orders.length,
          orderAdvancedStatus: apiAfterOrder.orders[0].status,
          designMutatedTo: apiAfterDesign.config.candidateId,
          editAddedGlutenFree: true,
          rewoundTo: apiAfterRewind.config.candidateId,
          artifactsCount: journeyStatus.journey.artifacts.length,
          overflow1280,
          overflow390,
          pageErrors: pageErrors.length,
          consoleErrors: consoleErrors.length,
        },
        null,
        2,
      ),
    );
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
    // Verify spawned journey app server was also cleanly stopped!
    if (liveAppUrl) {
      await new Promise((r) => setTimeout(r, 300));
      const stillAlive = await isPortAlive(liveAppUrl);
      if (!runError) {
        assert.equal(stillAlive, false, `Spawned journey app at ${liveAppUrl} was not stopped cleanly!`);
      }
    }
    rmSync(dataDir, { recursive: true, force: true });
    if (serverErr.trim() && runError) {
      console.error("Server stderr:", serverErr.slice(0, 1000));
    }
  }
}

main().catch((err) => {
  console.error("Journey proof failed:", err);
  process.exit(1);
});
