import { expect, test, type Page } from "@playwright/test";

test("editing and tools fit the narrow viewport", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "narrow", "narrow project only");
  for (const mode of ["simple", "advanced"] as const) {
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    await page.getByRole("heading", { name: "Visualizer", exact: true }).waitFor();
    await page.getByRole("radio", { name: "Web app", exact: true }).click();
    if (mode === "advanced") {
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await page.getByRole("button", { name: "Advanced", exact: true }).click();
      await page.getByRole("button", { name: "Close", exact: true }).click();
    }
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "editing");
    await expect(page.locator(".board")).toBeVisible();
    await expect(page.locator(".edit-hint")).toBeVisible();
    await expectStageFits(page, ".board", ".edit-hint");
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "choosingTools");
    await expect(page.locator("[data-slot='preview-frame']")).toBeVisible();
    await expect(page.locator(".tool-list")).toBeVisible();
    await expectStageFits(page, "[data-slot='preview-frame']", ".tool-list");
  }
});

async function expectStageFits(page: Page, mockup: string, control: string) {
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  if (viewport === null) return;
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(viewport.width + 1);
  const mock = page.locator(mockup).first();
  const box = await mock.boundingBox();
  expect(box).not.toBeNull();
  if (box !== null) {
    expect(box.x).toBeGreaterThanOrEqual(-1);
    expect(box.y).toBeGreaterThanOrEqual(-1);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
  }
  const inner = await mock.evaluate((el) => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
  }));
  expect(inner.scrollWidth).toBeLessThanOrEqual(inner.clientWidth + 1);
  expect(inner.scrollHeight).toBeLessThanOrEqual(inner.clientHeight + 1);
  const held = await page.locator(control).boundingBox();
  expect(held).not.toBeNull();
  if (held !== null) {
    expect(held.x).toBeGreaterThanOrEqual(-1);
    expect(held.y).toBeGreaterThanOrEqual(-1);
    expect(held.x + held.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(held.y + held.height).toBeLessThanOrEqual(viewport.height + 1);
  }
}
