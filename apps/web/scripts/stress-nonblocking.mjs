#!/usr/bin/env node
// [SPIKE] Stress run for the non-blocking flow: CLS, interactive overlaps, WebMCP tools, transitions,
// and person clicks from prompt to "ready to hand off". Run from apps/web against a running server:
//   node scripts/stress-nonblocking.mjs http://127.0.0.1:4461 out.json
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const BASE = process.argv[2] ?? "http://127.0.0.1:4461";
const OUT = process.argv[3];
const PROMPT = process.env.STRESS_PROMPT ?? "A bakery order web app for a small shop";
const VIEWPORTS = [
  [1280, 800],
  [1024, 768],
  [390, 844],
  [360, 800],
  [320, 568],
];

const INIT = () => {
  window.__stage = "initial-load";
  window.__cls = { total: 0, byStage: {} };
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.hadRecentInput) continue;
      window.__cls.total += e.value;
      if (e.value > 0.005) {
        (window.__cls.top ??= []).push({
          stage: window.__stage,
          value: Math.round(e.value * 10000) / 10000,
          sources: (e.sources ?? []).map((s) => {
            const n = s.node;
            if (!n || n.nodeType !== 1) return String(n?.nodeName ?? "?");
            return `${n.tagName.toLowerCase()}${n.getAttribute("data-name") ? `[data-name=${n.getAttribute("data-name")}]` : ""}${n.getAttribute("aria-label") ? `[${n.getAttribute("aria-label")}]` : ""}.${String(n.className).slice(0, 60)}`;
          }),
        });
      }
      window.__cls.byStage[window.__stage] = (window.__cls.byStage[window.__stage] ?? 0) + e.value;
    }
  }).observe({ type: "layout-shift", buffered: true });
  window.__long = [];
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__long.push(e.duration);
  }).observe({ type: "longtask", buffered: true });
};

// Two counts. "raw" uses each control's full box, like the earlier stress harness. "seen" first clips every box by
// its scrolling and overflow-hidden ancestors and skips inert or aria-hidden controls: the overlaps a person can
// actually see and hit. Content scrolled under a panel footer is clipped, not overlapping.
function overlaps(page, stage, viewport) {
  return page.evaluate(
    ({ stage, viewport }) => {
      const sel =
        'button, a[href], input:not([type="hidden"]), textarea, select, [role="radio"], [role="tab"], [role="menuitem"]';
      const box = (r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
      const cut = (a, b) => ({
        l: Math.max(a.l, b.l),
        t: Math.max(a.t, b.t),
        r: Math.min(a.r, b.r),
        b: Math.min(a.b, b.b),
      });
      const seenBox = (el) => {
        let rect = cut(box(el.getBoundingClientRect()), { l: 0, t: 0, r: innerWidth, b: innerHeight });
        for (let p = el.parentElement; p; p = p.parentElement) {
          if (p.inert || p.getAttribute("aria-hidden") === "true") return null;
          const cs = getComputedStyle(p);
          if (cs.overflowX !== "visible" || cs.overflowY !== "visible")
            rect = cut(rect, box(p.getBoundingClientRect()));
          if (rect.r - rect.l < 2 || rect.b - rect.t < 2) return null;
        }
        return rect;
      };
      const els = [...document.querySelectorAll(sel)].filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return false;
        if (r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) return false;
        const cs = getComputedStyle(el);
        return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
      });
      const label = (el) =>
        `<${el.tagName.toLowerCase()}>[${(el.getAttribute("aria-label") || el.textContent || el.getAttribute("data-name") || "").trim().slice(0, 40)}]`;
      const raw = [];
      const seen = [];
      const seenOf = new Map(els.map((el) => [el, el.inert ? null : seenBox(el)]));
      for (let i = 0; i < els.length; i++) {
        for (let j = i + 1; j < els.length; j++) {
          const a = els[i];
          const b = els[j];
          if (a.contains(b) || b.contains(a)) continue;
          const ra = box(a.getBoundingClientRect());
          const rb = box(b.getBoundingClientRect());
          const o = cut(ra, rb);
          if (o.r - o.l >= 2 && o.b - o.t >= 2) {
            raw.push({
              kind: "interactive-overlap",
              stage,
              viewport,
              detail: `${label(a)} overlaps ${label(b)} by ${Math.round(o.r - o.l)}x${Math.round(o.b - o.t)}px`,
            });
          }
          const sa = seenOf.get(a);
          const sb = seenOf.get(b);
          if (!sa || !sb) continue;
          const so = cut(sa, sb);
          if (so.r - so.l >= 2 && so.b - so.t >= 2) {
            seen.push({
              kind: "seen-overlap",
              stage,
              viewport,
              detail: `${label(a)} overlaps ${label(b)} by ${Math.round(so.r - so.l)}x${Math.round(so.b - so.t)}px`,
            });
          }
        }
      }
      const overflow = document.documentElement.scrollWidth > innerWidth + 1;
      return { violations: raw, seen, overflow };
    },
    { stage, viewport },
  );
}

