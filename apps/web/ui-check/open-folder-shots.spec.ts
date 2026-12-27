import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// Open folder (VIS-17) screenshots for review: UI_SHOTS=1 UI_PORT=4328 pnpm --filter @p10ns11y/web check:ui
// Empty start screen with the Open folder entry, then the hydrated non-Visualizer codebase (Design choice).

const OUT = path.resolve(import.meta.dirname, "../../../docs/screenshots/pr203");
const THEMES = ["light", "dark"] as const;
const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
  { width: 360, height: 780 },
  { width: 320, height: 568 },
] as const;

const fixture = (() => {
  const root = path.join(mkdtempSync(path.join(tmpdir(), "of-shots-")), "acme-shop");
  mkdirSync(path.join(root, "src"), { recursive: true });
  mkdirSync(path.join(root, "server"));
  writeFileSync(
    path.join(root, "package.json"),
    JSON.stringify({
      name: "acme-shop",
      scripts: { dev: "vite" },
      dependencies: { react: "19.0.0", express: "5.0.0", pg: "8.0.0", "@mui/material": "7.0.0", stripe: "17.0.0" },
    }),
  );
  return root;
})();

mkdirSync(OUT, { recursive: true });
test.describe.configure({ mode: "serial" });

async function prepare(page: Page, theme: (typeof THEMES)[number], viewport: { width: number; height: number }) {
  await page.request.put("/runner/workspace/session", {
    data: { currentId: null, snapshot: null, updatedAt: Date.now() },
  });
  await page.addInitScript((next) => localStorage.setItem("visualizer:theme", next), theme);
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  await page.setViewportSize(viewport);
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
}

async function noHorizontalOverflow(page: Page) {
  const { scroll, inner } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(scroll, `scrollWidth ${scroll} innerWidth ${inner}`).toBeLessThanOrEqual(inner);
}

for (const theme of THEMES) {
  for (const viewport of VIEWPORTS) {
    test(`empty ${theme} ${viewport.width}`, async ({ page }) => {
      await prepare(page, theme, viewport);
      const entry = page.getByRole("button", { name: "Open folder" }).first();
      await expect(entry).toBeVisible();
      const box = await entry.boundingBox();
      if (viewport.width <= 599) expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      await noHorizontalOverflow(page);
      await page.screenshot({ path: path.join(OUT, `open-folder-empty-${theme}-${viewport.width}.png`) });
    });
  }
}

for (const theme of THEMES) {
  for (const viewport of VIEWPORTS) {
    test(`choice ${theme} ${viewport.width}`, async ({ page }) => {
      // Below 768 px the start screen shows the latest session instead, so open at desktop width, then resize.
      const openAt = viewport.width >= 768 ? viewport : VIEWPORTS[0];
      await prepare(page, theme, openAt);
      const back = page.getByRole("button", { name: "Back to the start" }).first();
      if (await back.isVisible().catch(() => false)) await back.click();
      await page.getByRole("button", { name: "Open folder" }).first().click();
      const field = page.getByLabel("Folder path");
      await expect(field).toBeVisible();
      await field.fill(fixture);
      await page.getByRole("button", { name: "Open", exact: true }).click();
      await expect(page.locator('[data-slot="design-choice"]')).toBeVisible();
      await expect(page.locator('[data-slot="folder-bar"]')).toContainText("acme-shop");
      await page.setViewportSize(viewport);
      await page.waitForTimeout(250);
      await noHorizontalOverflow(page);
      await page.screenshot({ path: path.join(OUT, `open-folder-choice-${theme}-${viewport.width}.png`) });
    });
  }
}
