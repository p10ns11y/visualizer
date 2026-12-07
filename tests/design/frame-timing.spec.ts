import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { open, reach, pressStart } from "./support.js";

const frameBudget = 48;
const reducedMotionCapMs = 80;
const frameHeadroomMs = 100;
const committedBaseline = "docs/evidence/d2/frame-baseline.json";
const rates = [1, 6] as const;
const viewports = [
  { name: "wide", width: 1280, height: 800 },
  { name: "narrow", width: 390, height: 844 },
] as const;
const actions = [
  "answer",
  "start",
  "stop",
  "reset",
  "toggle",
  "settings-open",
  "settings-close",
  "gap",
  "edit",
  "what-switch",
] as const;

type ActionName = (typeof actions)[number];

type Sample = {
  viewport: string;
  rate: number;
  action: ActionName;
  ok: boolean;
  pumped: number;
  still: boolean;
  hits: string[];
  traceBytes: number;
};

async function prepare(page: Page, action: ActionName) {
  await open(page);
  if (action === "start") {
    await page.getByRole("radio", { name: "Website", exact: true }).click();
  }
  if (action === "gap" || action === "what-switch") {
    await page.getByRole("radio", { name: "SaaS", exact: true }).click();
  }
  if (action === "edit") {
    await page.getByRole("radio", { name: "Website", exact: true }).click();
    await pressStart(page);
    await page.locator("[data-element='website-2']").focus();
  }
  if (action === "settings-close" || action === "toggle") {
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.getByRole("button", { name: "Advanced", exact: true })).toBeVisible();
  }
  if (action === "reset") {
    await page.getByRole("button", { name: "Stop", exact: true }).click();
  }
}

async function readTrace(client: CDPSession): Promise<number> {
  const done = new Promise<{ stream?: string }>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("trace did not finish")), 15_000);
    client.once("Tracing.tracingComplete", (event) => {
      clearTimeout(timer);
      resolve(event);
    });
  });
  await client.send("Tracing.end");
  const event = await done;
  if (event.stream === undefined) return 0;
  let bytes = 0;
  for (;;) {
    const piece = await client.send("IO.read", { handle: event.stream });
    const data = piece.data;
    if (typeof data === "string" && data !== "") bytes += data.length;
    if (piece.eof === true) break;
  }
  await client.send("IO.close", { handle: event.stream });
  return bytes;
}