const stage = (page, name) => page.evaluate((n) => (window.__stage = n), name);
const now = () => performance.now();

async function tools(page) {
  return page.evaluate(async () => {
    const ctx = document.modelContext;
    if (!ctx?.getTools) return [];
    return (await ctx.getTools()).map((t) => ({
      name: t.name,
      consequential: Boolean(t.annotations?.consequentialHint),
    }));
  });
}

async function mcp(page, name, input = {}) {
  const timeout = new Promise((resolve) => setTimeout(() => resolve({ ok: false, error: `timeout ${name}` }), 8_000));
  return Promise.race([timeout, mcpRaw(page, name, input)]);
}

async function mcpRaw(page, name, input) {
  return page.evaluate(
    async ({ name, input }) => {
      const ctx = document.modelContext;
      const tool = (await ctx.getTools()).find((t) => t.name === name);
      if (!tool) return { ok: false, error: `no tool ${name}` };
      const raw = await ctx.executeTool(tool, input);
      try {
        if (typeof raw === "string") return JSON.parse(raw);
        const text = raw?.content?.[0]?.text;
        return text ? JSON.parse(text) : raw;
      } catch {
        return raw;
      }
    },
    { name, input },
  );
}

async function flowOf(page) {
  const r = await mcp(page, "board_handoff");
  return r?.handoff ? { open: r.open ?? r.handoff.open ?? [], flow: r.flow } : r;
}

async function withYes(page, call) {
  const pending = call();
  const yes = page.getByRole("button", { name: "Yes", exact: true });
  if (
    await yes
      .waitFor({ timeout: 2_000 })
      .then(() => true)
      .catch(() => false)
  )
    await yes.click({ timeout: 2_000 }).catch(() => undefined);
  return pending;
}

/** The runner store keeps the last session across loads, so each viewport first clears back to the start. */
async function toStart(page) {
  const start = page.getByRole("textbox", { name: "Describe the idea" });
  for (let i = 0; i < 3; i++) {
    if (await start.isVisible().catch(() => false)) return true;
    const no = page.getByRole("button", { name: "No", exact: true });
    if (await no.isVisible().catch(() => false)) await no.click({ timeout: 2_000 }).catch(() => undefined);
    const home = page.locator("header button", { hasText: /^Start$/ });
    if (await home.isVisible().catch(() => false)) {
      await home.click({ timeout: 2_000 }).catch(() => undefined);
      await page.waitForTimeout(600);
      if (await start.isVisible().catch(() => false)) return true;
    }
    await mcp(page, "board_review");
    await withYes(page, () => mcp(page, "board_hand_off"));
    const clear = page.getByRole("button", { name: "Clear session" });
    if (await clear.isVisible().catch(() => false)) await clear.click();
    else await withYes(page, () => mcp(page, "board_reset"));
    await page.waitForTimeout(800);
  }
  return start.isVisible().catch(() => false);
}

const isReviewing = (questions) =>
  questions
    .getByRole("button", { name: "Hand off", exact: true })
    .isVisible()
    .catch(() => false);

const report = {
  baseUrl: BASE,
  prompt: PROMPT,
  timestamp: new Date().toISOString(),
  transitions: { samples: [] },
  promptToQuestionsMs: [],
  clicksToReady: [],
  cls: { byViewport: {} },
  longTasks: [],
  geometry: { violations: [], seen: [], horizontalOverflow: [] },
  webmcp: {},
  consent: {},
  errors: [],
};

