import { mkdirSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { findRawHex } from "./raw-hex";

const WIDTHS = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
  { width: 360, height: 800 },
  { width: 320, height: 568 },
] as const;

const THEMES = ["light", "dark"] as const;
const MOTIONS = ["no-preference", "reduce"] as const;

const POPULATED_HISTORY = {
  days: {
    "2026-12-03": [
      {
        id: "runner:t-1:r-1",
        source: "runner",
        kind: "session",
        start: "2026-12-03T09:15:00.000Z",
        end: "2026-12-03T09:42:00.000Z",
        title: "Scaffold studio landing page",
        agent: "claude",
        status: "finished",
        important: false,
        links: [],
      },
    ],
    "2026-12-09": [
      {
        id: "runner:t-2:r-1",
        source: "runner",
        kind: "session",
        start: "2026-12-09T13:10:00.000Z",
        end: "2026-12-09T13:35:00.000Z",
        title: "Audit calendar keyboard navigation",
        agent: "gemini",
        status: "finished",
        important: true,
        importantWhy: ["decision"],
        links: [],
      },
      {
        id: "decision:d-1",
        source: "decision",
        kind: "decision",
        start: "2026-12-09T14:00:00.000Z",
        title: "Use semantic gem tokens only",
        status: "approved",
        pinned: true,
        important: true,
        links: [],
      },
    ],
    "2026-12-16": [
      {
        id: "runner:t-3:r-1",
        source: "runner",
        kind: "session",
        start: "2026-12-16T10:05:00.000Z",
        end: "2026-12-16T10:28:00.000Z",
        title: "Refine Monthbook budget layout",
        agent: "grok",
        status: "finished",
        important: false,
        links: [],
      },
      {
        id: "note:n-1",
        source: "note",
        kind: "note",
        start: "2026-12-16T11:20:00.000Z",
        title: "Check narrow viewport targets",
        important: false,
        links: [],
      },
    ],
    "2026-12-18": [
      {
        id: "pulse:p-1",
        source: "pulse",
        kind: "pulse",
        start: "2026-12-18T08:30:00.000Z",
        title: "Weekly release readiness check",
        status: "ok",
        important: false,
        links: [],
      },
    ],
  },
  partial: [],
};

const EMPTY_HISTORY = {
  days: {},
  partial: [{ source: "runner", reason: "history is missing" }],
};

type RouteDef = {
  id: "board" | "history" | "history-populated" | "layout";
  path: string;
  fixture?: "empty" | "populated";
};

const ROUTES: readonly RouteDef[] = [
  { id: "board", path: "/" },
  { id: "history", path: "/#history/month/2026-12-01", fixture: "empty" },
  { id: "history-populated", path: "/#history/month/2026-12-01", fixture: "populated" },
  { id: "layout", path: "/layout-fixture.html" },
];

const TRACKED_AXE: Record<RouteDef["id"], ReadonlySet<string>> = {
  board: new Set(),
  history: new Set(),
  "history-populated": new Set(),
  layout: new Set(),
};

test("static raw hex scan", () => {
  expect(findRawHex(path.resolve(import.meta.dirname, "../src"))).toEqual([]);
});

