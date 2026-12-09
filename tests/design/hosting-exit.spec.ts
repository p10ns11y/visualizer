import { expect, test } from "@playwright/test";
import { openStart } from "./support.js";

type HangRow = { top: number; bottom: number; frameBottom: number; overlap: boolean };

test("the hosting exit snapshot does not hang past the grown frame", async ({ page }) => {
  await page.addInitScript(() => {
    const doc = document as Document & {
      startViewTransition: (update: () => void) => {
        ready: Promise<void>;
      };
    };
    const orig = doc.startViewTransition.bind(doc);
    const rows: HangRow[] = [];
    (window as unknown as { __hang: HangRow[] }).__hang = rows;
    doc.startViewTransition = (update) => {
      const transition = orig(update);
      void transition.ready.then(() => {
        const frame = document.querySelector("[data-slot='preview-frame']")?.getBoundingClientRect();
        if (frame === undefined) return;
        const root = document.documentElement;
        for (const anim of document.getAnimations()) {
          const effect = anim.effect;
          if (!(effect instanceof KeyframeEffect) || effect.pseudoElement === null) continue;
          if (!effect.pseudoElement.includes("view-transition-group")) continue;
          if (effect.pseudoElement.includes("root")) continue;
          const style = getComputedStyle(root, effect.pseudoElement);
          const height = Number.parseFloat(style.height);
          const match = style.transform.match(/matrix\(([^)]+)\)/);
          const parts = match?.[1]?.split(",").map((part) => Number.parseFloat(part.trim())) ?? [];
          const ty = parts.length === 6 ? parts[5] : 0;
          if (ty === undefined || Number.isNaN(height) || height === 0) continue;
          const top = ty;
          const bottom = ty + height;
          rows.push({
            top,
            bottom,
            frameBottom: frame.bottom,
            overlap: top < frame.bottom - 1 && bottom > frame.top,
          });
        }
      });
      return transition;
    };
  });
  await openStart(page);
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  await expect(page.locator("[data-gap='hosting']")).toBeVisible();
  await page.evaluate(() => {
    const rows = (window as unknown as { __hang?: HangRow[] }).__hang;
    if (rows !== undefined) rows.length = 0;
  });
  await page.locator("[data-gap='hosting'] button").click();
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const card = document.querySelector("[data-gap='hosting']");
        const rows = (window as unknown as { __hang?: HangRow[] }).__hang ?? [];
        return card === null || card.getAttribute("data-settled") === "true" || rows.length > 0;
      }),
    )
    .toBe(true);
  const rows = await page.evaluate(() => (window as unknown as { __hang?: HangRow[] }).__hang ?? []);
  const hung = rows.filter((row) => row.overlap && row.bottom - row.frameBottom > 8);
  expect(hung, JSON.stringify(rows)).toEqual([]);
  await expect(page.locator("[data-gap='hosting']")).toHaveAttribute("data-settled", "true");
  await expect(page.locator("[data-gap='hosting']")).toContainText("Settled");
  await expect(page.locator("[data-gap='hosting']")).not.toContainText("still open");
  await expect(page.locator("[data-gap='hosting']")).not.toHaveAttribute("data-resolving", "true");
  await expect
    .poll(async () =>
      page.locator("[data-gap='hosting']").evaluate((node) => getComputedStyle(node).backgroundColor),
    )
    .toBe("rgb(255, 249, 240)");
  await expect(page.locator("[data-log] li").last()).toHaveAttribute("data-actor", "human");
  await expect(page.locator("[data-log] .log-text")).toHaveText(["answered website", "settled hosting"]);
});
