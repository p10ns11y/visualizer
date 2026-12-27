import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { findRawHex } from "./raw-hex";

const WIDTHS = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
  { width: 360, height: 800 },
  { width: 320, height: 568 },
] as const;

const THEMES = ["light", "dark"] as const;
const MOTIONS = ["no-preference", "reduce"] as const;

type RouteDef = {
  id: "board" | "layout";
  path: string;
};

const ROUTES: readonly RouteDef[] = [
  { id: "board", path: "/" },
  { id: "layout", path: "/layout-fixture.html" },
];

const TRACKED_AXE: Record<RouteDef["id"], ReadonlySet<string>> = {
  board: new Set(),
  layout: new Set(),
};

async function resetWorkspace(request: APIRequestContext) {
  const reply = await request.get("/runner/workspace");
  if (!reply.ok()) return;
  const body = (await reply.json()) as { projects?: { id?: unknown }[] };
  for (const project of body.projects ?? []) {
    if (typeof project.id === "string") {
      await request.post("/runner/workspace/forget", { data: { id: project.id } });
    }
  }
  await request.put("/runner/workspace/session", { data: { currentId: null, snapshot: null } });
}

test.beforeEach(async ({ request }) => {
  await resetWorkspace(request);
});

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
          if (route.id === "board") {
            await expectStartScreenFits(page);
            await expect(page.getByRole("button", { name: "History" })).toHaveCount(0);
          }
          await expectAtMostOnePrimaryCta(page);
          await expectNoInitialFocusRing(page);
          await expectWcag(page, route.id);
          if (motion === "reduce") await expectInstantMotion(page);
          if (route.id === "layout") await expectLayoutGeometry(page, viewport.width);
          if (motion === "no-preference" && process.env.UI_SCREENSHOTS) {
            const dir = process.env.UI_SCREENSHOTS;
            mkdirSync(dir, { recursive: true });
            const tag = viewport.width === 1280 ? `${viewport.width}x${viewport.height}` : `${viewport.width}`;
            await page.screenshot({ path: path.join(dir, `pr1-${route.id}-${theme}-${tag}.png`) });
          }
          if (route.id === "layout") {
            await expectOpenFiltersStillFit(page, "[data-slot='section-header']");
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

  test(`board ${theme} 1280x800 returning user shows Continue without Start Screen sidebar`, async ({ page }) => {
    await openRoute(page, { id: "board", path: "/" }, theme, "no-preference", { width: 1280, height: 800 });
    await page.getByRole("button", { name: "Monthbook" }).click();
    await expect(page.getByRole("complementary", { name: "Projects" })).toHaveCount(0);
    await page.getByRole("button", { name: /Show projects Workspace/ }).click();
    await expect(page.getByRole("complementary", { name: "Projects" })).toBeVisible();
    await page.getByRole("button", { name: "Back to the start" }).click();
    await expect(page.getByRole("complementary", { name: "Projects" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Continue / })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectStartScreenFits(page);
    await expectWcag(page, "board");
    if (process.env.UI_SCREENSHOTS) {
      const dir = process.env.UI_SCREENSHOTS;
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, `pr1-board-${theme}-1280x800-returning.png`) });
    }
  });
}