for (const route of ROUTES) {
  for (const viewport of WIDTHS) {
    for (const theme of THEMES) {
      for (const motion of MOTIONS) {
        test(`${route.id} ${theme} ${viewport.width}x${viewport.height} ${motion}`, async ({ page }) => {
          await openRoute(page, route, theme, motion, viewport);
          const ratio = viewport.width >= 1024 ? 0.55 : 0.65;
          await expectInFirstViewport(page, "[data-slot='primary-content']", ratio);
          await expectNoHorizontalOverflow(page);
          if (route.id === "board") await expectStartScreenFits(page);
          await expectAtMostOnePrimaryCta(page);
          await expectNoInitialFocusRing(page);
          await expectWcag(page, route.id);
          if (motion === "reduce") await expectInstantMotion(page);
          if (route.id === "layout") await expectLayoutGeometry(page, viewport.width);
          if (route.id === "history" || route.id === "history-populated") {
            await expectPairedNav(page);
            await expectSharedLeftEdge(page, [
              "header",
              "[data-slot='toolbar-row']",
              "[data-slot='filter-bar']",
              "[data-slot='view-shell-content']",
            ]);
          }
          if (motion === "no-preference" && process.env.UI_SCREENSHOTS) {
            const dir = process.env.UI_SCREENSHOTS;
            mkdirSync(dir, { recursive: true });
            const tag = viewport.width === 1280 ? `${viewport.width}x${viewport.height}` : `${viewport.width}`;
            await page.screenshot({ path: path.join(dir, `pr1-${route.id}-${theme}-${tag}.png`) });
          }
          if (route.id === "layout" || route.id === "history" || route.id === "history-populated") {
            await expectOpenFiltersStillFit(
              page,
              route.id === "layout" ? "[data-slot='section-header']" : "#history-period",
            );
          }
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

for (const theme of THEMES) {
  for (const motion of MOTIONS) {
    test(`board ${theme} 1280x720 ${motion}`, async ({ page }) => {
      await openRoute(page, { id: "board", path: "/" }, theme, motion, { width: 1280, height: 720 });
      await expectInFirstViewport(page, "[data-slot='primary-content']", 0.55);
      await expectNoHorizontalOverflow(page);
      await expectStartScreenFits(page);
      await expectAtMostOnePrimaryCta(page);
      await expectNoInitialFocusRing(page);
      await expectWcag(page, "board");
      if (motion === "reduce") await expectInstantMotion(page);
      if (motion === "no-preference" && process.env.UI_SCREENSHOTS) {
        const dir = process.env.UI_SCREENSHOTS;
        mkdirSync(dir, { recursive: true });
        await page.screenshot({ path: path.join(dir, `pr1-board-${theme}-1280x720.png`) });
      }
    });
  }

  test(`board ${theme} 1280x800 with ProjectsSidebar open`, async ({ page }) => {
    await openRoute(page, { id: "board", path: "/" }, theme, "no-preference", { width: 1280, height: 800 });
    await page.getByRole("button", { name: "Monthbook" }).click();
    await page.getByRole("button", { name: "Back to the start" }).click();
    await expect(page.getByRole("complementary", { name: "Projects" })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectStartScreenFits(page, { sidebarOpen: true });
    await expectWcag(page, "board");
    if (process.env.UI_SCREENSHOTS) {
      const dir = process.env.UI_SCREENSHOTS;
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, `pr1-board-${theme}-1280x800-sidebar.png`) });
    }
  });
}

async function openRoute(
  page: Page,
  route: RouteDef,
  theme: (typeof THEMES)[number],
  motion: (typeof MOTIONS)[number],
  viewport: { width: number; height: number },
) {
  await page.addInitScript((next) => {
    localStorage.setItem("visualizer:theme", next);
  }, theme);
  await page.emulateMedia({ colorScheme: theme, reducedMotion: motion });
  await page.setViewportSize(viewport);
  if (route.fixture) {
    const body = JSON.stringify(route.fixture === "populated" ? POPULATED_HISTORY : EMPTY_HISTORY);
    await page.route("**/runner/history?**", async (req) => {
      await req.fulfill({ status: 200, contentType: "application/json", body });
    });
  }
  await page.goto(route.path);
  await page.evaluate(() => document.fonts.ready);
  if (route.fixture === "empty") {
    await page.getByText("No history yet. Sessions are saved from now on.").waitFor();
  } else if (route.fixture === "populated") {
    await page
      .getByText("Loading history…")
      .waitFor({ state: "detached" })
      .catch(() => undefined);
    await page.locator("[data-slot='primary-content'] button").first().waitFor();
  }
}

async function expectInFirstViewport(page: Page, selector: string, maxRatio: number) {
  const target = page.locator(selector).first();
  await expect(target).toBeVisible();
  const box = await target.boundingBox();
  expect(box, selector).not.toBeNull();
  if (!box) return;
  const height = page.viewportSize()?.height ?? 0;
  expect(
    box.y,
    `${selector} top ${box.y}px > ${(maxRatio * height).toFixed(0)}px (${maxRatio} * ${height})`,
  ).toBeLessThan(maxRatio * height);
}

async function expectStartScreenFits(page: Page, options?: { sidebarOpen?: boolean }) {
  const measured = await page.evaluate(() => {
    const main = document.querySelector<HTMLElement>(".studio-start");
    const mainBox = main?.getBoundingClientRect() ?? null;
    const floats = [...document.querySelectorAll<HTMLElement>(".feature-float-item")].filter((el) => {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    const boxes = (selector: string) => {
      const el = document.querySelector<HTMLElement>(selector);
      return el ? el.getBoundingClientRect() : null;
    };
    const overlap = (a: DOMRect, b: DOMRect) =>
      a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
    const input = boxes("[data-slot='primary-content']");
    const how = boxes("[data-slot='how-it-works']");
    const types = boxes("[aria-label='App type']");
    const examples = boxes(".studio-examples");
    const collisions = floats.flatMap((el) => {
      const r = el.getBoundingClientRect();
      const hits: string[] = [];
      if (input && overlap(r, input)) hits.push("input");
      if (how && overlap(r, how)) hits.push("how-it-works");
      if (types && overlap(r, types)) hits.push("templates");
      if (examples && overlap(r, examples)) hits.push("examples");
      return hits.length ? [`${el.dataset.float}:${hits.join("+")}`] : [];
    });
    const floatCollisions: string[] = [];
    for (let i = 0; i < floats.length; i += 1) {
      const first = floats[i];
      if (!first) continue;
      const a = first.getBoundingClientRect();
      for (let j = i + 1; j < floats.length; j += 1) {
        const second = floats[j];
        if (!second) continue;
        const b = second.getBoundingClientRect();
        if (overlap(a, b)) floatCollisions.push(`${first.dataset.float}x${second.dataset.float}`);
      }
    }
    const floatClipped = floats.flatMap((el) => {
      if (!mainBox) return [];
      const r = el.getBoundingClientRect();
      if (
        r.top < mainBox.top - 1 ||
        r.bottom > mainBox.bottom + 1 ||
        r.left < mainBox.left - 1 ||
        r.right > mainBox.right + 1
      ) {
        return [el.dataset.float ?? "?"];
      }
      return [];
    });
    const viewportHeight = window.innerHeight;
    const clipped = (
      [
        ["input", input],
        ["examples", examples],
        ["how-it-works", how],
        ["templates", types],
      ] as const
    ).flatMap(([name, box]) => (box && (box.top < -1 || box.bottom > viewportHeight + 1) ? [name] : []));
    const headingsVisible = ["Templates", "Boilerplates"].every((label) => {
      const h = [...document.querySelectorAll<HTMLElement>("[aria-label='App type'] h2")].find(
        (n) => n.textContent?.trim() === label,
      );
      if (!h) return false;
      const st = getComputedStyle(h);
      const r = h.getBoundingClientRect();
      return st.display !== "none" && st.visibility !== "hidden" && r.width > 0 && r.height > 0;
    });
    const surface = document.querySelector<HTMLElement>("[data-surface-profile]");
    const surfaceProfile = surface?.dataset.surfaceProfile ?? null;
    const canEnterWorkspace = surface?.dataset.canEnterWorkspace ?? null;
    return {
      docScroll: document.documentElement.scrollHeight,
      docClient: document.documentElement.clientHeight,
      docWidth: document.documentElement.scrollWidth,
      docClientWidth: document.documentElement.clientWidth,
      mainScroll: main?.scrollHeight ?? 0,
      mainClient: main?.clientHeight ?? 0,
      mainWidth: mainBox?.width ?? 0,
      collisions,
      floatCollisions,
      floatClipped,
      clipped,
      headingsVisible,
      surfaceProfile,
      canEnterWorkspace,
      visibleFloats: floats.length,
      width: window.innerWidth,
    };
  });
  expect(measured.docScroll, `document scrollHeight ${measured.docScroll}`).toBeLessThanOrEqual(measured.docClient + 1);
  expect(measured.docWidth, `document scrollWidth ${measured.docWidth}`).toBeLessThanOrEqual(
    measured.docClientWidth + 1,
  );
  expect(measured.mainScroll, `start screen scrollHeight ${measured.mainScroll}`).toBeLessThanOrEqual(
    measured.mainClient + 1,
  );
  expect(measured.clipped, `anchors clipped out of the first viewport: ${measured.clipped.join(", ")}`).toEqual([]);
  expect(measured.collisions, `feature explainer collisions: ${measured.collisions.join(", ")}`).toEqual([]);
  expect(measured.floatCollisions, `float-on-float collisions: ${measured.floatCollisions.join(", ")}`).toEqual([]);
  expect(measured.floatClipped, `floats clipped outside .studio-start: ${measured.floatClipped.join(", ")}`).toEqual(
    [],
  );
  if (measured.width >= 768) {
    expect(measured.surfaceProfile).toBe("desktop");
    expect(measured.canEnterWorkspace).toBe("true");
    expect(measured.headingsVisible, "Templates and Boilerplates headings must remain visible").toBe(true);
  } else {
    expect(measured.surfaceProfile).toBe("mobile");
    expect(measured.canEnterWorkspace).toBe("false");
  }
  if (measured.mainWidth >= 1180 && !options?.sidebarOpen) {
    expect(measured.visibleFloats, "desktop start screen shows all 12 feature explainers").toBe(12);
  } else {
    expect(measured.visibleFloats, "narrow or sidebar-open start screens hide feature explainers cleanly").toBe(0);
  }
}

async function expectNoHorizontalOverflow(page: Page) {
  const measured = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    measured.scrollWidth,
    `scrollWidth ${measured.scrollWidth} innerWidth ${measured.innerWidth}`,
  ).toBeLessThanOrEqual(measured.innerWidth);
}

async function expectAtMostOnePrimaryCta(page: Page) {
  const count = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll<HTMLElement>(".bg-primary")];
    return nodes.filter((el) => {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }).length;
  });
  expect(count, `visible bg-primary CTAs: ${count}`).toBeLessThanOrEqual(1);
}

async function expectNoInitialFocusRing(page: Page) {
  const active = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body || el === document.documentElement) return null;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || (el instanceof HTMLElement && el.isContentEditable))
      return null;
    const style = getComputedStyle(el);
    const hasOutline = style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) > 0;
    const hasRing = style.boxShadow !== "none" && el.matches(":focus-visible");
    return hasOutline || hasRing ? `${el.tagName.toLowerCase()}#${el.id || "(no-id)"}` : null;
  });
  expect(active, `non-input element has visible initial focus ring: ${active}`).toBeNull();
}

