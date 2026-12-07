import { expect, test, type Page } from "@playwright/test";
import { open, pressStart } from "./support.js";

async function choose(page: Page, name: string) {
  const radio = page.getByRole("radio", { name, exact: true });
  if ((await radio.count()) === 0) await page.getByRole("button", { name: "Next", exact: true }).click();
  await radio.click();
}

test("at 1280x800 each Decided button sits fully above the log and is clickable", async ({ page }) => {
  const size = page.viewportSize();
  test.skip(size?.width !== 1280 || size.height !== 800, "desktop 1280x800 only");
  await open(page);
  for (const name of ["Web app", "Users", "Records", "A page"]) await choose(page, name);
  for (const view of ["editing", "choosingTools", "building", "done"] as const) {
    await pressStart(page);
    await expect(page.locator("[data-view]")).toHaveAttribute("data-view", view);
  }
  await expect
    .poll(async () =>
      page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length),
    )
    .toBe(0);
  const fit = await page.evaluate(() => {
    const log = document.querySelector("[data-log]");
    const buttons = [...document.querySelectorAll("[data-gap] button")].filter(
      (item) => item.textContent?.trim() === "Decided",
    );
    const titles = [...document.querySelectorAll("[data-gap][data-settled='false'] .gap-title")];
    if (!(log instanceof HTMLElement) || buttons.length === 0) {
      return { ok: false, reason: "missing log or buttons", page: 1, items: [] };
    }
    const logTop = log.getBoundingClientRect().top;
    const slop = 1;
    const items = [...buttons, ...titles].map((node) => {
      const box = node.getBoundingClientRect();
      const cx = box.left + box.width / 2;
      const cy = box.top + box.height / 2;
      const hit = document.elementFromPoint(cx, cy);
      const isButton = node.tagName === "BUTTON";
      return {
        kind: isButton ? "button" : "title",
        text: (node.textContent ?? "").trim(),
        top: box.top,
        bottom: box.bottom,
        inView: box.top >= -slop && box.bottom <= window.innerHeight + slop && box.left >= -slop && box.right <= window.innerWidth + slop,
        aboveLog: box.bottom <= logTop + slop,
        clickable: isButton ? hit === node || node.contains(hit) : true,
      };
    });
    return {
      ok: true,
      page: document.documentElement.scrollHeight - document.documentElement.clientHeight,
      logTop,
      items,
    };
  });
  expect(fit.ok).toBe(true);
  expect(fit.page).toBeLessThanOrEqual(1);
  expect(fit.items.filter((item) => item.kind === "button").length).toBeGreaterThan(0);
  for (const item of fit.items) {
    expect(item, item.text).toMatchObject({ inView: true, aboveLog: true, clickable: true });
  }
});
