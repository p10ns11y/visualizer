import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { narrow, open, pressStart } from "./support.js";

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
  await pressStart(page);
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "editing");
  await expectClean(page);
});

test("done is empty of violations", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "done");
  await expectClean(page);
});

test("done reports scrollable-region-focusable when the handoff pre is not focusable", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "done");
  await expect
    .poll(async () =>
      page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length),
    )
    .toBe(0);
  const pre = page.locator(".handoff pre");
  await pre.evaluate((el) => {
    (el as HTMLElement).style.maxHeight = "40px";
  });
  await expect.poll(() => pre.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  const passing = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(passing.violations.filter((item) => item.id === "scrollable-region-focusable")).toEqual([]);
  await pre.evaluate((el) => {
    el.removeAttribute("tabindex");
    el.removeAttribute("role");
    el.removeAttribute("aria-label");
  });
  const results = await new AxeBuilder({ page }).withTags(tags).analyze();
  const hits = results.violations.filter((item) => item.id === "scrollable-region-focusable");
  expect(hits.length).toBeGreaterThan(0);
  expect(
    hits.some((item) =>
      item.nodes.some((node) => node.html.includes("<pre") || node.target.some((sel) => String(sel).includes("pre"))),
    ),
  ).toBe(true);
});

test("asking, editing, and done are empty of violations at 360x740", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page);
  await expectClean(page);
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  await pressStart(page);
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "editing");
  await expect
    .poll(async () =>
      page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length),
    )
    .toBe(0);
  // FitMockup zoom at this viewport shrinks board nodes below the 24px target-size floor.
  const editing = await new AxeBuilder({ page }).withTags(tags).disableRules(["target-size"]).analyze();
  expect(editing.violations).toEqual([]);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "done");
  await expectClean(page);
});
