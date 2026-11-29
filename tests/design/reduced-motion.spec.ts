import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { narrow, open, reach, stages } from "./support.js";

const banned = ["transform", "translate", "scale", "rotate", "width", "height", "top", "left", "boxShadow", "filter"];

test("reduced motion frames stay still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const label = narrow(page) ? "narrow" : "wide";
  const dir = "test-results/design/reduced";
  const saved = "docs/evidence/d3/reduced";
  await mkdir(dir, { recursive: true });
  await mkdir(saved, { recursive: true });
  await open(page);
  const sampled = await page.evaluate(async () => {
    const seen = new Set<string>();
    let maxDuration = 0;
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent === "Start");
    if (button instanceof HTMLElement) button.click();
    const started = performance.now();
    while (performance.now() - started < 200) {
      for (const animation of document.getAnimations()) {
        const effect = animation.effect;
        if (effect === null) continue;
        const timing = effect.getComputedTiming();
        if (typeof timing.duration === "number" && timing.duration > maxDuration) maxDuration = timing.duration;
        if (!(effect instanceof KeyframeEffect)) continue;
        if (timing.duration === 0) continue;
        const frames = effect.getKeyframes();
        const keys = new Set<string>();
        for (const frame of frames) {
          for (const key of Object.keys(frame)) {
            if (key === "offset" || key === "easing" || key === "composite" || key === "computedOffset") continue;
            keys.add(key);
          }
        }
        for (const key of keys) {
          const values = frames.map((frame) => frame[key]).filter((value) => value !== undefined);
          const first = values[0];
          if (values.some((value) => value !== first)) seen.add(key);
        }
      }
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve());
      });
    }
    return { props: [...seen], maxDuration };
  });
  for (const key of sampled.props) expect(banned).not.toContain(key);
  expect(sampled.maxDuration).toBeGreaterThan(0);
  expect(sampled.maxDuration).toBeLessThanOrEqual(80);
  for (const stage of stages) {
    await reach(page, stage);
    await expect.poll(async () =>
      page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length),
    ).toBe(0);
    await page.screenshot({ path: `${dir}/${label}-${stage}.png` });
    await page.screenshot({ path: `${saved}/${label}-${stage}.png` });
  }
});
