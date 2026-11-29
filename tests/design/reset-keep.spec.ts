import { expect, test } from "@playwright/test";
import { reach } from "./support.js";

function leavingStage(): { name: string; opacity: number } {
  let seen = { name: "", opacity: 1 };
  for (const animation of document.getAnimations()) {
    const effect = animation.effect;
    if (!(effect instanceof KeyframeEffect)) continue;
    const pseudo = effect.pseudoElement ?? "";
    if (!pseudo.includes("view-transition-old") || pseudo.includes("(root)") || pseudo.includes("(frame)")) {
      continue;
    }
    const duration = effect.getComputedTiming().duration;
    if (typeof duration !== "number") continue;
    animation.pause();
    animation.currentTime = duration * 0.95;
    const style = getComputedStyle(document.documentElement, pseudo);
    if (style.animationName !== "vt-out-back") continue;
    seen = { name: style.animationName, opacity: Number(style.opacity) };
  }
  return seen;
}

test("reset keeps the chosen mode", async ({ page }) => {
  await reach(page, "done", "advanced");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "asking");
  await expect(page.locator("#stage-line")).toHaveAttribute("data-mode", "advanced");
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "asking");
  await expect(page.locator("[data-view]")).toHaveAttribute("data-mode", "advanced");
  await expect(page.locator("[data-panel='later']")).toHaveCount(1);

  await reach(page, "done", "simple");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "asking");
  await expect(page.locator("#stage-line")).toHaveAttribute("data-mode", "simple");
  await expect(page.locator("[data-panel='later']")).toHaveCount(0);
});

test("reset hides the building and done paper behind asking", async ({ page }) => {
  await reach(page, "done");
  await expect(page.locator(".handoff")).toBeVisible();
  await expect.poll(() =>
    page.evaluate(() =>
      document.getAnimations().every((animation) => {
        const effect = animation.effect;
        if (!(effect instanceof KeyframeEffect)) return true;
        const pseudo = effect.pseudoElement ?? "";
        return !pseudo.includes("view-transition") || animation.playState !== "running";
      }),
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect.poll(() =>
    page.evaluate(() =>
      document.getAnimations().some((animation) => {
        const effect = animation.effect;
        if (!(effect instanceof KeyframeEffect)) return false;
        const pseudo = effect.pseudoElement ?? "";
        if (!pseudo.includes("view-transition-old") || pseudo.includes("(root)") || pseudo.includes("(frame)")) {
          return false;
        }
        return getComputedStyle(document.documentElement, pseudo).animationName === "vt-out-back";
      }),
    ),
  ).toBe(true);
  const leaving = await page.evaluate(leavingStage);
  expect(leaving.name).toBe("vt-out-back");
  expect(leaving.opacity).toBeLessThan(0.2);
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "asking");
  await expect(page.locator(".handoff")).toHaveCount(0);
  await expect(page.locator(".view")).toHaveCSS("background-image", "none");
});
