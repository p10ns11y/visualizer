import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { findRawHex } from "./raw-hex";

const WIDTHS = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
  { width: 360, height: 800 },
  { width: 320, height: 568 },
] as const;

const THEMES = ["light", "dark"] as const;
const MOTIONS = ["no-preference", "reduce"] as const;

const ROUTES = [
  { id: "board", path: "/", first: "h1" },
  { id: "history", path: "/#history/month/2026-12-01", first: "#history-period" },
  { id: "layout", path: "/layout-fixture.html", first: "[data-slot='section-header']" },
] as const;

test("static raw hex scan", () => {
  const root = path.resolve(import.meta.dirname, "../src");
  expect(findRawHex(root)).toEqual([]);
});

for (const route of ROUTES) {
  for (const viewport of WIDTHS) {
    for (const theme of THEMES) {
      for (const motion of MOTIONS) {
        test(`${route.id} ${theme} ${viewport.width}x${viewport.height} ${motion}`, async ({ page }) => {
          await openRoute(page, route.path, theme, motion, viewport);
          await expectInFirstViewport(page, route.first);
          await expectNoHorizontalOverflow(page);
          await expectWcag(page, route.id);
          if (motion === "reduce") await expectInstantMotion(page);
          if (route.id === "layout") await expectLayoutGeometry(page, viewport.width);
          if (route.id === "history") {
            await expectPairedNav(page);
            await expectSharedLeftEdge(page, ["header", "[data-slot='toolbar-row']", "[data-slot='filter-bar']", "[data-slot='view-shell-content']"]);
          }
          if (motion === "no-preference" && process.env.UI_SCREENSHOTS) {
            const dir = process.env.UI_SCREENSHOTS;
            mkdirSync(dir, { recursive: true });
            await page.screenshot({ path: path.join(dir, `pr1-${route.id}-${theme}-${viewport.width}.png`) });
          }
          if (route.id === "layout" || route.id === "history") await expectOpenFiltersStillFit(page, route.first);
          if (viewport.width <= 599) {
            await page.waitForFunction(() => {
              const role = document.documentElement.dataset.role;
              return role === "mobile" || role === "tablet";
            });
            await expectTouchTargets(page);
          }
        });
      }
    }
  }
}

async function openRoute(
  page: Page,
  url: string,
  theme: (typeof THEMES)[number],
  motion: (typeof MOTIONS)[number],
  viewport: { width: number; height: number },
) {
  await page.addInitScript((next) => {
    localStorage.setItem("visualizer:theme", next);
  }, theme);
  await page.emulateMedia({ colorScheme: theme, reducedMotion: motion });
  await page.setViewportSize(viewport);
  if (url.includes("#history")) {
    await page.route("**/runner/history?**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ days: {}, partial: [{ source: "runner", reason: "history is missing" }] }),
      });
    });
  }
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  if (url.includes("#history")) {
    await page.getByText("No history yet. Sessions are saved from now on.").waitFor();
  }
}

async function expectInFirstViewport(page: Page, selector: string) {
  const target = page.locator(selector).first();
  await expect(target).toBeVisible();
  const box = await target.boundingBox();
  expect(box, selector).not.toBeNull();
  if (!box) return;
  const height = page.viewportSize()?.height ?? 0;
  expect(box.y, `${selector} top ${box.y} viewport ${height}`).toBeLessThan(height);
}

async function expectNoHorizontalOverflow(page: Page) {
  const measured = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(measured.scrollWidth, `scrollWidth ${measured.scrollWidth} innerWidth ${measured.innerWidth}`).toBeLessThanOrEqual(measured.innerWidth);
}

// Pre-existing WCAG 2.5.3 label-content-name-mismatch on the board, which this change does not rebuild.
// Board project cards: aria-label is "Name, Kind" (Kiln & Co., Website) while the visible name omits the kind.
// History filter counts are rendered in the control, so the accessible name starts with that visible text.
// The layout fixture has no exception.
const TRACKED_AXE: Record<(typeof ROUTES)[number]["id"], ReadonlySet<string>> = {
  board: new Set(["label-content-name-mismatch"]),
  history: new Set(),
  layout: new Set(),
};

