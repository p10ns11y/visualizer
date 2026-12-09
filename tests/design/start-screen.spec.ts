import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openStart } from "./support.js";

const sizes = [
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 721, height: 768 },
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
  { width: 360, height: 740 },
  { width: 320, height: 640 },
];

test.describe("with motion on", () => {
  test.use({ reducedMotion: "no-preference" });

  test("a pointer click on a start card selects it, at its radio and at its edge", async ({ page }) => {
    await openStart(page);
    await page.getByRole("radio", { name: "Game", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Visualizer", exact: true })).toBeVisible();
    await expect(page.locator("[data-answers]")).toHaveAttribute("data-answers", "what=game");

    await page.evaluate(() => window.sessionStorage.clear());
    await page.reload();
    await expect(page.getByRole("heading", { name: "What do you want to make?", exact: true })).toBeVisible();
    const card = page.locator(".start-card").filter({ hasText: "SaaS" });
    await card.scrollIntoViewIfNeeded();
    const box = await card.boundingBox();
    if (box === null) throw new Error("Missing SaaS card");
    await page.mouse.click(box.x + box.width - 6, box.y + box.height / 2);
    await expect(page.locator("[data-answers]")).toHaveAttribute("data-answers", "what=saas");
  });
});

for (const size of sizes) {
  test(`the start screen fits ${size.width}x${size.height} and is clean`, async ({ page }) => {
    await page.setViewportSize(size);
    await openStart(page);
    await expect(page.getByRole("radio")).toHaveCount(6);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.locator("[data-slot='control-bar'], [data-stage], [data-log]")).toHaveCount(0);
    const settings = await page.locator("[data-slot='settings-button']").boundingBox();
    expect(Math.round(settings?.width ?? 0)).toBe(44);
    expect(Math.round(settings?.height ?? 0)).toBe(44);
    const editor = await page.locator("[data-slot='token-input-editor']").boundingBox();
    expect(editor).not.toBeNull();
    expect((editor?.y ?? 0) + (editor?.height ?? 0)).toBeLessThanOrEqual(size.height);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expect
      .poll(async () => page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length))
      .toBe(0);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}

test("at 360 the In my words field sits one --space-2 above the log with no empty band", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openStart(page);
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  await page.getByRole("radio", { name: "In my words", exact: true }).first().click();
  await expect(page.locator("[data-slot='note-field']")).toBeVisible();
  const gap = await page.evaluate(() => {
    const note = document.querySelector("[data-slot='note-field']")?.getBoundingClientRect();
    const log = document.querySelector("[data-slot='log-strip']")?.getBoundingClientRect();
    const probe = document.createElement("i");
    probe.style.cssText = "display:block;width:var(--space-2)";
    document.body.append(probe);
    const space = probe.getBoundingClientRect().width;
    probe.remove();
    return { band: (log?.top ?? 0) - (note?.bottom ?? 0), space };
  });
  expect(gap.space).toBe(8);
  expect(Math.abs(gap.band - gap.space)).toBeLessThanOrEqual(1);
});