for (const theme of THEMES) {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 320, height: 568 },
  ] as const) {
    test(`settings ${theme} ${viewport.width}x${viewport.height} keeps Theme labels and close control readable`, async ({
      page,
    }) => {
      await openRoute(page, { id: "board", path: "/" }, theme, "no-preference", viewport);
      await page.getByRole("button", { name: "Settings" }).click();
      const themeGroup = page.getByRole("radiogroup", { name: "Theme" });
      await expect(themeGroup).toBeVisible();
      await expect(themeGroup.getByRole("radio", { name: "System" })).toBeVisible();
      await expect(themeGroup.getByRole("radio", { name: "Dark" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Close" })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await expectWcag(page, "board");
      if (process.env.UI_SCREENSHOTS) {
        const dir = process.env.UI_SCREENSHOTS;
        mkdirSync(dir, { recursive: true });
        const tag = viewport.width === 1280 ? `${viewport.width}x${viewport.height}` : `${viewport.width}`;
        await page.screenshot({ path: path.join(dir, `settings-${theme}-${tag}.png`) });
      }
    });
  }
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
  await page.goto(route.path);
  await page.evaluate(() => document.fonts.ready);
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
    const howItWorksVisible = (() => {
      const h = document.querySelector<HTMLElement>("[aria-label='How it works']");
      if (!h) return false;
      const st = getComputedStyle(h);
      const r = h.getBoundingClientRect();
      return st.display !== "none" && st.visibility !== "hidden" && r.width > 0 && r.height > 0;
    })();
    const archivedControlsPresent =
      document.querySelector("[aria-label='App type']") !== null ||
      [...document.querySelectorAll("button")].some((b) => b.textContent?.trim() === "Run a harness");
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
      howItWorksVisible,
      archivedControlsPresent,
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
    expect(measured.howItWorksVisible, "How it works strip must remain visible").toBe(true);
    expect(measured.archivedControlsPresent, "Archived Templates/Boilerplates/Run a harness stay hidden").toBe(false);
  } else {
    expect(measured.surfaceProfile).toBe("mobile");
    expect(measured.canEnterWorkspace).toBe("false");
  }
  expect(measured.visibleFloats, "archived feature explainers stay hidden cleanly").toBe(0);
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

async function openAgentBoard(page: Page, theme: "light" | "dark", viewport: { width: number; height: number }) {
  await page.addInitScript((next) => {
    localStorage.setItem("visualizer:theme", next);
    class FakeRec {
      continuous = false;
      interimResults = false;
      lang = "";
      onresult = null;
      onerror = null;
      start() {}
      stop() {}
    }
    const speechWindow = window as Window & {
      SpeechRecognition?: typeof FakeRec;
      webkitSpeechRecognition?: typeof FakeRec;
    };
    speechWindow.SpeechRecognition = FakeRec;
    speechWindow.webkitSpeechRecognition = FakeRec;
  }, theme);
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "no-preference" });
  await page.setViewportSize(viewport);
  await page.goto("/");
  const idea = page.getByRole("textbox", { name: "Describe the idea" });
  await idea.click();
  await page.keyboard.type("A website for a neighborhood bakery");
  await page.keyboard.press("Enter");
  await page.getByRole("radio", { name: "Website" }).click();
  await expect(page.locator("[data-lcv-machine='board']")).toBeVisible();
  const hide = page.getByRole("button", { name: "Hide projects" }).first();
  if (await hide.isVisible()) await hide.click();
  const agent = page.getByRole("button", { name: viewport.width >= 1024 ? "Local agent" : "Agent", exact: true });
  await agent.click();
  await expect(page.getByRole("region", { name: "Local agent" })).toBeVisible();
}

