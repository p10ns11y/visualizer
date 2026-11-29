import { expect, test } from "@playwright/test";
import { open } from "./support.js";

const allowed = new Set([
  "transform",
  "opacity",
  "outlineColor",
  "backgroundColor",
  "color",
  "borderColor",
  "offset",
  "easing",
  "composite",
]);

test("a resting screen and a plain chip do not burst", async ({ page }) => {
  await open(page);
  await expect(page.locator("[data-slot='gem-layer'] > span")).toHaveCount(0);
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "editing");
  await expect(page.locator("[data-slot='gem-layer'] > span")).toHaveCount(0);
  await open(page);
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  await expect(page.locator("[data-gem-chip='citrine']")).toHaveCount(3);
  await expect.poll(async () => page.locator("[data-slot='gem-layer'] > span").count()).toBe(0);
  await page.getByRole("radio", { name: "Web app", exact: true }).click();
  await expect(page.locator("[data-slot='gem-layer'] > span")).toHaveCount(0);
});

test("a stage change animates transform, opacity, and colour", async ({ page }) => {
  await open(page);
  const props = await page.evaluate(async () => {
    const seen = new Set<string>();
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent === "Start");
    if (button instanceof HTMLElement) button.click();
    const started = performance.now();
    while (performance.now() - started < 420) {
      for (const animation of document.getAnimations()) {
        const effect = animation.effect;
        if (!(effect instanceof KeyframeEffect)) continue;
        const timing = effect.getComputedTiming();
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
    return [...seen];
  });
  expect(props.length).toBeGreaterThan(0);
  expect(props.filter((prop) => !allowed.has(prop))).toEqual([]);
});
