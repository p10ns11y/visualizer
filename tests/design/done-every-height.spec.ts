import { expect, test, type Page } from "@playwright/test";
import { narrow, open, pressStart } from "./support.js";

const sizes = [
  [1280, 800],
  [1024, 768],
  [721, 768],
  [1440, 900],
  [390, 844],
  [360, 740],
  [320, 640],
] as const;

async function choose(page: Page, name: string) {
  const radio = page.getByRole("radio", { name, exact: true });
  for (let step = 0; step < 4 && (await radio.count()) === 0; step += 1) {
    await page.getByRole("button", { name: "Next", exact: true }).click();
  }
  await radio.click();
}

async function still(page: Page) {
  await expect
    .poll(async () =>
      page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length),
    )
    .toBe(0);
}

async function misplaced(page: Page) {
  return page.evaluate(() => {
    const scrolls = window.innerWidth <= 720;
    const log = document.querySelector("[data-log]");
    const hand = document.querySelector(".handoff");
    const clip =
      hand instanceof HTMLElement && getComputedStyle(hand).overflowY !== "visible"
        ? hand.getBoundingClientRect().bottom
        : Number.POSITIVE_INFINITY;
    const nodes = [
      ...document.querySelectorAll("[data-gap]"),
      ...document.querySelectorAll("[data-gap][data-settled='false'] .gap-title"),
      ...[...document.querySelectorAll("[data-gap] button")].filter((node) => node.textContent?.trim() === "Decided"),
      ...document.querySelectorAll("[data-gap] [role='radio']"),
    ];
    const slop = 1;
    const bad = nodes.flatMap((node) => {
      if (scrolls) node.scrollIntoView({ block: "nearest", inline: "nearest" });
      const box = node.getBoundingClientRect();
      const logTop = Math.min(log instanceof HTMLElement ? log.getBoundingClientRect().top : Number.POSITIVE_INFINITY, clip);
      const hit = node.matches("[data-gap]") ? node : document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      const place = {
        inView:
          box.top >= -slop &&
          box.left >= -slop &&
          box.bottom <= window.innerHeight + slop &&
          box.right <= window.innerWidth + slop,
        aboveLog: box.bottom <= logTop + slop,
        reachable: hit !== null && (hit === node || node.contains(hit)),
      };
      if (place.inView && place.aboveLog && place.reachable) return [];
      return [{ text: (node.textContent ?? "").trim() || node.getAttribute("aria-label"), top: box.top, bottom: box.bottom, logTop, ...place }];
    });
    window.scrollTo(0, 0);
    return {
      count: nodes.length,
      radios: nodes.filter((node) => node.getAttribute("role") === "radio").length,
      page: scrolls ? 0 : document.documentElement.scrollHeight - document.documentElement.clientHeight,
      bad,
    };
  });
}

for (const [width, height] of sizes) {
  test(`at ${width}x${height} open-card titles, Decided, choice radios and cards clear the log and the viewport`, async ({ page }) => {
    test.skip(narrow(page) !== width <= 720, "each size runs in the project that matches its width");
    await page.setViewportSize({ width, height });
    await open(page);
    for (const name of ["Web app", "Users", "Records", "A page"]) await choose(page, name);
    for (const view of ["editing", "choosingTools", "building", "done"] as const) {
      await pressStart(page);
      await expect(page.locator("[data-view]")).toHaveAttribute("data-view", view);
    }
    await still(page);
    const opened = await misplaced(page);
    expect(opened.count).toBeGreaterThan(0);
    expect(opened.page).toBeLessThanOrEqual(1);
    expect(opened.bad).toEqual([]);

    await page.locator("[data-gap] button", { hasText: "Decided" }).first().click();
    await expect(page.locator("[data-gap][data-settled='true']")).toHaveCount(1);
    await still(page);
    const decided = await misplaced(page);
    expect(decided.radios).toBeGreaterThan(0);
    expect(decided.page).toBeLessThanOrEqual(1);
    expect(decided.bad).toEqual([]);
  });
}