async function expectLocalAgentUnclipped(page: Page) {
  const measured = await page.evaluate(() => {
    const panel = document.querySelector<HTMLElement>("[data-lcv='runner']");
    const heading = panel?.querySelector("h2");
    const bar = document.querySelector<HTMLElement>("[data-slot='agent-full-view']");
    if (!panel || !heading) return null;
    const headingBox = heading.getBoundingClientRect();
    const panelBox = panel.getBoundingClientRect();
    const barBox = bar?.getBoundingClientRect();
    const barVisible = Boolean(bar && getComputedStyle(bar).display !== "none" && barBox && barBox.height > 0);
    const overlap = Boolean(
      barVisible &&
      barBox &&
      !(
        headingBox.bottom <= barBox.top + 0.5 ||
        barBox.bottom <= headingBox.top + 0.5 ||
        headingBox.right <= barBox.left + 0.5 ||
        barBox.right <= headingBox.left + 0.5
      ),
    );
    return {
      heading: {
        x: headingBox.x,
        y: headingBox.y,
        width: headingBox.width,
        height: headingBox.height,
      },
      clipped:
        headingBox.top < panelBox.top - 0.5 ||
        headingBox.bottom > panelBox.bottom + 0.5 ||
        headingBox.left < panelBox.left - 0.5 ||
        headingBox.right > panelBox.right + 0.5 ||
        headingBox.height < 16,
      overlap,
      barVisible,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });
  expect(measured).toBeTruthy();
  expect(measured?.clipped, JSON.stringify(measured)).toBe(false);
  expect(measured?.overlap, JSON.stringify(measured)).toBe(false);
  expect(measured?.scrollWidth ?? 0).toBeLessThanOrEqual(measured?.innerWidth ?? 0);
  return measured;
}

for (const theme of THEMES) {
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 360, height: 800 },
    { width: 390, height: 844 },
  ] as const) {
    test(`mobile ${theme} ${viewport.width}x${viewport.height} hides Full view and keeps Local agent unclipped`, async ({
      page,
    }) => {
      await openAgentBoard(page, theme, viewport);
      await expect(page.getByRole("button", { name: "Full view" })).toBeHidden();
      await expectLocalAgentUnclipped(page);
      await page.getByRole("button", { name: "Questions", exact: true }).click();
      await expect(page.getByRole("complementary", { name: "Questions" })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await expectSingleViewport(page);
      await page.getByRole("button", { name: "Agent", exact: true }).click();
      await expect(page.getByRole("region", { name: "Local agent" })).toBeVisible();
      await page.getByRole("button", { name: "Talk" }).click();
      await expect(page.getByRole("button", { name: "Allow listening" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Full view" })).toBeHidden();
      await expectLocalAgentUnclipped(page);
      await expectSingleViewport(page);
    });
  }

  test(`desktop ${theme} 1280x800 keeps Full view`, async ({ page }) => {
    await openAgentBoard(page, theme, { width: 1280, height: 800 });
    await expect(page.getByRole("button", { name: "Full view" })).toBeVisible();
  });

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1024, height: 1366 },
    { width: 960, height: 1440 },
  ] as const) {
    test(`board ${theme} ${viewport.width}x${viewport.height} toggles overlay drawers with zero canvas shift`, async ({
      page,
    }) => {
      await openRoute(page, { id: "board", path: "/" }, theme, "reduce", viewport);
      await page.getByRole("button", { name: "Monthbook" }).click();
      const canvas = page.locator("[data-lcv='preview']");
      await expect(canvas).toBeVisible();
      const hide = page.getByRole("button", { name: /Hide projects|Esc, hide projects/ }).first();
      if (await hide.isVisible()) await hide.click();

      const baseBox = await canvas.boundingBox();
      expect(baseBox).not.toBeNull();
      if (!baseBox) return;

      const sheetTab = page.getByRole("button", { name: "System", exact: true });
      const sheetBox = await sheetTab.boundingBox();
      const headerBox = await page.locator("header.shell-header").boundingBox();
      expect(sheetBox).not.toBeNull();
      expect(headerBox).not.toBeNull();
      if (!sheetBox || !headerBox) return;

      const assertUnshifted = async (label: string, drawer: ReturnType<Page["locator"]>) => {
        await expect(drawer).toBeVisible();
        const nextBox = await canvas.boundingBox();
        const drawerBox = await drawer.boundingBox();
        expect(nextBox, label).not.toBeNull();
        expect(drawerBox, label).not.toBeNull();
        if (!nextBox || !drawerBox) return;
        expect(Math.abs(nextBox.x - baseBox.x), `${label} canvas x`).toBeLessThanOrEqual(0.5);
        expect(Math.abs(nextBox.y - baseBox.y), `${label} canvas y`).toBeLessThanOrEqual(0.5);
        expect(Math.abs(nextBox.width - baseBox.width), `${label} canvas width`).toBeLessThanOrEqual(0.5);
        expect(Math.abs(nextBox.height - baseBox.height), `${label} canvas height`).toBeLessThanOrEqual(0.5);
        expect(drawerBox.y + drawerBox.height, `${label} clears sheet bar`).toBeLessThanOrEqual(sheetBox.y + 1);
        expect(drawerBox.y + drawerBox.height, `${label} clears shell header`).toBeLessThanOrEqual(headerBox.y + 1);
        await expectNoHorizontalOverflow(page);
        await expectSingleViewport(page);
      };

      await page.getByRole("button", { name: "Questions", exact: true }).click();
      await assertUnshifted("questions", page.getByRole("complementary", { name: "Questions" }));

      await page.getByRole("button", { name: "Local agent", exact: true }).click();
      await assertUnshifted("agent", page.getByRole("region", { name: "Local agent" }));

      await page.getByRole("button", { name: /Show projects Workspace/ }).click();
      await assertUnshifted("projects", page.getByRole("complementary", { name: "Projects" }));

      await page.keyboard.press("Escape");
      await expect(page.getByRole("complementary", { name: "Projects" })).toHaveCount(0);
      const finalBox = await canvas.boundingBox();
      expect(finalBox).not.toBeNull();
      if (finalBox) {
        expect(Math.abs(finalBox.x - baseBox.x)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(finalBox.width - baseBox.width)).toBeLessThanOrEqual(0.5);
      }
      await expectSingleViewport(page);
    });
  }

  test(`board ${theme} 1280x800 rapid Questions Agent Projects switches keep canvas still`, async ({ page }) => {
    await openRoute(page, { id: "board", path: "/" }, theme, "reduce", { width: 1280, height: 800 });
    await page.getByRole("button", { name: "Monthbook" }).click();
    const canvas = page.locator("[data-lcv='preview']");
    await expect(canvas).toBeVisible();
    const hide = page.getByRole("button", { name: /Hide projects|Esc, hide projects/ }).first();
    if (await hide.isVisible()) await hide.click();
    const baseBox = await canvas.boundingBox();
    expect(baseBox).not.toBeNull();
    if (!baseBox) return;

    await page.evaluate(() => {
      const host = window as Window & { __gcsCount?: number };
      host.__gcsCount = 0;
      const original = window.getComputedStyle.bind(window);
      window.getComputedStyle = ((elt: Element, pseudo?: string | null) => {
        host.__gcsCount = (host.__gcsCount ?? 0) + 1;
        return original(elt, pseudo);
      }) as typeof window.getComputedStyle;
    });

    await page.getByRole("button", { name: "Questions", exact: true }).click();
    await page.getByRole("button", { name: "Local agent", exact: true }).click();
    await page.getByRole("button", { name: /Show projects Workspace/ }).click();
    await page.getByRole("button", { name: "Questions", exact: true }).click();
    await page.getByRole("button", { name: "Local agent", exact: true }).click();

    const calls = await page.evaluate(() => (window as Window & { __gcsCount?: number }).__gcsCount ?? 0);
    expect(calls, "getComputedStyle during rapid tab switches").toBe(0);
    const nextBox = await canvas.boundingBox();
    expect(nextBox).not.toBeNull();
    if (!nextBox) return;
    expect(Math.abs(nextBox.x - baseBox.x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(nextBox.y - baseBox.y)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(nextBox.width - baseBox.width)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(nextBox.height - baseBox.height)).toBeLessThanOrEqual(0.5);
  });

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1024, height: 1366 },
    { width: 390, height: 844 },
  ] as const) {
    test(`board ${theme} ${viewport.width}x${viewport.height} centers blocking confirm and blocks background clicks`, async ({
      page,
    }) => {
      const openViewport = viewport.width < 768 ? { width: 1280, height: 800 } : viewport;
      await openRoute(page, { id: "board", path: "/" }, theme, "reduce", openViewport);
      await page.getByRole("button", { name: "Monthbook" }).click();
      await page.getByRole("button", { name: "Add a freehand sheet" }).click();
      const remove = page.getByRole("button", { name: /Remove / }).first();
      await expect(remove).toBeVisible();
      await remove.click();
      if (viewport.width < 768) await page.setViewportSize(viewport);
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toBeVisible();
      const box = await dialog.boundingBox();
      expect(box).not.toBeNull();
      if (!box) return;
      const view = page.viewportSize();
      expect(view).not.toBeNull();
      if (!view) return;
      const dialogCx = box.x + box.width / 2;
      const dialogCy = box.y + box.height / 2;
      expect(Math.abs(dialogCx - view.width / 2), "modal x center").toBeLessThanOrEqual(4);
      expect(Math.abs(dialogCy - view.height / 2), "modal y center").toBeLessThanOrEqual(4);

      await page.mouse.click(8, 8);
      await expect(dialog).toBeVisible();
      if (viewport.width >= 768) await expect(remove).toBeVisible();

      if (process.env.UI_SCREENSHOTS && theme && viewport.width) {
        const dir = process.env.UI_SCREENSHOTS;
        mkdirSync(dir, { recursive: true });
        await page.screenshot({
          path: path.join(dir, `sweep-c-modal-${theme}-${viewport.width}.png`),
        });
      }
      await page.keyboard.press("Escape");
    });
  }

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1024, height: 768 },
    { width: 390, height: 844 },
    { width: 360, height: 780 },
    { width: 320, height: 568 },
  ] as const) {
    test(`preview chrome ${theme} ${viewport.width}x${viewport.height} fits cleanly with WCAG AA and touch targets`, async ({
      page,
    }) => {
      const openViewport = viewport.width < 768 ? { width: 1280, height: 800 } : viewport;
      await openRoute(page, { id: "board", path: "/" }, theme, "reduce", openViewport);
      await page.getByRole("button", { name: "Kiln & Co." }).click();
      await page.getByRole("button", { name: "Preview", exact: true }).click();
      if (viewport.width < 768) {
        await page.setViewportSize(viewport);
        await page.waitForFunction(() => document.documentElement.dataset.role === "mobile");
      }

      const preview = page.getByRole("region", { name: "Preview" });
      await expect(preview).toBeVisible();
      const address = preview.locator("output[aria-label='Preview address']");
      await expect(address).toHaveText("/runner/examples/kiln");
      const tierChip = preview.locator("[data-slot='preview-tier-chip']");
      await expect(tierChip).toBeVisible();
      await expect(tierChip).toHaveText("Example");
      const picker = preview.getByRole("button", { name: "Preview source" });
      await expect(picker).toBeVisible();
      await expect(picker).toHaveAttribute("aria-haspopup", "menu");

      const frame = preview.locator("iframe[data-slot='app-preview']");
      await expect(frame).toHaveAttribute("sandbox", "allow-scripts");
      await expect(frame).toHaveAttribute("title", "Preview: Example, /runner/examples/kiln");

      const chipBox = await tierChip.boundingBox();
      const pickerBox = await picker.boundingBox();
      expect(chipBox).not.toBeNull();
      expect(pickerBox).not.toBeNull();
      if (chipBox && pickerBox) {
        expect(chipBox.x + chipBox.width).toBeLessThanOrEqual(viewport.width + 1);
        expect(pickerBox.x + pickerBox.width).toBeLessThanOrEqual(viewport.width + 1);
      }

      await expectNoHorizontalOverflow(page);
      await expectSingleViewport(page);
      if (viewport.width <= 599) {
        await expectTouchTargets(preview);
      }
      await expectWcag(page, "board");

      if (process.env.PR198_SCREENSHOTS) {
        const dir = process.env.PR198_SCREENSHOTS;
        mkdirSync(dir, { recursive: true });
        await page.screenshot({
          path: path.join(dir, `preview-chrome-${theme}-${viewport.width}.png`),
        });
      }

      await picker.click();
      const radios = page.getByRole("menuitemradio");
      await expect(radios.first()).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(picker).toBeFocused();
    });
  }

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1024, height: 768 },
  ] as const) {
    test(`workspace sources ${theme} ${viewport.width}x${viewport.height} lists all four disabled groups with WCAG AA`, async ({
      page,
    }) => {
      await openRoute(page, { id: "board", path: "/" }, theme, "reduce", viewport);
      await page.getByRole("button", { name: "Kiln & Co." }).click();
      await page.getByRole("button", { name: "Preview", exact: true }).click();
      await page.getByRole("button", { name: /Show projects Workspace/ }).click();

      const drawer = page.getByRole("complementary", { name: "Projects" });
      await expect(drawer).toBeVisible();
      const scrollRegion = drawer.getByRole("region", { name: "Workspace drawer" });
      await expect(scrollRegion).toBeVisible();
      await expect(scrollRegion).toHaveAttribute("tabindex", "0");

      const sources = page.getByRole("region", { name: "Sources" });
      await expect(sources).toBeVisible();
      for (const group of ["Design tools", "Review skills", "Codebase", "Preview"]) {
        await expect(sources.getByRole("list", { name: group })).toBeVisible();
      }
      await expect(sources.getByText("On this machine").first()).toBeVisible();
      await expect(sources.getByText("Cloud").first()).toBeVisible();
      await expect(sources.getByText("Disabled").first()).toBeVisible();

      const drawerBox = await drawer.boundingBox();
      const scrollBox = await scrollRegion.boundingBox();
      expect(drawerBox).not.toBeNull();
      expect(scrollBox).not.toBeNull();
      if (drawerBox && scrollBox) {
        expect(drawerBox.y + drawerBox.height).toBeLessThanOrEqual(viewport.height + 0.5);
        for (const label of [
          "Elyx CLI",
          "Figma MCP",
          "Workspace review skills",
          "Local repository",
          "Worked example preview",
          "Remote sandbox preview",
        ]) {
          const item = sources.locator("li[data-source-id]").filter({ hasText: label }).first();
          await expect(item, `source row ${label}`).toBeVisible();
          const box = await item.boundingBox();
          expect(box, `bounding box for ${label}`).not.toBeNull();
          if (box) {
            expect(box.height, `${label} unclipped row height`).toBeGreaterThanOrEqual(20);
            expect(box.y, `${label} inside viewport top`).toBeGreaterThanOrEqual(0);
            expect(box.y + box.height, `${label} inside viewport bottom`).toBeLessThanOrEqual(viewport.height + 0.5);
            expect(box.y, `${label} inside drawer top`).toBeGreaterThanOrEqual(drawerBox.y - 0.5);
            expect(box.y + box.height, `${label} inside drawer bottom`).toBeLessThanOrEqual(
              drawerBox.y + drawerBox.height + 0.5,
            );
            expect(box.y, `${label} inside scroll container top`).toBeGreaterThanOrEqual(scrollBox.y - 0.5);
            expect(box.y + box.height, `${label} inside scroll container bottom`).toBeLessThanOrEqual(
              scrollBox.y + scrollBox.height + 0.5,
            );
          }
        }
      }

      await expectNoHorizontalOverflow(page);
      await expectSingleViewport(page);
      await expectWcag(page, "board");

      if (process.env.PR198_SCREENSHOTS) {
        const dir = process.env.PR198_SCREENSHOTS;
        mkdirSync(dir, { recursive: true });
        await page.screenshot({
          path: path.join(dir, `workspace-sources-${theme}-${viewport.width}.png`),
        });
      }

      // Keyboard focus reaches the scrollable container via Tab (IC-17).
      const newAppBtn = drawer.getByRole("button", { name: "New app" });
      await newAppBtn.focus();
      let focusedScroll = false;
      for (let step = 0; step < 5; step += 1) {
        await page.keyboard.press("Tab");
        focusedScroll = await scrollRegion.evaluate((el) => document.activeElement === el);
        if (focusedScroll) break;
      }
      expect(focusedScroll, "Tab reaches keyboard-focusable workspace scroll region").toBe(true);
    });
  }

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1024, height: 768 },
    { width: 390, height: 844 },
    { width: 360, height: 780 },
    { width: 320, height: 568 },
  ] as const) {
    test(`system export menu ${theme} ${viewport.width}x${viewport.height} fits cleanly with WCAG AA, touch targets, and hex SVG + Mermaid`, async ({
      page,
    }) => {
      const openViewport = viewport.width < 768 ? { width: 1280, height: 800 } : viewport;
      await openRoute(page, { id: "board", path: "/" }, theme, "reduce", openViewport);
      await page.getByRole("button", { name: "Kiln & Co." }).click();
      await page.getByRole("button", { name: "System", exact: true }).click();
      if (viewport.width < 768) {
        await page.setViewportSize(viewport);
        await page.waitForFunction(() => document.documentElement.dataset.role === "mobile");
        await page.getByRole("button", { name: "Notes", exact: true }).click();
      }

      const canvas = page.locator("[data-archify-canvas='true']");
      await expect(canvas).toBeVisible();

      const trigger = canvas.getByRole("button", { name: "Export diagram" });
      await expect(trigger).toBeVisible();
      await trigger.click();

      const popover = page.locator("[aria-label='Export options']");
      await expect(popover).toBeVisible();
      await expect(popover.getByRole("button", { name: "Download SVG (.svg)", exact: true })).toBeVisible();
      await expect(popover.getByRole("button", { name: "Download Mermaid (.mmd)", exact: true })).toBeVisible();
      await expect(popover.getByRole("button", { name: "Copy Mermaid", exact: true })).toBeVisible();
      await expect(popover.getByRole("button", { name: "Copy IR JSON", exact: true })).toBeVisible();

      const popBox = await popover.boundingBox();
      expect(popBox).not.toBeNull();
      if (popBox) {
        expect(popBox.x).toBeGreaterThanOrEqual(-0.5);
        expect(popBox.y).toBeGreaterThanOrEqual(-0.5);
        expect(popBox.x + popBox.width).toBeLessThanOrEqual(viewport.width + 1);
        expect(popBox.y + popBox.height).toBeLessThanOrEqual(viewport.height + 1);

        const boxesOverlap = (
          a: { x: number; y: number; width: number; height: number },
          b: { x: number; y: number; width: number; height: number },
        ) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

        const composer = page.locator(".dock-surface").first();
        await expect(composer).toBeVisible();
        const composerBox = await composer.boundingBox();
        expect(composerBox, "composer bounding box").not.toBeNull();
        if (composerBox) {
          expect(boxesOverlap(popBox, composerBox), "export popover must not intersect composer").toBe(false);
          if (viewport.width === 320 && viewport.height === 568) {
            expect(
              popBox.y + popBox.height,
              `export popover bottom (${popBox.y + popBox.height}) must sit >= 8px above composer top (${composerBox.y})`,
            ).toBeLessThanOrEqual(composerBox.y - 8);
          }
        }

        const sendButton = page.locator("[data-dock-action='send']").first();
        await expect(sendButton).toBeVisible();
        const sendBox = await sendButton.boundingBox();
        expect(sendBox, "Send button bounding box").not.toBeNull();
        if (sendBox) {
          expect(boxesOverlap(popBox, sendBox), "export popover must not intersect Send button").toBe(false);
        }
      }

      await expectNoHorizontalOverflow(page);
      await expectSingleViewport(page);
      if (viewport.width <= 599) {
        await expectTouchTargets(canvas);
        await expectTouchTargets(popover);
      }
      await expectWcag(page, "board");

      if (process.env.PR202_SCREENSHOTS) {
        const dir = process.env.PR202_SCREENSHOTS;
        mkdirSync(dir, { recursive: true });
        await page.screenshot({
          path: path.join(dir, `export-menu-${theme}-${viewport.width}.png`),
        });
      }

      if (viewport.width === 1280) {
        const [svgDownload] = await Promise.all([
          page.waitForEvent("download"),
          popover.getByRole("button", { name: "Download SVG (.svg)", exact: true }).click(),
        ]);
        const svgPath = await svgDownload.path();
        expect(svgPath).toBeTruthy();
        if (svgPath) {
          const svgText = readFileSync(svgPath, "utf8");
          expect(svgText.startsWith("<svg ")).toBe(true);
          expect(svgText.includes("var(--")).toBe(false);
          expect(svgText.includes("rgba(")).toBe(false);
          expect(svgText.includes("color(srgb")).toBe(false);
          expect(svgText).toContain(theme === "dark" ? "#181611" : "#f2eee5");
        }

        await trigger.click();
        await expect(popover).toBeVisible();
        const [mmdDownload] = await Promise.all([
          page.waitForEvent("download"),
          popover.getByRole("button", { name: "Download Mermaid (.mmd)", exact: true }).click(),
        ]);
        const mmdPath = await mmdDownload.path();
        expect(mmdPath).toBeTruthy();
        if (mmdPath) {
          const mmdText = readFileSync(mmdPath, "utf8");
          expect(mmdText.startsWith("flowchart LR\n")).toBe(true);
        }
      } else {
        await page.keyboard.press("Escape");
        await expect(popover).toBeHidden();
      }
    });
  }
}

async function expectSingleViewport(page: Page) {
  const measured = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
  }));
  expect(
    measured.scrollHeight,
    `scrollHeight ${measured.scrollHeight} clientHeight ${measured.clientHeight}`,
  ).toBeLessThanOrEqual(measured.clientHeight + 1);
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
