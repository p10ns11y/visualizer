import { emptySnapshot, type Snapshot } from "@p10ns11y/sdk";
import { expect, test, type Page } from "@playwright/test";
import { buildShellGeometryCircuit, evalNamed } from "../src/shell/geometry-kernel";

const THEMES = ["light", "dark"] as const;
const WIDTHS = [320, 359, 360, 390, 768, 1024, 1280] as const;
const HEIGHT_FOR: Record<(typeof WIDTHS)[number], number> = {
  320: 568,
  359: 780,
  360: 780,
  390: 844,
  768: 1024,
  1024: 768,
  1280: 800,
};

const handedOffBoard: Snapshot = {
  ...emptySnapshot(),
  text: "A web app for a neighborhood bakery to take pre-orders",
  type: "webApp",
  flow: "handedOff",
  answers: {
    who: { choice: "users", by: "human" },
    hold: { choice: "records", by: "human" },
    reach: { choice: "page", by: "human" },
  },
  decisions: [{ card: "auth", choice: "email", by: "human", seq: 1 }],
  items: [{ id: "f1", sheet: "app", kind: "frame", x: 40, y: 40, w: 360, h: 240, text: "Order" }],
};

async function prepare(page: Page, theme: (typeof THEMES)[number], width: number, height: number) {
  await page.request.put("/runner/workspace/session", {
    data: { currentId: null, snapshot: null },
  });
  await page.addInitScript((next) => {
    localStorage.setItem("visualizer:theme", next);
    localStorage.removeItem("visualizer.stagedHandoff.v1");
  }, theme);
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
}

async function measureShell(page: Page) {
  const shell = page.locator("[data-lcv-machine='board']");
  const header = page.locator(".shell-header");
  const start = header.locator(":scope > div").nth(0);
  const center = header.locator(":scope > div").nth(1);
  const end = header.locator(":scope > div").nth(2);
  const shellBox = await shell.boundingBox();
  const headerBox = await header.boundingBox();
  const startBox = await start.boundingBox();
  const centerBox = await center.boundingBox();
  const endBox = await end.boundingBox();
  expect(shellBox).not.toBeNull();
  expect(headerBox).not.toBeNull();
  return { shellBox, headerBox, startBox, centerBox, endBox };
}

function expectClose(actual: number, expected: number, label: string, tol = 1) {
  expect(Math.abs(actual - expected), `${label}: ${actual} vs ${expected}`).toBeLessThanOrEqual(tol);
}

/**
 * Seed the handed-off board on disk and reload into it.
 * The Start page saves its session 160 ms after a change, and that save can land after the seed
 * and put the empty Start session back on disk, so the reload would open Start and never show System.
 * Leaving for about:blank first unmounts Start and cancels that pending save. Clearing the tab's
 * session copy keeps the reload reading the seeded disk session.
 */
async function seedHandedOffAndReload(page: Page, board: Snapshot) {
  await page.evaluate(() => {
    try {
      sessionStorage.clear();
    } catch {
      /* storage unavailable */
    }
  });
  await page.goto("about:blank");
  const seeded = await page.request.put("/runner/workspace/session", {
    data: { currentId: null, snapshot: board, updatedAt: Date.now() },
  });
  expect(seeded.ok(), await seeded.text()).toBe(true);
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  // The board, not Start, must be showing before the test looks for System.
  await expect(page.getByRole("button", { name: "System", exact: true })).toBeVisible();
}

test.describe.configure({ mode: "serial" });

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    test(`geometry kernel 1px parity ${theme} ${width}`, async ({ page }) => {
      const height = HEIGHT_FOR[width];
      await prepare(page, theme, width, height);
      const measured = await measureShell(page);
      const { shellBox, headerBox, centerBox, endBox } = measured;
      if (!shellBox || !headerBox) return;

      const headerCenterW = centerBox?.width ?? 0;
      const headerEndW = endBox?.width ?? 36;
      const named = evalNamed(buildShellGeometryCircuit(), [width, height, headerCenterW, headerEndW, 0]);

      expectClose(shellBox.x, named["shell.x"], "shell.x");
      expectClose(shellBox.y, named["shell.y"], "shell.y");
      expectClose(shellBox.width, named["shell.w"], "shell.w");
      expectClose(shellBox.height, named["shell.h"], "shell.h");
      expectClose(headerBox.x, named["header.x"], "header.x");
      expectClose(headerBox.y, named["header.y"], "header.y");
      expectClose(headerBox.width, named["header.w"], "header.w");
      expectClose(headerBox.height, named["header.h"], "header.h");
    });
  }

  test(`geometry kernel zero static shift ${theme}`, async ({ page }) => {
    await prepare(page, theme, 1280, 800);
    const settings = page.getByRole("button", { name: "Settings" });
    const before = await settings.boundingBox();
    expect(before).not.toBeNull();
    await settings.click();
    const dialog = page.getByRole("dialog", { name: "Settings" });
    await expect(dialog).toBeVisible();
    const during = await settings.boundingBox();
    expect(during).not.toBeNull();
    if (before && during) {
      expect(Math.abs(during.x - before.x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(during.y - before.y)).toBeLessThanOrEqual(0.5);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    await seedHandedOffAndReload(page, handedOffBoard);
    await page.getByRole("button", { name: "System", exact: true }).click();
    const sysCanvas = page.locator("[data-archify-canvas='true']");
    await expect(sysCanvas).toBeVisible();
    const header = page.locator(".shell-header");
    const headerBefore = await header.boundingBox();
    const exportTrigger = sysCanvas.getByRole("button", { name: "Export diagram" });
    await exportTrigger.click();
    const exportPopover = page.locator("[aria-label='Export options']");
    await expect(exportPopover).toBeVisible();
    const headerDuring = await header.boundingBox();
    expect(headerBefore).not.toBeNull();
    expect(headerDuring).not.toBeNull();
    if (headerBefore && headerDuring) {
      expect(Math.abs(headerDuring.x - headerBefore.x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(headerDuring.y - headerBefore.y)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(headerDuring.width - headerBefore.width)).toBeLessThanOrEqual(0.5);
    }
  });
}
