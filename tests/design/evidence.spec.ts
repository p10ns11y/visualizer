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
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) animation.pause();
  });
  await page.screenshot({ path: "docs/evidence/d3/flourish-last-gap.png" });
});
