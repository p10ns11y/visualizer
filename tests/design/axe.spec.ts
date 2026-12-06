import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { narrow, open } from "./support.js";

const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];

async function expectClean(page: Page) {
  await expect
    .poll(async () =>
      page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length),
    )
    .toBe(0);
  const results = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(results.violations).toEqual([]);
}

test("asking is empty of violations", async ({ page }) => {
  await open(page);
  await expectClean(page);
});

test("a filled ask is empty of violations", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "Web app", exact: true }).click();
  if (narrow(page)) await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("radio", { name: "Users", exact: true }).click();
  await expectClean(page);
});

test("settings is empty of violations", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await expectClean(page);
});

test("editing is empty of violations", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "editing");
  await expectClean(page);
});

test("done is empty of violations", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "done");
  await expectClean(page);
});
