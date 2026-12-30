#!/usr/bin/env node
// [SPIKE][journey] Proof run: one prompt through the whole journey with a real SI session over ACP.
//
//   pnpm proof:journey                         # own dev server, fresh data folder, Claude over ACP
//   pnpm proof:journey -- --si grok            # another signed-in harness
//   pnpm proof:journey -- --prompt "…"         # another prompt
//
// It types one prompt and never answers a question. It then checks, with real reads: each stage shows one
// status line, the path with the current stage marked, and at most one primary action; SI's own plan, flow,
// looks and app files arrive; the runner's checks pass on the files SI wrote; the app runs inside the page;
// a change in plain words goes to SI and relaunches the same address; the views open one step away and give
// the place back; a browser agent (WebMCP) and an outside agent (MCP over stdio) read the same state and its
// next actions; 390 px has no sideways scroll; Finish commits the app. Writes a JSON report and one
// screenshot per stage. Spends nothing beyond the signed-in plan.
import { chromium } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const web = resolve(here, "..");
const repo = resolve(web, "../..");
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

/** Picked after the code was written; nothing in the runner, prompts or tests names it. */
export const PROMPT =
  flag("--prompt") ??
  "A plant swap board for our office: people post cuttings they can give away, a colleague claims one, and the giver sees who claimed what";
const CHANGE = flag("--change") ?? "Let the giver mark a cutting as handed over, and show handed-over ones greyed out";
const SI = flag("--si") ?? "claude";

const shotsDir = resolve(repo, flag("--shots") ?? "docs/spikes/img");
const reportPath = resolve(repo, flag("--report") ?? "docs/spikes/journey-claude-30.proof.json");
mkdirSync(shotsDir, { recursive: true });

const report = {
  prompt: PROMPT,
  change: CHANGE,
  si: SI,
  startedAt: new Date().toISOString(),
  machine: "mac-mini",
  steps: [],
  ok: false,
};
const t0 = performance.now();
const ms = () => Math.round(performance.now() - t0);
const MIN = 60_000;

