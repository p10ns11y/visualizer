import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { narrow, reach, stages } from "./support.js";

test("after frames for every stage", async ({ page }) => {
  test.setTimeout(120_000);
  const label = narrow(page) ? "narrow" : "wide";
  await mkdir("docs/evidence/d3/after", { recursive: true });
  for (const stage of stages) {
    await reach(page, stage);
    await expect.poll(async () =>
      page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length),
    ).toBe(0);
    await page.screenshot({ path: `docs/evidence/d3/after/${label}-${stage}.png` });
  }
});

test("last gap flourish", async ({ page }) => {
  test.skip(narrow(page), "The flourish still is the wide frame.");
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  await expect(page.locator("[data-gem-chip='citrine']")).toHaveCount(3);
  await expect.poll(async () => page.locator("[data-gem-chip='citrine']").count()).toBe(0);
  await page.getByRole("button", { name: "Decided", exact: true }).click();
  await expect(page.locator("[data-gem-chip='peridot']")).toHaveCount(5);
  const ratio = await page.evaluate(() => {
    const frame = document.querySelector("[data-slot='preview-frame']");
    if (!(frame instanceof HTMLElement)) return 0;
    for (const animation of frame.getAnimations()) {
      const effect = animation.effect;
      if (!(effect instanceof KeyframeEffect) || effect.pseudoElement !== "::before") continue;
      const duration = effect.getComputedTiming().duration;
      if (typeof duration !== "number") continue;
      animation.pause();
      animation.currentTime = duration * 0.35;
    }
    const parse = (value: string): [number, number, number, number] => {
      const parts = value.match(/[\d.]+/g) ?? [];
      return [
        Number(parts[0] ?? 0),
        Number(parts[1] ?? 0),
        Number(parts[2] ?? 0),
        parts[3] === undefined ? 1 : Number(parts[3]),
      ];
    };
    const channel = (value: number) => {
      const unit = value / 255;
      return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (rgb: [number, number, number]) =>
      0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
    const blend = (
      over: [number, number, number, number],
      under: [number, number, number],
    ): [number, number, number] => {
      const alpha = over[3];
      return [
        over[0] * alpha + under[0] * (1 - alpha),
        over[1] * alpha + under[1] * (1 - alpha),
        over[2] * alpha + under[2] * (1 - alpha),
      ];
    };
    const paperOf = (node: Element | null): [number, number, number] => {
      let current: Element | null = node;
      while (current instanceof Element) {
        const color = parse(getComputedStyle(current).backgroundColor);
        if (color[3] > 0) return [color[0], color[1], color[2]];
        current = current.parentElement;
      }
      return [255, 255, 255];
    };
    const text = frame.querySelector(".frame-body") ?? frame;
    const ink = parse(getComputedStyle(text).color);
    const wash = parse(getComputedStyle(frame, "::before").backgroundColor);
    const opacity = Number(getComputedStyle(frame, "::before").opacity);
    wash[3] *= Number.isFinite(opacity) ? opacity : 0;
    const stack = getComputedStyle(frame, "::before").zIndex;
    const paintsAbove = stack === "auto" || Number(stack) >= 1;
    const paper: [number, number, number] = blend(wash, paperOf(frame));
    const glyph: [number, number, number] = paintsAbove
      ? blend(wash, [ink[0], ink[1], ink[2]])
      : [ink[0], ink[1], ink[2]];
    const hi = Math.max(luminance(glyph), luminance(paper));
    const lo = Math.min(luminance(glyph), luminance(paper));
    return (hi + 0.05) / (lo + 0.05);
  });
  expect(ratio, `contrast at 35% is ${ratio}`).toBeGreaterThanOrEqual(4.5);
  await page.screenshot({ path: "docs/evidence/d3/flourish-last-gap-peak.png" });
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) animation.finish();
  });
  await expect.poll(async () =>
    page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length),
  ).toBe(0);
  await page.screenshot({ path: "docs/evidence/d3/flourish-last-gap-rest.png" });
});

test("agent touch frame", async ({ page }) => {
  test.skip(narrow(page), "The agent touch still is the wide frame.");
  await page.addInitScript(() => {
    const tools = new Map<string, { execute: (input: object) => Promise<unknown> }>();
    Object.assign(document, {
      modelContext: {
        registerTool: async (tool: { name: string; execute: (input: object) => Promise<unknown> }) => {
          tools.set(tool.name, tool);
          Object.assign(window, { __agentTools: tools });
        },
      },
    });
  });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(async () => {
    const host = window as unknown as {
      __agentTools?: Map<string, { execute: (input: object) => Promise<unknown> }>;
    };
    const act = host.__agentTools?.get("act");
    if (act === undefined) throw new Error("missing act");
    await act.execute({ steps: [{ ref: "What are you making?", action: "setValue", args: ["website"] }] });
    await act.execute({ steps: [{ ref: "Start", action: "press" }] });
  });
  await expect(page.locator("html")).toHaveAttribute("data-change-source", "agent");
  await expect(page.locator("html")).toHaveAttribute("data-agent-pace", "on");
  await expect(page.locator("[data-agent-touch='true']")).toHaveCount(1);
  await page.screenshot({ path: "docs/evidence/d3/agent-touch.png" });
});
