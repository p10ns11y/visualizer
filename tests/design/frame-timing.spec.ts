import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { open } from "./support.js";

const baselineToleranceMs = 40;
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
  ackMs: number;
  frames: number;
  maxFrameMs: number;
  traceBytes: number;
};

async function prepare(page: Page, action: ActionName) {
  await open(page);
  if (action === "gap" || action === "what-switch") {
    await page.getByRole("radio", { name: "SaaS", exact: true }).click();
  }
  if (action === "edit") {
    await page.getByRole("radio", { name: "Website", exact: true }).click();
    await page.getByRole("button", { name: "Start", exact: true }).click();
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

test("no-motion frame baseline at 1x and 6x", async ({ page }) => {
  test.setTimeout(300_000);
  const dir = "test-results/design/frames";
  await mkdir(dir, { recursive: true });
  const samples: Sample[] = [];
  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const rate of rates) {
      for (const action of actions) {
        await prepare(page, action);
        const client = await page.context().newCDPSession(page);
        await client.send("Emulation.setCPUThrottlingRate", { rate });
        await client.send("Tracing.start", {
          categories: "devtools.timeline,disabled-by-default-devtools.timeline",
          transferMode: "ReturnAsStream",
        });
        const measured = await page.evaluate(async (name) => {
          const frames: number[] = [];
          let last = performance.now();
          let live = true;
          const loop = (now: number) => {
            frames.push(now - last);
            last = now;
            if (live) requestAnimationFrame(loop);
          };
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => resolve());
          });
          requestAnimationFrame(loop);
          const started = performance.now();
          const press = (selector: string) => {
            const found = document.querySelector(selector);
            if (found instanceof HTMLElement) found.click();
          };
          const labeled = (label: string) => {
            const found = [...document.querySelectorAll("button")].find((item) => item.textContent === label);
            if (found instanceof HTMLElement) found.click();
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
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          });
          live = false;
          const maxFrame = frames.reduce((max, frame) => (frame > max ? frame : max), 0);
          return { ackMs: performance.now() - started, frames: frames.length, maxFrameMs: maxFrame };
        }, action);
        const traceBytes = await readTrace(client);
        await client.send("Emulation.setCPUThrottlingRate", { rate: 1 });
        await client.detach();
        expect(measured.frames).toBeGreaterThan(0);
        expect(measured.ackMs).toBeGreaterThan(0);
        expect(traceBytes).toBeGreaterThan(0);
        samples.push({
          viewport: viewport.name,
          rate,
          action,
          ackMs: Math.round(measured.ackMs * 10) / 10,
          frames: measured.frames,
          maxFrameMs: Math.round(measured.maxFrameMs * 10) / 10,
          traceBytes,
        });
      }
    }
  }
  const summary = {
    maxAckMsAt1: Math.max(...samples.filter((item) => item.rate === 1).map((item) => item.ackMs)),
    maxAckMsAt6: Math.max(...samples.filter((item) => item.rate === 6).map((item) => item.ackMs)),
    maxFrameMsAt1: Math.max(...samples.filter((item) => item.rate === 1).map((item) => item.maxFrameMs)),
    maxFrameMsAt6: Math.max(...samples.filter((item) => item.rate === 6).map((item) => item.maxFrameMs)),
  };
  const body = JSON.stringify({ motion: "none", summary, samples }, null, 2);
  await writeFile(`${dir}/frame-baseline.json`, `${body}\n`);
  const committed = JSON.parse(await readFile(committedBaseline, "utf8")) as { samples: Sample[] };
  const prior = new Map(committed.samples.map((item) => [`${item.viewport}:${item.rate}:${item.action}`, item]));
  expect(samples).toHaveLength(committed.samples.length);
  for (const sample of samples) {
    const match = prior.get(`${sample.viewport}:${sample.rate}:${sample.action}`);
    expect(match).toBeDefined();
    if (match === undefined) continue;
    expect(sample.frames).toBe(match.frames);
    expect(sample.ackMs).toBeLessThanOrEqual(match.ackMs + baselineToleranceMs);
    expect(sample.maxFrameMs).toBeLessThanOrEqual(match.maxFrameMs + baselineToleranceMs);
  }
});
