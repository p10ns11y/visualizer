import { expect, test } from "@playwright/test";
import { narrow, open } from "./support.js";

test("the newest log line sits fully inside the strip", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "editing");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-motion", "paused");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-motion", "live");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "choosingTools");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "building");
  await expect
    .poll(async () =>
      page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length),
    )
    .toBe(0);
  const fit = await page.evaluate(() => {
    const log = document.querySelector("[data-log]");
    const last = document.querySelector("[data-log] li:last-child");
    const main = document.querySelector("main");
    if (!(log instanceof HTMLElement) || !(last instanceof HTMLElement) || !(main instanceof HTMLElement)) {
      return { inside: false, height: 0, text: "", page: 1, main: 1 };
    }
    const edge = log.getBoundingClientRect();
    const box = last.getBoundingClientRect();
    const slop = 1;
    return {
      inside:
        box.width > 1 &&
        box.height > 1 &&
        box.left >= edge.left - slop &&
        box.right <= edge.right + slop &&
        box.top >= edge.top - slop &&
        box.bottom <= edge.bottom + slop,
      height: edge.height,
      text: last.querySelector(".log-text")?.textContent ?? "",
      page: document.documentElement.scrollHeight - document.documentElement.clientHeight,
      main: main.scrollHeight - main.clientHeight,
    };
  });
  expect(fit.text).toBe("START choosing tools to building");
  expect(fit.inside).toBe(true);
  expect(Math.abs(fit.height - (narrow(page) ? 34 : 42))).toBeLessThanOrEqual(1);
  expect(fit.page).toBeLessThanOrEqual(1);
  expect(fit.main).toBeLessThanOrEqual(1);
});
