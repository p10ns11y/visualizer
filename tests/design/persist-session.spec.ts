import { expect, test } from "@playwright/test";
import { open } from "./support.js";

const storedSessionKey = "visualizer:state:v1";

test("reload restores work and Clear session clears it", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("button", { name: "Clear session", exact: true })).toBeDisabled();
  await page.getByRole("radio", { name: "Web app", exact: true }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "editing");
  await expect(page.getByRole("button", { name: "Clear session", exact: true })).toBeEnabled();
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "editing");
  await expect(page.locator("[data-answers]")).toHaveAttribute("data-answers", "what=webApp");
  await expect(page.getByRole("button", { name: "Clear session", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Clear session", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "asking");
  await expect(page.getByRole("radio", { name: "Web app", exact: true })).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Clear session", exact: true })).toBeDisabled();
  const stored = await page.evaluate((key) => window.localStorage.getItem(key), storedSessionKey);
  expect(stored).toBeNull();
  const width = page.viewportSize()?.width ?? 1280;
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(width + 1);
});

test("a corrupt or unknown stored session is ignored", async ({ page }) => {
  await open(page);
  await page.evaluate((key) => {
    window.localStorage.setItem(key, "{not-json");
  }, storedSessionKey);
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("[data-preview]")).toHaveAttribute("data-preview", "empty");
  await expect(page.getByRole("button", { name: "Clear session", exact: true })).toBeDisabled();
  const first = await page.evaluate((key) => window.localStorage.getItem(key), storedSessionKey);
  expect(first).toBeNull();

  await page.evaluate((key) => {
    window.localStorage.setItem(key, JSON.stringify({ version: 2, answers: { what: "webApp" } }));
  }, storedSessionKey);
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("[data-preview]")).toHaveAttribute("data-preview", "empty");
  await expect(page.getByRole("radio", { name: "Web app", exact: true })).not.toBeChecked();
  const second = await page.evaluate((key) => window.localStorage.getItem(key), storedSessionKey);
  expect(second).toBeNull();
});
