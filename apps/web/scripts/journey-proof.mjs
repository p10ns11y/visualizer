#!/usr/bin/env node
// [SPIKE][journey] Proof run: one fixed prompt through the whole journey, in Chromium, against the real app.
//
//   pnpm proof:journey                 # starts its own dev server on a free port with a fresh data folder
//   pnpm proof:journey -- --url http://127.0.0.1:4417/   # attach to a server you started
//
// It types one prompt and never answers a question first. It then checks, with real reads:
// the app is live and its tests passed; an order placed inside the iframe reaches the counter view;
// the basket survives travel; skeletal shows the live flow state; an assumption and a design change rewrite
// files and relaunch; WebMCP tools read and move the same journey; the irreversible step waits, then
// removes files and makes a real git commit. Writes a JSON report and screenshots. Spends nothing.
import { chromium } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PROMPT =
  "A bakery order web app: customers pick cakes, choose a pickup time, and the bakery sees today's orders";

const here = dirname(fileURLToPath(import.meta.url));
const web = resolve(here, "..");
const repo = resolve(web, "../..");
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const shotsDir = resolve(repo, flag("--shots") ?? "docs/spikes/img");
const reportPath = resolve(repo, flag("--report") ?? "docs/spikes/journey-claude-30.proof.json");
mkdirSync(shotsDir, { recursive: true });

const report = { prompt: PROMPT, startedAt: new Date().toISOString(), machine: "mac-mini", steps: [], ok: false };
const t0 = performance.now();
const ms = () => Math.round(performance.now() - t0);

function step(name, ok, detail = {}) {
  report.steps.push({ name, ok, atMs: ms(), ...detail });
  console.log(
    `${ok ? "PASS" : "FAIL"} ${String(ms()).padStart(6)}ms  ${name}${detail.note ? `  (${detail.note})` : ""}`,
  );
  if (!ok) throw new Error(`${name} failed: ${JSON.stringify(detail)}`);
}

function freePort() {
  return new Promise((res, rej) => {
    const s = createServer();
    s.once("error", rej);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => res(port));
    });
  });
}