function step(name, ok, detail = {}) {
  report.steps.push({ name, ok, atMs: ms(), ...detail });
  console.log(
    `${ok ? "PASS" : "FAIL"} ${String(ms()).padStart(7)}ms  ${name}${detail.note ? `  (${detail.note})` : ""}`,
  );
  if (!ok) throw new Error(`${name} failed: ${JSON.stringify(detail).slice(0, 1500)}`);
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

async function startServer(token) {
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
      env: {
        ...process.env,
        CI: "",
        VISUALIZER_DATA_DIR: dataDir,
        VISUALIZER_FOLDER_PICKER: "manual",
        VISUALIZER_JOURNEY_SI: SI,
        VISUALIZER_RUNNER_TOKEN: token,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const url = `http://127.0.0.1:${port}/`;
  let log = "";
  child.stdout.on("data", (c) => (log += c));
  child.stderr.on("data", (c) => (log += c));
  for (let i = 0; i < 160; i += 1) {
    try {
      if ((await fetch(url)).ok) return { url, child, dataDir, log: () => log };
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill("SIGTERM");
  throw new Error(`The dev server did not start.\n${log.slice(-1500)}`);
}

const read = (page) => page.evaluate(async () => await (await fetch("/runner/journey")).json());

async function waitFor(page, ok, timeout, label) {
  const start = Date.now();
  for (;;) {
    const r = await read(page);
    const j = r.journey;
    if (j && ok(j, r)) return r;
    if (j?.phase === "failed") throw new Error(`${label}: stopped: ${j.error}`);
    if (Date.now() - start > timeout) throw new Error(`${label} timed out at stage ${r.stage}: ${r.status}`);
    await page.waitForTimeout(400);
  }
}

/** The three things every stage must show: one status line, the path with the current stage, ≤ 1 primary. */
async function stageCheck(page, want) {
  const status = (await page.getByTestId("journey-status").innerText()).trim();
  const current = (await page.locator('[aria-label="Journey path"] [aria-current="step"]').innerText()).trim();
  const primaries = await page.locator("[data-journey-primary]").count();
  const ok = status.length > 0 && current.toLowerCase().includes(want.toLowerCase()) && primaries <= 1;
  return { ok, note: `status "${status}" · current "${current}" · primary actions ${primaries}` };
}

const shot = async (page, name) => {
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(shotsDir, `journey-stage-${name}.png`) });
  report.shots = [...(report.shots ?? []), `docs/spikes/img/journey-stage-${name}.png`];
};

/** An outside agent: the CLI's MCP server over stdio, bridged to this runner. */
async function mcpCall(url, token, calls) {
  const child = spawn(process.execPath, [resolve(repo, "packages/cli/dist/bin.js"), "start", "mcp"], {
    env: { ...process.env, VISUALIZER_RUNNER_URL: url.replace(/\/$/, ""), VISUALIZER_RUNNER_TOKEN: token },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let buf = "";
  const waiting = new Map();
  child.stdout.on("data", (c) => {
    buf += c;
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        waiting.get(msg.id)?.(msg);
      } catch {
        // not a JSON-RPC line
      }
    }
  });
  let id = 0;
  const rpc = (method, params) =>
    new Promise((res, rej) => {
      const n = ++id;
      const t = setTimeout(() => rej(new Error(`MCP ${method} timed out`)), 240_000);
      waiting.set(n, (m) => (clearTimeout(t), res(m)));
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: n, method, params })}\n`);
    });
  try {
    await rpc("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "journey-proof", version: "0" },
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
    const list = await rpc("tools/list", {});
    const out = { tools: (list.result?.tools ?? []).map((t) => t.name), results: [] };
    for (const [name, a] of calls) {
      const r = await rpc("tools/call", { name, arguments: a });
      const text = r.result?.content?.[0]?.text ?? JSON.stringify(r.error ?? r.result);
      out.results.push({ name, text });
    }
    return out;
  } finally {
    child.kill("SIGTERM");
  }
}

async function main() {
  const token = randomBytes(24).toString("hex");
  const server = await startServer(token);
  report.server = "own dev server, fresh VISUALIZER_DATA_DIR";
  const browser = await chromium.launch();
  const errors = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(String(e)));

    // 1. Start: one prompt box.
    await page.goto(server.url);
    const box = page.getByRole("textbox", { name: "Describe the idea" });
    await box.waitFor();
    step(
      "start shows one prompt box and no step-by-step instructions",
      (await page.getByRole("region", { name: "How it works" }).count()) === 0,
    );
    await box.fill(PROMPT);
    await shot(page, "1-start");
    const typedAt = ms();
    await box.press("Enter");
    await page.locator("[data-journey-phase]").waitFor({ timeout: 15_000 });

    // 2. Understanding: SI connects and restates the goal with a short plan.
    await page.waitForTimeout(1500);
    const u = await stageCheck(page, "Understand");
    step("understanding: status line, path at Understand, no more than one primary action", u.ok, { note: u.note });
    await shot(page, "2-understand-working");
    const briefed = await waitFor(page, (j) => Boolean(j.brief) && j.steps.understand === "done", 6 * MIN, "brief");
    step("SI restated the goal and made the plan", briefed.journey.steps.understand === "done", {
      note: `${ms() - typedAt} ms; "${briefed.journey.brief.goal}"; plan: ${briefed.journey.brief.plan.join(" → ")}`,
      brief: briefed.journey.brief,
      si: { agent: briefed.journey.si.agent, simulated: briefed.journey.si.simulated, state: briefed.journey.si.state },
    });
    step(
      "the SI session is real, not simulated",
      briefed.journey.si.simulated === false && briefed.journey.si.turns.length >= 1,
      {
        note: `${briefed.journey.si.agent}; ${briefed.journey.si.turns.length} turn(s); ${briefed.journey.si.tokens.total} tokens`,
      },
    );
    await page
      .getByTestId("brief")
      .first()
      .waitFor({ timeout: 10_000 })
      .catch(() => undefined);
    await shot(page, "2-understand");

    // 3. Shaping: architecture and flow grow in place; then three looks.
    const shaped = await waitFor(page, (j) => j.steps.flow === "done", 8 * MIN, "flow");
    const sh = await stageCheck(page, "Shape");
    step(
      "shaping: architecture and flow from SI appear while work continues",
      Boolean(shaped.journey.architecture && shaped.journey.flow),
      {
        note: `${ms() - typedAt} ms; ${shaped.journey.architecture.nodes.length} parts, ${shaped.journey.flow.states.length} flow states · ${sh.note}`,
        architecture: shaped.journey.architecture.nodes.map((n) => `${n.label} (${n.files.join(", ")})`),
        flow: shaped.journey.flow.states.map((s) => s.label),
      },
    );
    await shot(page, "3-shape");
    const looked = await waitFor(page, (j) => j.steps.designs === "done", 6 * MIN, "designs");
    step("SI proposed three looks and picked one", looked.journey.designs?.length === 3, {
      note: looked.journey.designs
        .map((d) => `${d.name}${d.id === looked.journey.siDesign ? " (SI's pick)" : ""}`)
        .join(", "),
      designs: looked.journey.designs.map((d) => ({ id: d.id, name: d.name, mood: d.mood })),
    });

    // 4. Building: SI writes the files; the path shows Build.
    await waitFor(page, (j) => j.writes.length >= 1 || j.steps.check !== "pending", 10 * MIN, "first write");
    await page.waitForTimeout(2500);
    const b = await stageCheck(page, "Build");
    step("building: SI's file writes show in place, path at Build", b.ok, { note: b.note });
    await shot(page, "4-build");

    // 5. Running: checks pass on the files SI wrote; the app runs inside the page.
    const live = await waitFor(page, (j) => Boolean(j.approval && j.app), 15 * MIN, "first build");
    const lj = live.journey;
    step("the app SI wrote passes the runner's checks and runs", lj.check.ok && lj.check.passed >= 3, {
      note: `${ms() - typedAt} ms from Enter; ${lj.check.passed} tests pass; ${lj.files.length} files; ${lj.attempt} fix round(s)`,
      files: lj.files,
      made: lj.made,
    });
    const r = await stageCheck(page, "Run");
    const actions = live.actions.map((a) => `${a.id}${a.primary ? "*" : ""}`);
    step(
      "running: one primary action (Finish), one way to change it",
      r.ok &&
        live.actions.filter((a) => a.primary).length === 1 &&
        actions.includes("finish*") &&
        actions.includes("change"),
      {
        note: `${r.note} · actions ${actions.join(", ")}`,
      },
    );
    const frame = page.frameLocator('iframe[title="The running app"]');
    const h1 = (await frame.locator("h1").first().innerText({ timeout: 15_000 })).trim();
    step("the live app shows inside the journey", h1.length > 0, { note: `h1 "${h1}"` });
    await shot(page, "5-run");

    // 6. Change it in plain words: SI edits, checks rerun, the same address relaunches.
    const before = lj;
    await page.getByRole("textbox", { name: "What should change?" }).fill(CHANGE);
    await page.getByRole("button", { name: "Change it" }).click();
    await page.waitForTimeout(2000);
    await shot(page, "6-changing");
    const changed = await waitFor(
      page,
      (j) => j.revisions.length > before.revisions.length && Boolean(j.approval) && !j.change,
      15 * MIN,
      "change",
    );
    const cj = changed.journey;
    step(
      "a change in plain words goes to SI and relaunches the same address",
      cj.check.ok && cj.app.url === before.app.url && cj.app.restarts > before.app.restarts,
      {
        note: `changed: ${cj.revisions.at(-1).changed.join(", ")}; ${cj.check.passed} tests pass`,
      },
    );
    await shot(page, "6-changed");

    // 7. Views stay one step away and give the place back.
    await page.getByRole("button", { name: "More views" }).click();
    await page.keyboard.press("2");
    await page.getByRole("list", { name: "Decisions, oldest first" }).waitFor({ timeout: 5_000 });
    const lanes = await page
      .locator("[data-lane]")
      .evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("data-lane")))]);
    step("views open one step away: decisions show which layer made each", lanes.includes("si"), {
      note: `layers: ${lanes.join(", ")}`,
    });
    await shot(page, "7-views");
    await page.keyboard.press("Escape");
    const back = await stageCheck(page, "Run");
    step("returning from the views keeps the journey in place", back.ok, { note: back.note });

    // 8. A browser agent through WebMCP, an outside agent through MCP.
    const viaWebMcp = await page.evaluate(async () => {
      const ctx = document.modelContext ?? navigator.modelContext;
      const all = await ctx.getTools();
      const state = all.find((t) => t.name === "board_journey_state");
      const got = state ? await ctx.executeTool(state, {}) : null;
      return {
        names: all.map((t) => t.name).filter((n) => n.startsWith("board_journey")),
        state: JSON.stringify(got).slice(0, 3000),
      };
    });
    step(
      "WebMCP: a browser agent reads the stage and the next actions",
      ["board_journey_state", "board_journey_start", "board_journey_act", "board_journey_travel"].every((n) =>
        viaWebMcp.names.includes(n),
      ) &&
        /finish/.test(viaWebMcp.state) &&
        /run/.test(viaWebMcp.state),
      { note: `${viaWebMcp.names.join(", ")} · ${viaWebMcp.state.slice(0, 160)}` },
    );
    const mcp = await mcpCall(server.url, token, [
      ["journey_state", {}],
      ["journey_act", { action: "ask", input: "In one sentence, what does this app do?" }],
    ]);
    const stateText = mcp.results[0]?.text ?? "";
    step(
      "MCP: an outside agent reads the same journey and its next actions",
      mcp.tools.includes("journey_act") && /"stage":\s*"run"/.test(stateText),
      {
        note: `${mcp.tools.filter((t) => t.startsWith("journey")).join(", ")}`,
      },
    );
    const answer = mcp.results[1]?.text ?? "";
    step("MCP journey_act ask: SI answers through the same session", /"ok":\s*true/.test(answer), {
      note: answer.slice(0, 240),
    });

    // 9. 390 px: same journey, no sideways scroll.
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await phone.goto(server.url);
    await phone.locator("[data-journey-phase]").waitFor({ timeout: 10_000 });
    await phone.waitForTimeout(800);
    const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const pr = await stageCheck(phone, "Run");
    step("390 px: the journey reopens in place with no horizontal overflow", overflow <= 0 && pr.ok, {
      note: `overflow ${overflow}px · ${pr.note}`,
    });
    await shot(phone, "8-run-390");
    await phone.close();

    // 10. Finish: the person's one primary action saves the app as a commit in its own folder.
    await page.getByRole("button", { name: "Finish" }).click();
    const done = await waitFor(page, (j) => Boolean(j.shipped), 2 * MIN, "finish");
    const log = execFileSync("git", ["log", "--oneline"], { cwd: done.journey.folder, encoding: "utf8" }).trim();
    step("Finish commits the app SI wrote", log.startsWith(done.journey.shipped.commit), { note: log.split("\n")[0] });
    await page
      .getByTestId("finished")
      .waitFor({ timeout: 5_000 })
      .catch(() => undefined);
    await shot(page, "9-finished");

    const fj = done.journey;
    report.finished = {
      commit: fj.shipped.commit,
      files: fj.files,
      revisions: fj.revisions.map((x) => ({ rev: x.rev, cause: x.cause, changed: x.changed })),
      decisions: fj.decisions.map((d) => ({ step: d.step, title: d.title, lane: d.lane, verdict: d.verdict })),
      check: { passed: fj.check.passed, failed: fj.check.failed, ms: fj.check.ms },
      made: fj.made,
      risks: fj.risks,
      sandbox: fj.sandbox,
      si: {
        agent: fj.si.agent,
        simulated: fj.si.simulated,
        mcp: fj.si.mcp,
        tokens: fj.si.tokens,
        turns: fj.si.turns.map((t) => ({ step: t.step, ok: t.ok, ms: t.ms, tokens: t.tokens, tools: t.tools })),
      },
    };
    step("no page errors during the run", errors.length === 0, { note: errors.slice(0, 3).join(" | ") || "none" });
    await page.evaluate(() => fetch("/runner/journey/stop", { method: "POST" }));
    report.ok = true;
  } finally {
    report.totalMs = ms();
    // Keep machine paths out of a committed report.
    const text = JSON.stringify(report, null, 2)
      .replace(/"\/[^"]*\/journeys\/([^"/]+)\/app"/g, '"<data dir>/journeys/$1/app"')
      .replace(/\/(?:Users|home|private|var|tmp)\/[^\s"']*/g, "<path>");
    writeFileSync(reportPath, `${text}\n`);
    if (!report.ok) writeFileSync(join(tmpdir(), "journey-proof-server.log"), server.log());
    await browser.close();
    server.child.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 800));
  }
}

main().then(
  () => console.log(`\nJourney proof passed in ${report.totalMs} ms.`),
  (error) => {
    console.error(`\nJourney proof stopped: ${error.message}`);
    process.exitCode = 1;
  },
);
