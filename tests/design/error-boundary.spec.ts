import { expect, test, type Locator } from "@playwright/test";
import { errorCopy } from "../../apps/web/src/error-copy.js";
import { open, pressStart } from "./support.js";


async function expectLeastTarget(button: Locator) {
  await expect(button).toBeVisible();
  const box = await button.boundingBox();
  expect(box).not.toBeNull();
  if (box === null) return;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeGreaterThanOrEqual(44);
}

test("Reload remounts the app after a forced throw and keeps a saved session", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  await expect(page.getByRole("radio", { name: "Website", exact: true })).toBeChecked();
  await page.goto("/?force-error=throw");
  const panel = page.locator("[data-error-boundary='app']");
  await expect(panel).toContainText(errorCopy);
  await expect(page.getByRole("button", { name: "Reload", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Reload", exact: true }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Visualizer", exact: true })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Website", exact: true })).toBeChecked();
});

test("Retry re-imports a failed lazy view", async ({ page }) => {
  await open(page);
  await page.goto("/?force-error=import");
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  await pressStart(page);
  const panel = page.locator("[data-error-boundary='view']");
  await expect(panel).toContainText(errorCopy);
  await expect(page.getByRole("button", { name: "Retry", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry", exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "editing");
});

test("an invalid handoff shows the error copy and not a blank screen", async ({ page }) => {
  await open(page);
  await page.goto("/?force-error=handoff");
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "done");
  await expect(page.locator("[data-error-boundary]")).toContainText(errorCopy);
  await expect(page.locator(".handoff pre")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Visualizer", exact: true })).toBeVisible();
});

test("the handoff pre is a focusable region", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "done");
  const pre = page.locator(".handoff pre");
  await expect(pre).toHaveAttribute("role", "region");
  await expect(pre).toHaveAttribute("aria-label", "Handoff");
  await expect(pre).toHaveAttribute("tabindex", "0");
  await pre.focus();
  await expect(pre).toBeFocused();
});

test("Reload and Retry are at least 44 px at 1280, 390 and 320", async ({ page }) => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ]) {
    await page.setViewportSize(viewport);
    await open(page);
    await page.goto("/?force-error=throw");
    await expectLeastTarget(page.getByRole("button", { name: "Reload", exact: true }));
    await open(page);
    await page.goto("/?force-error=import");
    await page.getByRole("radio", { name: "Website", exact: true }).click();
    await pressStart(page);
    await expectLeastTarget(page.getByRole("button", { name: "Retry", exact: true }));
  }
});
