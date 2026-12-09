import { expect, test } from "@playwright/test";
import { open, openStart, pressStart } from "./support.js";

const allowed = new Set([
  "transform",
  "opacity",
  "outlineColor",
  "backgroundColor",
  "color",
  "borderColor",
  "borderTopColor",
  "borderRightColor",
  "borderBottomColor",
  "borderLeftColor",
  "offset",
  "easing",
  "composite",
]);

test("a resting screen and a plain chip do not burst", async ({ page }) => {
  await open(page);
  await expect(page.locator("[data-slot='gem-layer'] > span")).toHaveCount(0);
  await pressStart(page);
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "editing");
  await expect(page.locator("[data-slot='gem-layer'] > span")).toHaveCount(0);
  await open(page);
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  await expect(page.locator("[data-gem-chip='citrine']")).toHaveCount(3);
  await expect.poll(async () => page.locator("[data-slot='gem-layer'] > span").count()).toBe(0);
  await page.getByRole("radio", { name: "Web app", exact: true }).click();
  await expect(page.locator("[data-slot='gem-layer'] > span")).toHaveCount(0);
});

test("first answer chips start at the selected chip", async ({ page }) => {
  await page.addInitScript(() => {
    const animate = HTMLElement.prototype.animate;
    HTMLElement.prototype.animate = function patched(keyframes, options) {
      const animation = animate.call(this, keyframes, options);
      animation.pause();
      return animation;
    };
  });
  await openStart(page);
  const chip = await page.locator("[data-choice='website']").boundingBox();
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  const origin = await page.locator("[data-gem-chip='citrine']").first().evaluate((node) => ({
    left: Number.parseFloat(node.style.left),
    top: Number.parseFloat(node.style.top),
  }));
  const label = await page.locator(".preview .micro").boundingBox();
  expect(chip).not.toBeNull();
  expect(label).not.toBeNull();
  if (chip === null || label === null) return;
  expect(Math.abs(origin.left - (chip.x + chip.width / 2))).toBeLessThan(chip.width);
  expect(Math.abs(origin.top - chip.y)).toBeLessThan(chip.height);
  expect(Math.abs(origin.top - label.y)).toBeGreaterThan(chip.height);
});

test("last gap chips start at the closing card", async ({ page }) => {
  await page.addInitScript(() => {
    const animate = HTMLElement.prototype.animate;
    HTMLElement.prototype.animate = function patched(keyframes, options) {
      const animation = animate.call(this, keyframes, options);
      animation.pause();
      return animation;
    };
  });
  await open(page);
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  await page.locator("[data-gem-chip='citrine']").evaluateAll((nodes) => {
    for (const node of nodes) node.remove();
  });
  await page.locator("[data-gap='hosting'] button").click();
  const origin = await page.locator("[data-gem-chip='peridot']").first().evaluate((node) => ({
    left: Number.parseFloat(node.style.left),
    top: Number.parseFloat(node.style.top),
  }));
  const card = await page.locator("[data-gap='hosting']").boundingBox();
  expect(card).not.toBeNull();
  if (card === null) return;
  expect(Math.abs(origin.left - (card.x + card.width / 2))).toBeLessThan(card.width / 2 + 40);
  expect(origin.top).toBeGreaterThan(card.y - 4);
  expect(origin.top).toBeLessThan(card.y + card.height);
});

test("a stage change animates transform, opacity, and colour", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "Website", exact: true }).click();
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