async function expectWcag(page: Page, route: (typeof ROUTES)[number]["id"]) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const allowed = TRACKED_AXE[route];
  const fresh = results.violations.filter((violation) => !allowed.has(violation.id));
  expect(fresh).toEqual([]);
}

async function expectInstantMotion(page: Page) {
  const duration = await page.locator("button").first().evaluate((node) => getComputedStyle(node).transitionDuration);
  for (const part of duration.split(",")) {
    expect(part.trim()).toBe("0s");
  }
}

async function expectLayoutGeometry(page: Page, width: number) {
  await expect(page.locator("[data-slot='view-shell']")).toHaveClass(/\bflex\b/);
  await expect(page.locator("[data-slot='view-shell']")).toHaveClass(/\bh-dvh\b/);
  await expect(page.locator("[data-slot='view-shell']")).toHaveClass(/\boverflow-hidden\b/);
  await expect(page.locator("[data-slot='view-shell']")).toHaveClass(/\bp-3\b/);
  await expect(page.locator("[data-slot='toolbar-row']").first()).toHaveClass(/\bmin-h-9\b/);
  await expect(page.locator("[data-slot='toolbar-nav']")).toHaveClass(/\bflex-nowrap\b/);

  const edges = ["[data-slot='toolbar-row']", "[data-slot='filter-bar']", "[data-slot='section-header']", "[data-slot='view-shell-content']"];
  const xs: number[] = [];
  for (const selector of edges) {
    const box = await page.locator(selector).first().boundingBox();
    expect(box, selector).not.toBeNull();
    if (box) xs.push(box.x);
  }
  expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(1);

  for (const row of await page.locator("[data-slot='toolbar-row']").all()) {
    const heights: number[] = [];
    for (const control of await row.locator("button").all()) {
      const box = await control.boundingBox();
      if (!box) continue;
      heights.push(box.height);
    }
    if (heights.length < 2) continue;
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
  }

  await expectPairedNav(page);
  if (width <= 599) await expectTouchTargets(page.locator("[data-slot='view-shell']"));
}

async function expectSharedLeftEdge(page: Page, selectors: string[]) {
  const xs: number[] = [];
  for (const selector of selectors) {
    const box = await page.locator(selector).first().boundingBox();
    expect(box, selector).not.toBeNull();
    if (box) xs.push(box.x);
  }
  expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(1);
}

async function expectPairedNav(page: Page) {
  const previous = page.getByRole("button", { name: "Previous" });
  const next = page.getByRole("button", { name: "Next" });
  if ((await previous.count()) === 0) return;
  const a = await previous.boundingBox();
  const b = await next.boundingBox();
  expect(a).not.toBeNull();
  expect(b).not.toBeNull();
  if (!a || !b) return;
  expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1);
  const width = page.viewportSize()?.width ?? 0;
  expect(a.x).toBeGreaterThanOrEqual(0);
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(a.x + a.width).toBeLessThanOrEqual(width + 1);
  expect(b.x + b.width).toBeLessThanOrEqual(width + 1);
}

async function expectOpenFiltersStillFit(page: Page, first: string) {
  const toggle = page.getByRole("button", { name: /^Filters,/ });
  if ((await toggle.count()) === 0) return;
  await toggle.click();
  await expectNoHorizontalOverflow(page);
  await expectInFirstViewport(page, first);
}

async function expectTouchTargets(page: Page | ReturnType<Page["locator"]>) {
  const buttons = page.locator("button:visible");
  const count = await buttons.count();
  for (let index = 0; index < count; index += 1) {
    const box = await buttons.nth(index).boundingBox();
    if (!box || box.width === 0 || box.height === 0) continue;
    const name = (await buttons.nth(index).getAttribute("aria-label")) ?? (await buttons.nth(index).textContent()) ?? undefined;
    expect(box.height, name).toBeGreaterThanOrEqual(44);
    expect(box.width, name).toBeGreaterThanOrEqual(44);
  }
}