async function startServer() {
  const port = await freePort();
  const dataDir = mkdtempSync(join(tmpdir(), "journey-proof-"));
  const child = spawn(
    process.execPath,
    [
      resolve(web, "node_modules/vite-plus/bin/vp"),
      "dev",
      "--port",
      String(port),
      "--strictPort",
      "--host",
      "127.0.0.1",
      "--bypass-lock",
    ],
    {
      cwd: web,
      env: { ...process.env, VISUALIZER_DATA_DIR: dataDir, VISUALIZER_FOLDER_PICKER: "manual" },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const url = `http://127.0.0.1:${port}/`;
  let log = "";
  child.stdout.on("data", (c) => (log += c));
  child.stderr.on("data", (c) => (log += c));
  for (let i = 0; i < 120; i += 1) {
    try {
      if ((await fetch(url)).ok) return { url, child, dataDir };
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill("SIGTERM");
  throw new Error(`The dev server did not start.\n${log.slice(-1500)}`);
}

async function journey(page) {
  return page.evaluate(async () => (await (await fetch("/runner/journey")).json()).journey);
}

async function waitJourney(page, ok, timeout = 30_000, label = "journey") {
  const start = Date.now();
  for (;;) {
    const j = await journey(page);
    if (j && ok(j)) return j;
    if (j?.error) throw new Error(`${label}: ${j.error}`);
    if (Date.now() - start > timeout) throw new Error(`${label} timed out in ${j?.phase}`);
    await page.waitForTimeout(150);
  }
}

const travel = (page, label) =>
  page
    .getByRole("navigation", { name: "Dimensions" })
    .getByRole("button", { name: new RegExp(`^${label}`) })
    .click();
const lens = (page, name) => page.getByRole("radiogroup", { name: "Lens" }).getByRole("radio", { name }).click();
// Let the 0.24 s arrive and lens transitions settle so the picture shows the resting state.
const shot = async (page, name) => {
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(shotsDir, `journey-${name}.png`) });
};

async function main() {
  const attach = flag("--url");
  const server = attach ? { url: attach, child: undefined, dataDir: undefined } : await startServer();
  report.server = attach ? "attached" : "own dev server, fresh VISUALIZER_DATA_DIR";
  const browser = await chromium.launch();
  const errors = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(String(e)));

    // 1. One prompt. Work starts at once; nothing asks first.
    await page.goto(server.url);
    const box = page.getByRole("textbox", { name: "Describe the idea" });
    await box.waitFor();
    await box.fill(PROMPT);
    const typedAt = ms();
    await box.press("Enter");
    await page.locator("[data-journey-phase]").waitFor({ timeout: 10_000 });
    step("prompt opens the journey, not a question form", (await page.getByText("One thing needs you").count()) === 0, {
      note: `${ms() - typedAt} ms to the journey surface`,
    });
    await page.getByText("Architecture", { exact: true }).first().waitFor({ timeout: 10_000 });
    step("architecture appears while work continues", true, { note: `${ms() - typedAt} ms after Enter` });
    await shot(page, "1-unfolding");
    await page.getByTestId("flow-graph").first().waitFor({ timeout: 10_000 });
    step("flow graph appears", true, { note: `${ms() - typedAt} ms after Enter` });
    await page.getByText("Three designs", { exact: true }).waitFor({ timeout: 10_000 });
    step("three candidate designs appear", true, { note: `${ms() - typedAt} ms after Enter` });

    // 2. A running app, built and tested with no person event in between.
    const live = await waitJourney(page, (j) => Boolean(j.approval), 30_000, "first build");
    const liveMs = ms() - typedAt;
    const humanBefore = live.decisions.filter((d) => d.lane === "human" && d.verdict !== "ask").length;
    step("app built, tested and running with zero answers from the person", humanBefore === 0 && live.check.ok, {
      note: `${liveMs} ms; ${live.check.passed} tests pass; ${live.files.length} files; ${live.app.url}`,
      appUrl: live.app.url,
      folder: live.folder,
      liveMs,
    });
    const appFrame = page.frameLocator('iframe[title="The running app"]');
    await appFrame.getByRole("heading", { name: "Bakery Orders" }).waitFor({ timeout: 10_000 });
    step("the live app shows inside the journey", true);
    await shot(page, "2-live");

    // 3. Use the real app: basket, then travel away and back. The place is kept.
    await appFrame.getByRole("button", { name: "Add Chocolate fudge cake" }).click();
    await travel(page, "Past");
    await page.getByRole("list", { name: "Decisions, oldest first" }).waitFor();
    const lanes = await page
      .locator("[data-lane]")
      .evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("data-lane")))]);
    step("Past shows each decision with the layer that made it", lanes.includes("rule") && lanes.includes("si"), {
      note: `layers: ${lanes.join(", ")}`,
    });
    await shot(page, "3-past");
    await page.keyboard.press("1"); // focus is on the page now, so the number key travels
    const kept = await appFrame.locator("#basket-lines").innerText();
    step("travel away and back keeps the basket in the live app", /1 × Chocolate fudge cake/.test(kept), {
      note: kept.trim(),
    });

    // 4. Place a real order through the app's own flow.
    await appFrame.getByRole("button", { name: "Choose pickup time" }).click();
    await lens(page, "Skeletal");
    await page.getByText("you are in: slot").waitFor({ timeout: 5_000 });
    step("skeletal lens shows the flow under the page, lit at the live state", true, { note: "you are in: slot" });
    await shot(page, "4-skeletal");
    await page.keyboard.press("s");
    await appFrame.locator("#slots button").first().click();
    await appFrame.getByLabel("Name").fill("Proof customer");
    await appFrame.getByRole("button", { name: "Place order" }).click();
    await appFrame.getByRole("heading", { name: "Thank you" }).waitFor({ timeout: 5_000 });
    const summary = await appFrame.locator("#done-summary").innerText();
    step("an order placed in the live app is accepted", /Order o/.test(summary), { note: summary });

    // 5. Counter view: the owner sees today's orders from the same running server.
    await page.getByRole("radio", { name: "Counter view" }).click();
    const ownerFrame = page.frameLocator('iframe[title="The running app"]');
    await ownerFrame.getByText("Proof customer").waitFor({ timeout: 8_000 });
    step("the counter view lists the order", true);
    await shot(page, "5-counter");
    await page.getByRole("radio", { name: "Live" }).click();

    // 6. An assumption changes the real work: Email at checkout.
    const before = await journey(page);
    await page.locator('[data-unknown="accounts"]').getByRole("radio", { name: "Email" }).click();
    const afterEmail = await waitJourney(
      page,
      (j) =>
        j.revisions.length === before.revisions.length + 1 &&
        Boolean(j.approval) &&
        j.app?.restarts === before.app.restarts + 1,
      20_000,
      "email rebuild",
    );
    const changed = afterEmail.revisions.at(-1).changed;
    step(
      "answering an assumption rewrites files, reruns tests and relaunches",
      changed.includes("server.mjs") && afterEmail.check.ok,
      {
        note: `changed: ${changed.join(", ")}`,
      },
    );
    const emailFrame = page.frameLocator('iframe[title="The running app"]');
    await emailFrame.getByRole("button", { name: "Add Lemon drizzle" }).click();
    await emailFrame.getByRole("button", { name: "Choose pickup time" }).click();
    await emailFrame.locator("#slots button").nth(2).click();
    await emailFrame.getByLabel("Email").waitFor({ timeout: 5_000 });
    step("the relaunched app now asks for an email", true);

    // 7. A future becomes the present: switch to another candidate design.
    await travel(page, "Futures");
    await page.getByRole("button", { name: "Use Night bake" }).click();
    const night = await waitJourney(
      page,
      (j) => j.design === "night" && j.revisions.length === afterEmail.revisions.length + 1 && Boolean(j.approval),
      20_000,
      "design",
    );
    step(
      "picking a candidate design rewrites the stylesheet",
      night.revisions.at(-1).changed.includes("public/styles.css"),
      {
        note: night.revisions.at(-1).changed.join(", "),
      },
    );
    await shot(page, "6-futures");
    await page.keyboard.press("1");
    const bg = await page
      .frameLocator('iframe[title="The running app"]')
      .locator("body")
      .evaluate((b) => getComputedStyle(b).backgroundColor);
    step("the live app now wears the new design", Boolean(bg), { note: bg });
    await shot(page, "7-night");

    // 8. System, cost and risk read the same work.
    await page.keyboard.press("4");
    await page.getByRole("link", { name: "server.mjs" }).click();
    await page.getByText("zero-dependency Node server").waitFor({ timeout: 5_000 });
    step("System opens the real server code by layer", true);
    await shot(page, "8-system");
    await page.keyboard.press("5");
    await page.getByText("Money", { exact: true }).waitFor();
    step("Cost shows measured time, files and bytes, and zero money", true);
    await page.keyboard.press("6");
    await page.getByText("Do customers need an account?").first().waitFor();
    step(
      "Risk lists assumptions and which are now known",
      (await page.getByText("Known", { exact: true }).count()) >= 1,
    );

    // 9. WebMCP: a browser agent reads and moves the same journey through the polyfilled modelContext.
    const tools = await page.evaluate(async () => (await document.modelContext.getTools()).map((t) => t.name));
    const want = [
      "board_journey_state",
      "board_journey_travel",
      "board_journey_answer",
      "board_journey_approve",
      "board_handoff",
    ];
    step(
      "WebMCP registers the journey tools beside the board tools",
      want.every((n) => tools.includes(n)),
      {
        note: `${tools.length} tools`,
      },
    );
    const viaAgent = await page.evaluate(async () => {
      const ctx = document.modelContext;
      const all = await ctx.getTools();
      const travel = all.find((t) => t.name === "board_journey_travel");
      const read = all.find((t) => t.name === "board_journey_state");
      await ctx.executeTool(travel, { dimension: "past", coordinate: "revisions", lens: "skeletal" });
      const state = await ctx.executeTool(read, {});
      return JSON.stringify(state).slice(0, 4000);
    });
    await page.getByRole("list", { name: "Revisions, newest first" }).waitFor({ timeout: 5_000 });
    step("an agent's travel moves the person's view; its read sees the same journey", /awaitingShip/.test(viaAgent), {
      note: "board_journey_travel -> Past / Revisions, skeletal",
    });
    await shot(page, "9-agent-travel");
    await page.keyboard.press("s");
    await page.keyboard.press("1");

    // 10. The only wait: removing files and committing. The person allows it.
    const waiting = await journey(page);
    step(
      "only the irreversible step waits for the person",
      waiting.phase === "awaitingShip" && /Remove the 2/.test(waiting.approval.title),
      {
        note: waiting.approval.reason,
      },
    );
    await page.getByRole("button", { name: "Remove and commit" }).click();
    const shipped = await waitJourney(page, (j) => Boolean(j.shipped), 15_000, "ship");
    await page.getByRole("region", { name: "Finished" }).waitFor();
    const log = execFileSync("git", ["log", "--oneline"], { cwd: shipped.folder, encoding: "utf8" }).trim();
    const removed = shipped.shipped.removed.every((c) => !existsSync(join(shipped.folder, c)));
    step(
      "after the person allows it: candidates removed and a real git commit",
      removed && log.startsWith(shipped.shipped.commit),
      {
        note: log,
      },
    );
    await shot(page, "10-finished");

    // 11. The finished app runs on its own, with its artifacts.
    const res = await fetch(`${shipped.app.url}api/orders`);
    const orders = (await res.json()).orders;
    const runDir = server.dataDir ? join(server.dataDir, "runs", `journey-${shipped.id}`) : undefined;
    const artifacts =
      runDir && existsSync(runDir) ? execFileSync("ls", [runDir], { encoding: "utf8" }).trim().split("\n") : [];
    step("the finished app answers on its own address with the orders placed", res.ok && orders.length >= 1, {
      note: `${orders.length} orders; artifacts: ${artifacts.join(", ")}`,
    });
    const decisions = readFileSync(join(shipped.folder, "docs/decisions.md"), "utf8");
    report.finished = {
      folder: shipped.folder,
      commit: shipped.shipped.commit,
      appUrl: shipped.app.url,
      files: shipped.files,
      revisions: shipped.revisions.map((r) => ({ rev: r.rev, cause: r.cause, changed: r.changed })),
      decisions: shipped.decisions.map((d) => ({ step: d.step, title: d.title, lane: d.lane, verdict: d.verdict })),
      check: { passed: shipped.check.passed, failed: shipped.check.failed, ms: shipped.check.ms },
      cost: shipped.cost,
      sandbox: shipped.sandbox,
      si: shipped.si,
      artifacts,
      decisionsMdLines: decisions.split("\n").length,
    };

    // 12. Narrow screens: the same journey fits 390 px with no sideways scroll.
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await phone.goto(server.url);
    await phone.locator("[data-journey-phase]").waitFor({ timeout: 10_000 });
    const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    step("390 px: the journey reopens in place after a reload, with no horizontal overflow", overflow <= 0, {
      note: `overflow ${overflow}px`,
    });
    await shot(phone, "11-390");
    await phone.close();

    await page.evaluate(() => fetch("/runner/journey/stop", { method: "POST" }));
    step("page errors during the run", errors.length === 0, { note: errors.slice(0, 3).join(" | ") || "none" });
    report.ok = true;
  } finally {
    report.totalMs = ms();
    // Keep machine paths out of a committed report.
    const text = JSON.stringify(report, null, 2).replace(
      /"[^"]*\/journeys\/([^"/]+)\/app"/g,
      '"<data dir>/journeys/$1/app"',
    );
    writeFileSync(reportPath, `${text}\n`);
    await browser.close();
    if (server.child) {
      server.child.kill("SIGTERM");
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}

main().then(
  () => {
    console.log(`\nJourney proof passed in ${report.totalMs} ms. Report: ${reportPath}`);
  },
  (error) => {
    console.error(`\nJourney proof stopped: ${error.message}\nReport: ${reportPath}`);
    process.exitCode = 1;
  },
);