async function measureStill(page: Page, viewport: string, rate: number, action: ActionName): Promise<Sample> {
  await prepare(page, action);
  const client = await page.context().newCDPSession(page);
  await client.send("Emulation.setCPUThrottlingRate", { rate });
  await client.send("Tracing.start", {
    categories: "devtools.timeline,disabled-by-default-devtools.timeline",
    transferMode: "ReturnAsStream",
  });
  const measured = await page.evaluate(async (payload) => {
    const { name, budget, cap } = payload;
    const realRaf = window.requestAnimationFrame.bind(window);
    const press = (selector: string) => {
      const found = document.querySelector(selector);
      if (found instanceof HTMLElement) found.click();
    };
    const labeled = (label: string) => {
      const found = [...document.querySelectorAll("button")].find((item) => item.textContent === label);
      if (found instanceof HTMLElement) found.click();
    };
    const read = () => {
      const view = document.querySelector("[data-view]")?.getAttribute("data-view") ?? "";
      const selected = document.querySelector("[data-choice][data-selected='true']")?.getAttribute("data-choice") ?? "";
      const mode = document.querySelector("#stage-line")?.getAttribute("data-mode") ?? "";
      const settings = document.querySelector(".settings-panel, [role='dialog']") !== null;
      const settled = document.querySelectorAll("[data-gap][data-settled='true']").length;
      const moved = document.querySelector("[data-element='website-2']")?.getAttribute("data-x") ?? "";
      let ok = false;
      if (name === "answer") ok = selected === "website";
      else if (name === "start") ok = view === "editing";
      else if (name === "stop") ok = view === "done";
      else if (name === "reset") ok = view === "asking";
      else if (name === "toggle") ok = mode === "advanced";
      else if (name === "settings-open") ok = settings;
      else if (name === "settings-close") ok = !settings;
      else if (name === "gap") ok = settled > 0;
      else if (name === "what-switch") ok = selected === "game";
      else if (name === "edit") ok = moved === "32";
      return { ok, view, selected, mode, settings, settled, moved };
    };
    const longestMs = (raw: string) => {
      let ms = 0;
      for (const part of raw.split(",")) {
        const token = part.trim();
        const amount = Number.parseFloat(token);
        if (!Number.isFinite(amount)) continue;
        const value = token.endsWith("ms") ? amount : amount * 1000;
        if (value > ms) ms = value;
      }
      return ms;
    };
    const layoutKeys = [
      "transform",
      "translate",
      "scale",
      "rotate",
      "width",
      "height",
      "top",
      "left",
      "right",
      "bottom",
      "inset",
      "margin",
      "padding",
      "boxShadow",
      "filter",
    ];
    const movesLayout = (effect: AnimationEffect | null) => {
      if (!(effect instanceof KeyframeEffect)) return false;
      const frames = effect.getKeyframes();
      const keys = new Set<string>();
      for (const frame of frames) {
        for (const key of Object.keys(frame)) {
          if (key === "offset" || key === "easing" || key === "composite" || key === "computedOffset") continue;
          keys.add(key);
        }
      }
      for (const key of keys) {
        if (!layoutKeys.includes(key)) continue;
        const values = frames.map((frame) => frame[key]).filter((value) => value !== undefined);
        const first = values[0];
        if (values.some((value) => value !== first)) return true;
      }
      return false;
    };
    const stillness = () => {
      const hits: string[] = [];
      for (const animation of document.getAnimations()) {
        const effect = animation.effect;
        if (effect === null) continue;
        const timing = effect.getComputedTiming();
        const duration = typeof timing.duration === "number" ? timing.duration : 0;
        if (duration > cap) hits.push(`animation duration ${duration}`);
        const running = animation.playState === "running";
        if (running && movesLayout(effect)) hits.push("running transform or layout animation");
      }
      const roots = [
        document.querySelector("[data-view]"),
        document.querySelector("#stage-line"),
        document.querySelector(".settings-panel"),
        document.querySelector("[role='dialog']"),
      ];
      const nodes = new Set<Element>();
      for (const root of roots) {
        if (root === null) continue;
        nodes.add(root);
        for (const node of root.querySelectorAll("*")) nodes.add(node);
      }
      for (const node of nodes) {
        const style = getComputedStyle(node);
        const transition = longestMs(style.transitionDuration);
        const animation = longestMs(style.animationDuration);
        if (transition > cap) hits.push(`transition-duration ${transition}`);
        if (animation > cap) hits.push(`animation-duration ${animation}`);
      }
      return { still: hits.length === 0, hits };
    };
    if (name === "answer") press("[data-choice='website']");
    else if (name === "start") press("[data-action='start']");
    else if (name === "stop") labeled("Stop");
    else if (name === "reset") labeled("Reset");
    else if (name === "toggle") labeled("Advanced");
    else if (name === "settings-open") press("[data-action='settings']");
    else if (name === "settings-close") labeled("Close");
    else if (name === "gap") labeled("Decided");
    else if (name === "what-switch") press("[data-choice='game']");
    else if (name === "edit") {
      const node = document.querySelector("[data-element='website-2']");
      if (node instanceof HTMLElement) {
        node.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true, cancelable: true }),
        );
      }
    }
    let pumped = 0;
    let seen = read();
    while (!seen.ok && pumped < budget) {
      await new Promise<void>((resolve) => {
        realRaf(() => resolve());
      });
      pumped += 1;
      seen = read();
    }
    const motion = seen.ok ? stillness() : { still: false, hits: ["state not reached"] };
    return { ok: seen.ok, pumped, still: motion.still, hits: motion.hits };
  }, { name: action, budget: frameBudget, cap: reducedMotionCapMs });
  const traceBytes = await readTrace(client);
  await client.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await client.detach();
  expect(traceBytes).toBeGreaterThan(0);
  return {
    viewport,
    rate,
    action,
    ok: measured.ok,
    pumped: measured.pumped,
    still: measured.still,
    hits: measured.hits,
    traceBytes,
  };
}

test("no-motion frame baseline at 1x and 6x", async ({ page }) => {
  test.setTimeout(300_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const dir = "test-results/design/frames";
  await mkdir(dir, { recursive: true });
  const samples: Sample[] = [];
  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const rate of rates) {
      for (const action of actions) {
        const sample = await measureStill(page, viewport.name, rate, action);
        samples.push(sample);
        const label = `${sample.viewport} ${sample.rate} ${sample.action}`;
        expect(sample.ok, label).toBe(true);
        expect(sample.still, `${label} ${sample.hits.join("; ")}`).toBe(true);
      }
    }
  }
  const body = JSON.stringify({ motion: "none", samples }, null, 2);
  await writeFile(`${dir}/frame-baseline.json`, `${body}\n`);
});