async function expectWcag(page: Page, route: RouteDef["id"]) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const allowed = TRACKED_AXE[route];
  expect(results.violations.filter((v) => !allowed.has(v.id))).toEqual([]);
}

async function expectInstantMotion(page: Page) {
  const duration = await page
    .locator("button")
    .first()
    .evaluate((node) => getComputedStyle(node).transitionDuration);
  for (const part of duration.split(",")) expect(part.trim()).toBe("0s");
}

async function expectLayoutGeometry(page: Page, width: number) {
  const shell = page.locator("[data-slot='view-shell']");
  for (const cls of [/\bflex\b/, /\bh-dvh\b/, /\boverflow-hidden\b/, /\bp-3\b/]) await expect(shell).toHaveClass(cls);
  await expect(page.locator("[data-slot='toolbar-row']").first()).toHaveClass(/\bmin-h-9\b/);
  await expect(page.locator("[data-slot='toolbar-nav']")).toHaveClass(/\bflex-nowrap\b/);
  await expectSharedLeftEdge(page, [
    "[data-slot='toolbar-row']",
    "[data-slot='filter-bar']",
    "[data-slot='section-header']",
    "[data-slot='view-shell-content']",
  ]);
  for (const row of await page.locator("[data-slot='toolbar-row']").all()) {
    const heights: number[] = [];
    for (const control of await row.locator("button").all()) {
      const box = await control.boundingBox();
      if (box) heights.push(box.height);
    }
    if (heights.length >= 2) expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
  }
  await expectPairedNav(page);
  if (width <= 599) await expectTouchTargets(shell);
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
  const [a, b] = [await previous.boundingBox(), await next.boundingBox()];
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

async function expectOpenFiltersStillFit(page: Page, headerSelector: string) {
  const toggle = page.getByRole("button", { name: /^Filters,/ });
  if ((await toggle.count()) === 0) return;
  await toggle.click();
  await expectNoHorizontalOverflow(page);
  // Expanded inline filter rows wrap past 568px at 44px touch targets on 320px; keep the header anchored.
  await expectInFirstViewport(page, headerSelector, 1);
}

async function expectTouchTargets(page: Page | ReturnType<Page["locator"]>) {
  const buttons = page.locator("button:visible");
  const count = await buttons.count();
  for (let i = 0; i < count; i += 1) {
    const box = await buttons.nth(i).boundingBox();
    if (!box || box.width === 0 || box.height === 0) continue;
    const name = (await buttons.nth(i).getAttribute("aria-label")) ?? (await buttons.nth(i).textContent()) ?? undefined;
    expect(box.height, name).toBeGreaterThanOrEqual(44);
    expect(box.width, name).toBeGreaterThanOrEqual(44);
  }
}
