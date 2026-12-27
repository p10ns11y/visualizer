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

/**
 * After a folder opens, the Local agent drawer still shows whole rows at short heights (INV-023):
 * the selected harness row sits inside its list's unmasked band, and the command plus Connect are
 * inside the viewport and unclipped by every ancestor.
 */
async function agentDrawerWhole(page: Page) {
  const panel = page.locator('section[aria-label="Local agent"]');
  await expect(panel).toBeVisible();
  await expect(panel.locator('[data-slot="agent-connect-bar"] code')).toHaveText("grok agent stdio");
  // Let useWholeLines settle after the resize.
  await page.waitForTimeout(150);
  const report = await panel.evaluate((root) => {
    const clipped = (el: Element) => {
      const r = el.getBoundingClientRect();
      let top = 0;
      let bottom = window.innerHeight;
      let left = 0;
      let right = window.innerWidth;
      for (let a = el.parentElement; a; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
        const b = a.getBoundingClientRect();
        top = Math.max(top, b.top);
        bottom = Math.min(bottom, b.bottom);
        left = Math.max(left, b.left);
        right = Math.min(right, b.right);
      }
      const whole = r.top >= top - 0.5 && r.bottom <= bottom + 0.5 && r.left >= left - 0.5 && r.right <= right + 0.5;
      return {
        whole,
        rect: [r.top, r.bottom, r.left, r.right].map(Math.round),
        clip: [top, bottom, left, right].map(Math.round),
      };
    };
    const list = root.querySelector<HTMLElement>('[data-slot="agent-scroll"]');
    const row = list?.querySelector<HTMLElement>("[data-checked]");
    const bar = root.querySelector<HTMLElement>('[data-slot="agent-connect-bar"]');
    const code = bar?.querySelector("code");
    const connect = bar?.querySelector("button");
    if (!list || !row || !code || !connect) return { missing: true } as const;
    const lb = list.getBoundingClientRect();
    const rb = row.getBoundingClientRect();
    const bandTop = Number(list.dataset.cutTop ?? 0);
    const bandBottom = Number(list.dataset.cutBottom ?? list.clientHeight);
    const rowTop = rb.top - lb.top;
    const rowBottom = rb.bottom - lb.top;
    return {
      missing: false,
      row: {
        text: row.textContent ?? "",
        whole: rowTop >= bandTop - 0.5 && rowBottom <= bandBottom + 0.5,
        rowTop: Math.round(rowTop),
        rowBottom: Math.round(rowBottom),
        band: [bandTop, bandBottom],
      },
      code: clipped(code),
      connect: clipped(connect),
    };
  });
  expect(report.missing, "Local agent list, selected row, command, and Connect render").toBe(false);
  if (report.missing) return;
  expect(report.row.whole, `selected harness row whole in its list band ${JSON.stringify(report.row)}`).toBe(true);
  expect(report.code.whole, `command unclipped ${JSON.stringify(report.code)}`).toBe(true);
  expect(report.connect.whole, `Connect unclipped ${JSON.stringify(report.connect)}`).toBe(true);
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
      if (viewport.width < 768) await agentDrawerWhole(page);
      await page.screenshot({ path: path.join(OUT, `open-folder-choice-${theme}-${viewport.width}.png`) });
    });
  }
}