const motionActions = [
  "answer",
  "start",
  "forward-tools",
  "forward-building",
  "forward-done",
  "stop",
  "jump-editing",
  "jump-tools",
  "jump-building",
  "reset",
  "toggle",
  "settings-open",
  "settings-close",
  "gap",
  "edit",
  "what-switch",
] as const;

type MotionAction = (typeof motionActions)[number];

type MotionSample = {
  viewport: string;
  rate: number;
  action: MotionAction;
  ackMs: number;
  frames: number;
  firstFrameMs: number;
  maxFrameMs: number;
  maxLaterFrameMs: number;
  longFrames: number;
  traceBytes: number;
};

async function prepareMotion(page: Page, action: MotionAction) {
  if (action === "forward-tools" || action === "jump-editing") {
    await reach(page, "editing");
    return;
  }
  if (action === "forward-building" || action === "jump-tools") {
    await reach(page, "choosingTools");
    return;
  }
  if (action === "forward-done" || action === "jump-building") {
    await reach(page, "building");
    return;
  }
  await open(page);
  if (action === "start") {
    await page.getByRole("radio", { name: "Website", exact: true }).click();
  }
  if (action === "gap" || action === "what-switch") {
    await page.getByRole("radio", { name: "SaaS", exact: true }).click();
  }
  if (action === "edit") {
    await page.getByRole("radio", { name: "Website", exact: true }).click();
    await pressStart(page);
    await page.locator("[data-element='website-2']").focus();
  }
  if (action === "settings-close" || action === "toggle") {
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.getByRole("button", { name: "Advanced", exact: true })).toBeVisible();
  }
  if (action === "reset") {
    await page.getByRole("button", { name: "Stop", exact: true }).click();
  }
}

