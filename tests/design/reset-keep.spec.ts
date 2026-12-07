import { expect, test, type Page } from "@playwright/test";
import { reach } from "./support.js";

type Leaving = { name: string; opacity: number };

function leavingStage(): Leaving {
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

async function waitUntilIdle(page: Page) {
  await expect(page.locator("html")).toHaveAttribute("data-view-transition", "idle");
}

async function captureLeavingOnReady(page: Page) {
  await page.evaluate(() => {
    const doc = document as Document & { startViewTransition: (update?: () => void) => ViewTransition };
    const root = doc.documentElement;
    delete root.dataset.vtLeaving;
    delete root.dataset.vtLeavingOpacity;
    const orig = doc.startViewTransition.bind(doc);
    doc.startViewTransition = (update) => {
      const transition = orig(update);
      void transition.ready.then(() => {
        const leaving = (globalThis as unknown as { __leavingStage: () => Leaving }).__leavingStage();
        if (leaving.name !== "vt-out-back") return;
        root.dataset.vtLeaving = leaving.name;
        root.dataset.vtLeavingOpacity = String(leaving.opacity);
      });
      return transition;
    };
  });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((source) => {
    (globalThis as unknown as { __leavingStage?: () => Leaving }).__leavingStage = new Function(
      `return (${source});`,
    )() as () => Leaving;
  }, leavingStage.toString());
});

test("reset keeps the chosen mode", async ({ page }) => {
  await reach(page, "done", "advanced");
  await waitUntilIdle(page);
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "asking");
  await expect(page.locator("#stage-line")).toHaveAttribute("data-mode", "advanced");
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "asking");
  await expect(page.locator("[data-view]")).toHaveAttribute("data-mode", "advanced");
  await expect(page.locator("[data-panel='later']")).toHaveCount(1);
  await waitUntilIdle(page);

  await reach(page, "done", "simple");
  await waitUntilIdle(page);
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "asking");
  await expect(page.locator("#stage-line")).toHaveAttribute("data-mode", "simple");
  await expect(page.locator("[data-panel='later']")).toHaveCount(0);
  await waitUntilIdle(page);
});

test("reset hides the building and done paper behind asking", async ({ page }) => {
  await reach(page, "done");
  await expect(page.locator(".handoff")).toBeVisible();
  await waitUntilIdle(page);
  await captureLeavingOnReady(page);
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-vt-leaving", "vt-out-back");
  const opacity = Number(await page.locator("html").getAttribute("data-vt-leaving-opacity"));
  expect(opacity).toBeLessThan(0.2);
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "asking");
  await expect(page.locator(".handoff")).toHaveCount(0);
  await expect(page.locator(".view")).toHaveCSS("background-image", "none");
});