const browser = await chromium.launch();
for (const [w, h] of VIEWPORTS) {
  const vp = String(w);
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => report.errors.push(`${vp}: ${e.message}`));
  await page.addInitScript(INIT);
  await page.goto(BASE);
  await page
    .waitForFunction(() => Boolean(document.modelContext?.getTools), null, { timeout: 15_000 })
    .catch(() => undefined);
  await page.waitForTimeout(800);
  if (!(await toStart(page))) {
    report.errors.push(`${vp}: could not clear back to the start screen`);
    await ctx.close();
    continue;
  }
  await page.evaluate(() => (window.__cls = { total: 0, byStage: {} }));
  const box = page.getByRole("textbox", { name: "Describe the idea" });
  await box.waitFor();
  await page.waitForTimeout(400);
  const geo = async (name) => {
    const g = await overlaps(page, name, vp);
    report.geometry.violations.push(...g.violations);
    report.geometry.seen.push(...g.seen);
    if (g.overflow) report.geometry.horizontalOverflow.push(`${name}@${vp}`);
  };
  await geo("start");

  // Prompt → questions.
  await stage(page, "prompt");
  await box.fill(PROMPT);
  let t = now();
  await box.press("Enter");
  const typeCard = page.getByRole("radio", { name: /Web app/ }).first();
  const questions = page.locator('aside[aria-label="Questions"]');
  let clicks = 1;
  const companionTab = page.getByRole("button", { name: "Questions", exact: true });
  const which = await Promise.race([
    questions.waitFor({ timeout: 15_000 }).then(() => "questions"),
    typeCard.waitFor({ timeout: 15_000 }).then(() => "pick"),
    // The narrow companion has a Questions tab; on desktop the bar's Questions toggle must not be raced.
    ...(w < 720 ? [companionTab.waitFor({ timeout: 15_000 }).then(() => "board")] : []),
  ]).catch(() => "none");
  if (which === "pick") {
    await typeCard.click();
    clicks += 1;
    await Promise.race([
      questions.waitFor({ timeout: 4_000 }),
      ...(w < 720 ? [companionTab.waitFor({ timeout: 4_000 })] : []),
    ]).catch(() => undefined);
  }
  if (w < 720 && !(await questions.isVisible().catch(() => false))) {
    const tab = page.getByRole("button", { name: "Questions", exact: true });
    if (await tab.isVisible().catch(() => false)) {
      await tab.click();
      clicks += 1;
      await questions.waitFor({ timeout: 4_000 }).catch(() => undefined);
    }
  }
  report.promptToQuestionsMs.push({ viewport: vp, ms: Math.round(now() - t), path: which });
  // The Enter that sends the prompt must not also land in the board dock as a note.
  if (
    await page
      .getByText(/^Note added to/)
      .isVisible()
      .catch(() => false)
  )
    report.errors.push(`${vp}: prompt Enter leaked into the board dock`);
  await page.waitForTimeout(400);
  await stage(page, "composing");
  await geo("composing");

  // Person policy: Review; while something is open, go back and answer the first open card.
  for (let guard = 0; guard < 8; guard++) {
    const review = questions.getByRole("button", { name: "Review", exact: true });
    if (!(await review.isVisible().catch(() => false))) break;
    await review.click();
    clicks += 1;
    await page.waitForTimeout(150);
    const ready = await questions
      .getByText("Ready to hand off")
      .isVisible()
      .catch(() => false);
    if (ready) break;
    await questions.getByRole("button", { name: "Back", exact: true }).click();
    clicks += 1;
    await page.waitForTimeout(150);
    const unknown = questions.locator('[data-card-state="unknown"] [role="radio"]').first();
    const radio = (await unknown.isVisible().catch(() => false))
      ? unknown
      : questions.locator('[role="radio"]:not([data-checked])').first();
    if (await radio.isVisible().catch(() => false)) {
      await radio.click();
      clicks += 1;
    }
    await page.waitForTimeout(150);
  }
  report.clicksToReady.push({ viewport: vp, clicks });
  await stage(page, "reviewing");
  await geo("reviewing");

  // WebMCP: tools, agent suggestion, consent, transitions.
  const names = await tools(page);
  report.webmcp[vp] = names;
  await stage(page, "composing(mcp)");
  await mcp(page, "board_edit");
  await page.waitForTimeout(200);
  await mcp(page, "board_answer", { id: "who", choice: "public" });
  await page.waitForTimeout(200);
  // Consent: the agent asks to confirm its own suggestion; only a person may say yes.
  const pending = mcp(page, "board_confirm", { card: "who" });
  const yes = page.getByRole("button", { name: "Yes", exact: true });
  const asked = await yes
    .waitFor({ timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  await page.waitForTimeout(250);
  await geo("confirm-open");
  if (asked) await yes.click();
  const confirmed = await pending;
  report.consent[vp] = { askedPerson: asked, result: confirmed?.ok ?? confirmed };
  // Refusal path: an agent hand-off with "No" must not hand off.
  await mcp(page, "board_review");
  const pendingHand = mcp(page, "board_hand_off");
  const no = page.getByRole("button", { name: "No", exact: true });
  const askedHand = await no
    .waitFor({ timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  if (askedHand) await no.click();
  const refused = await pendingHand;
  const after = await flowOf(page);
  report.consent[`${vp}-handoff-refused`] = {
    askedPerson: askedHand,
    result: refused?.ok ?? refused,
    stillOpen: after?.open,
  };
  await page.waitForTimeout(300);

  // Ten transitions per viewport: alternate UI and WebMCP between composing and reviewing.
  await stage(page, "transitions");
  for (let i = 0; i < 10; i++) {
    const useMcp = i % 2 === 1;
    const reviewing = await isReviewing(questions);
    t = now();
    let ok = true;
    if (useMcp) {
      const r = await mcp(page, reviewing ? "board_edit" : "board_review");
      ok = Boolean(r?.ok);
    } else {
      const btn = questions.getByRole("button", { name: reviewing ? "Back" : "Review", exact: true });
      ok = await btn
        .click({ timeout: 3_000 })
        .then(() => true)
        .catch(() => false);
    }
    await questions
      .getByRole("button", { name: reviewing ? "Review" : "Hand off", exact: true })
      .waitFor({ timeout: 3_000 })
      .catch(() => (ok = false));
    report.transitions.samples.push({
      index: report.transitions.samples.length,
      viewport: vp,
      method: useMcp ? "webmcp" : "ui",
      to: reviewing ? "composing" : "reviewing",
      ok,
      durationMs: Math.round((now() - t) * 100) / 100,
    });
  }

  // Hand off by a person.
  await stage(page, "handedOff");
  const reviewBtn = questions.getByRole("button", { name: "Review", exact: true });
  if (await reviewBtn.isVisible().catch(() => false)) await reviewBtn.click();
  const hand = questions.getByRole("button", { name: "Hand off", exact: true });
  if (await hand.isVisible().catch(() => false)) {
    await hand.click();
    await page.waitForTimeout(300);
  }
  await geo("handedOff");
  const clear = page.getByRole("button", { name: "Clear session" });
  if (await clear.isVisible().catch(() => false)) await clear.click();

  const cls = await page.evaluate(() => window.__cls);
  report.cls.byViewport[vp] = cls;
  report.longTasks.push(...(await page.evaluate(() => window.__long)));
  await ctx.close();
}
await browser.close();

const s = report.transitions.samples;
const durs = s
  .filter((x) => x.ok)
  .map((x) => x.durationMs)
  .sort((a, b) => a - b);
const pct = (p) => durs[Math.min(durs.length - 1, Math.floor(p * durs.length))] ?? null;
const clsAll = Object.values(report.cls.byViewport);
const byStage = {};
for (const c of clsAll) for (const [k, v] of Object.entries(c.byStage)) byStage[k] = Math.max(byStage[k] ?? 0, v);
report.summary = {
  clsSumAllViewports: Math.round(clsAll.reduce((a, c) => a + c.total, 0) * 10000) / 10000,
  clsWorstViewport: Math.round(Math.max(...clsAll.map((c) => c.total)) * 10000) / 10000,
  clsWorstStage: Object.entries(byStage).sort((a, b) => b[1] - a[1])[0] ?? null,
  interactiveOverlapsRaw: report.geometry.violations.length,
  interactiveOverlapsSeen: report.geometry.seen.length,
  horizontalOverflow: report.geometry.horizontalOverflow.length,
  transitions: {
    attempted: s.length,
    failed: s.filter((x) => !x.ok).length,
    ui: s.filter((x) => x.method === "ui").length,
    webmcp: s.filter((x) => x.method === "webmcp").length,
    medianMs: pct(0.5),
    p95Ms: pct(0.95),
  },
  webmcpTools: report.webmcp["1280"]?.length ?? 0,
  promptToQuestionsMedianMs: report.promptToQuestionsMs.map((x) => x.ms).sort((a, b) => a - b)[2],
  clicksToReady: report.clicksToReady,
  longTasks: { count: report.longTasks.length, maxMs: Math.max(0, ...report.longTasks) },
  errors: report.errors.length,
};
process.stdout.write(`${JSON.stringify(report.summary, null, 2)}\n`);
if (OUT) writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);
