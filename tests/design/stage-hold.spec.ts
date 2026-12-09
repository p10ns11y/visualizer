import { expect, test, type Page } from "@playwright/test";
import { pressStart } from "./support.js";

function latch() {
  let open: (allow: boolean) => void = () => undefined;
  const pending = new Promise<boolean>((resolve) => {
    open = resolve;
  });
  return {
    pending,
    allow: () => open(true),
  };
}

async function expectHold(page: Page) {
  const hold = page.locator("[data-stage-hold]");
  await expect(hold).toBeVisible();
  expect((await hold.innerText()).trim().length).toBeGreaterThan(0);
  const view = await page.locator(".view").boundingBox();
  const box = await hold.boundingBox();
  expect(view).not.toBeNull();
  expect(box).not.toBeNull();
  if (view === null || box === null) return;
  expect(Math.abs(box.x - view.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.y - view.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.width - view.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.height - view.height)).toBeLessThanOrEqual(1);
  expect(box.height).toBeGreaterThan(200);
  const motion = await hold.evaluate((el) => getComputedStyle(el).animationName);
  expect(motion).toBe("none");
}

test("editing and tools keep a filled stage while their views load", async ({ page }) => {
  const edit = latch();
  const tools = latch();
  await page.route(/edit-view|tools-view/, async (route) => {
    const allow = /tools-view/.test(route.request().url()) ? await tools.pending : await edit.pending;
    if (allow) await route.continue();
    else await route.abort();
  });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole("heading", { name: "What do you want to make?", exact: true }).waitFor();
  await page.getByRole("radio", { name: "Web app", exact: true }).click();
  await page.getByRole("heading", { name: "Visualizer", exact: true }).waitFor();
  await pressStart(page);
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "editing");
  await expectHold(page);
  edit.allow();
  await expect(page.locator(".view > .edit")).toBeVisible();
  await expect(page.locator("[data-stage-hold]")).toHaveCount(0);
  await pressStart(page);
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "choosingTools");
  await expectHold(page);
  tools.allow();
  await expect(page.locator(".view > .tools")).toBeVisible();
  await expect(page.locator("[data-stage-hold]")).toHaveCount(0);
});
