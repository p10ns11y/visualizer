import { expect, test, type Page } from "@playwright/test";
import { open, pressStart } from "./support.js";

const sizes = [
  { width: 320, height: 568 },
  { width: 320, height: 640 },
  { width: 360, height: 740 },
] as const;

async function choose(page: Page, name: string) {
  const radio = page.getByRole("radio", { name, exact: true });
  if ((await radio.count()) === 0) await page.getByRole("button", { name: "Next", exact: true }).click();
  await radio.click();
}

async function reachBuilding(page: Page) {
  await open(page);
  for (const name of ["Web app", "Users", "Records", "A page"]) await choose(page, name);
  for (const view of ["editing", "choosingTools", "building"]) {
    await pressStart(page);
    await expect(page.locator("[data-view]")).toHaveAttribute("data-view", view);
  }
}

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "narrow", "phone widths only");
});

for (const size of sizes) {
  test(`Building rows keep Open visible and Done keeps Copy and Download in view at ${size.width}x${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await reachBuilding(page);
    const kicker = page.locator("[data-gap='auth'] .gap-kicker");
    await expect(kicker).toBeVisible();
    await expect(kicker).toHaveText("Open");
    await pressStart(page);
    await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "done");
    await expect(page.locator("[data-gap='auth'] .gap-kicker")).toBeVisible();
    const copy = await page.getByRole("button", { name: "Copy", exact: true }).boundingBox();
    const download = await page.getByRole("button", { name: "Download", exact: true }).boundingBox();
    expect(copy).not.toBeNull();
    expect(download).not.toBeNull();
    expect((copy?.y ?? 0) + (copy?.height ?? 0)).toBeLessThanOrEqual(size.height);
    expect((download?.y ?? 0) + (download?.height ?? 0)).toBeLessThanOrEqual(size.height);
    expect(copy?.height ?? 0).toBeGreaterThanOrEqual(44);
    const fill = await page
      .getByRole("button", { name: "Copy", exact: true })
      .evaluate((node) => getComputedStyle(node).backgroundColor);
    const clear = await page
      .getByRole("button", { name: "Clear session", exact: true })
      .evaluate((node) => getComputedStyle(node).backgroundColor);
    expect(fill).not.toBe(clear);
    const pre = await page.locator(".handoff pre").evaluate((node) => ({
      overflows: node.scrollHeight > node.clientHeight + 1,
      height: node.clientHeight,
    }));
    expect(pre.overflows).toBe(true);
  });
}