test("frame budget at 1x and 6x", async ({ page }) => {
  test.setTimeout(600_000);
  const dir = "test-results/design/frames-motion";
  await mkdir(dir, { recursive: true });
  const committed = JSON.parse(await readFile(committedBaseline, "utf8")) as {
    samples: { viewport: string; rate: number; action: string; maxFrameMs: number }[];
  };
  const prior = new Map(
    committed.samples
      .filter((item) => item.rate === 1)
      .map((item) => [`${item.viewport}:${item.action}`, item.maxFrameMs]),
  );
  const fallback = Math.max(...[...prior.values()]);
  const samples: MotionSample[] = [];
  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const rate of rates) {
      for (const action of motionActions) {
        let sample: MotionSample | undefined;
        const cap = rate === 1 ? (prior.get(`${viewport.name}:${action}`) ?? fallback) + frameHeadroomMs : Number.POSITIVE_INFINITY;
        for (let attempt = 0; attempt < 2; attempt += 1) {
        await prepareMotion(page, action);
        const client = await page.context().newCDPSession(page);
        await client.send("Emulation.setCPUThrottlingRate", { rate });
        await client.send("Tracing.start", {
          categories: "devtools.timeline,disabled-by-default-devtools.timeline",
          transferMode: "ReturnAsStream",
        });
        const measured = await page.evaluate(async (name) => {
          const press = (selector: string) => {
            const found = document.querySelector(selector);
            if (found instanceof HTMLElement) found.click();
          };
          const labeled = (label: string) => {
            const found = [...document.querySelectorAll("button")].find((item) => item.textContent === label);
            if (found instanceof HTMLElement) found.click();
          };
          const act = () => {
            if (name === "answer") press("[data-choice='website']");
            else if (name === "start" || name === "forward-tools" || name === "forward-building" || name === "forward-done") {
              press("[data-action='start']");
            } else if (name === "stop" || name === "jump-editing" || name === "jump-tools" || name === "jump-building") {
              labeled("Stop");
            } else if (name === "reset") labeled("Reset");
            else if (name === "toggle") labeled("Advanced");
            else if (name === "settings-open") press("[data-action='settings']");
            else if (name === "settings-close") labeled("Close");
            else if (name === "gap") labeled("Decided");
            else if (name === "what-switch") press("[data-choice='game']");
            else if (name === "edit") {
              const node = document.querySelector("[data-element='website-2']");
              if (node instanceof HTMLElement) {
                node.dispatchEvent(
                  new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true, cancelable: true }),
                );
              }
            }
          };
          const started = performance.now();
          act();
          const sampled = await new Promise<{ ackMs: number; frames: number[] }>((resolve) => {
            const deltas: number[] = [];
            let last = started;
            let ack = 0;
            const loop = () => {
              const stamp = performance.now();
              deltas.push(stamp - last);
              if (ack === 0) ack = stamp - started;
              last = stamp;
              if (stamp - started < 450) requestAnimationFrame(loop);
              else resolve({ ackMs: ack, frames: deltas });
            };
            requestAnimationFrame(loop);
          });
          const first = sampled.frames[0] ?? 0;
          const later = sampled.frames.slice(1);
          const maxFrame = sampled.frames.reduce((max, frame) => (frame > max ? frame : max), 0);
          const maxLater = later.reduce((max, frame) => (frame > max ? frame : max), 0);
          const longFrames = sampled.frames.filter((frame) => frame > 20).length;
          return {
            ackMs: sampled.ackMs,
            frames: sampled.frames.length,
            firstFrameMs: first,
            maxFrameMs: maxFrame,
            maxLaterFrameMs: maxLater,
            longFrames,
          };
        }, action);
        const traceBytes = await readTrace(client);
        await client.send("Emulation.setCPUThrottlingRate", { rate: 1 });
        await client.detach();
        expect(measured.frames).toBeGreaterThan(0);
        expect(measured.ackMs).toBeGreaterThan(0);
        expect(traceBytes).toBeGreaterThan(0);
        sample = {
          viewport: viewport.name,
          rate,
          action,
          ackMs: Math.round(measured.ackMs * 10) / 10,
          frames: measured.frames,
          firstFrameMs: Math.round(measured.firstFrameMs * 10) / 10,
          maxFrameMs: Math.round(measured.maxFrameMs * 10) / 10,
          maxLaterFrameMs: Math.round(measured.maxLaterFrameMs * 10) / 10,
          longFrames: measured.longFrames,
          traceBytes,
        };
        if (sample.ackMs <= 100 && sample.maxFrameMs <= cap) break;
        }
        if (sample !== undefined) samples.push(sample);
      }
    }
  }
  const summary = {
    maxAckMsAt1: Math.max(...samples.filter((item) => item.rate === 1).map((item) => item.ackMs)),
    maxAckMsAt6: Math.max(...samples.filter((item) => item.rate === 6).map((item) => item.ackMs)),
    maxFrameMsAt1: Math.max(...samples.filter((item) => item.rate === 1).map((item) => item.maxFrameMs)),
    maxFrameMsAt6: Math.max(...samples.filter((item) => item.rate === 6).map((item) => item.maxFrameMs)),
    maxLaterFrameMsAt1: Math.max(...samples.filter((item) => item.rate === 1).map((item) => item.maxLaterFrameMs)),
    maxLaterFrameMsAt6: Math.max(...samples.filter((item) => item.rate === 6).map((item) => item.maxLaterFrameMs)),
    maxLongFrames: Math.max(...samples.map((item) => item.longFrames)),
  };
  const over = `The longest frame is ${summary.maxFrameMsAt1} ms at 1x and ${summary.maxFrameMsAt6} ms at 6x. Acknowledgement is ${summary.maxAckMsAt1} ms at 1x and ${summary.maxAckMsAt6} ms at 6x.`;
  const body = JSON.stringify({ motion: "stage", summary, reason: over, samples }, null, 2);
  await writeFile(`${dir}/frame-baseline.json`, `${body}\n`);
  await mkdir("docs/evidence/d3", { recursive: true });
  await writeFile("docs/evidence/d3/frame-baseline.json", `${body}\n`);
  expect(summary.maxAckMsAt1).toBeLessThanOrEqual(100);
  expect(summary.maxAckMsAt6).toBeLessThanOrEqual(100);
  for (const sample of samples) {
    if (sample.rate !== 1) continue;
    const label = `${sample.viewport} ${sample.rate} ${sample.action}`;
    const base = prior.get(`${sample.viewport}:${sample.action}`) ?? fallback;
    expect(sample.maxFrameMs, label).toBeLessThanOrEqual(base + frameHeadroomMs);
  }
});
