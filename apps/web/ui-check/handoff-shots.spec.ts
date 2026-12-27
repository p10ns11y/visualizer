import { mkdirSync } from "node:fs";
import path from "node:path";
import { emptySnapshot, type Snapshot } from "@p10ns11y/sdk";
import { expect, test, type Page } from "@playwright/test";

// Two-flow handoff (VIS-10) screenshots for review: UI_SHOTS=handoff UI_PORT=4321 pnpm --filter @p10ns11y/web check:ui
// Questions after Hand off (Start in agent, Export handoff), then the Local agent with the staged bundle attached.

const OUT = path.resolve(import.meta.dirname, "../../../docs/screenshots/pr196");
const THEMES = ["light", "dark"] as const;
const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
  { width: 360, height: 780 },
  { width: 320, height: 568 },
] as const;

const board: Snapshot = {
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
  diagramSpecs: {
    system: {
      version: 1,
      id: "system-board",
      title: "Bakery",
      type: "architecture",
      nodes: [
        { id: "web", label: "Web", role: "frontend" },
        { id: "api", label: "API", role: "backend" },
        { id: "db", label: "Orders", role: "database" },
      ],
      edges: [
        { id: "e1", from: "web", to: "api" },
        { id: "e2", from: "api", to: "db" },
      ],
    },
  },
};

mkdirSync(OUT, { recursive: true });
test.describe.configure({ mode: "serial" });

async function prepare(page: Page, theme: (typeof THEMES)[number], viewport: { width: number; height: number }) {
  await page.request.put("/runner/workspace/session", {
    data: { currentId: null, snapshot: board, updatedAt: Date.now() },
  });
  await page.addInitScript((next) => {
    localStorage.setItem("visualizer:theme", next);
    localStorage.removeItem("visualizer.stagedHandoff.v1");
  }, theme);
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

async function openQuestions(page: Page) {
  const hide = page.getByRole("button", { name: "Hide projects" }).first();
  if (await hide.isVisible().catch(() => false)) await hide.click();
  await page.getByRole("button", { name: "Questions", exact: true }).click();
  const aside = page.getByRole("complementary", { name: "Questions" });
  await expect(aside).toBeVisible();
  return aside;
}

for (const theme of THEMES) {
  for (const viewport of VIEWPORTS) {
    test(`handoff ${theme} ${viewport.width}`, async ({ page }) => {
      await prepare(page, theme, viewport);
      const aside = await openQuestions(page);
      const start = aside.getByRole("button", { name: "Start in agent" });
      const exportBtn = aside.getByRole("button", { name: "Export handoff" });
      await exportBtn.scrollIntoViewIfNeeded();
      await expect(start).toBeVisible();
      await expect(exportBtn).toBeVisible();
      await expect(aside.getByRole("button", { name: "Copy JSON" })).toBeVisible();
      for (const button of [start, exportBtn]) {
        const box = await button.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
      await noHorizontalOverflow(page);
      await page.screenshot({ path: path.join(OUT, `handoff-questions-${theme}-${viewport.width}.png`) });

      await start.click();
      const panel = page.getByRole("region", { name: "Local agent" });
      await expect(panel).toBeVisible();
      const card = panel.getByRole("region", { name: "Staged handoff" });
      await expect(card).toBeVisible();
      await expect(card.getByRole("list", { name: "Attached artifacts" })).toContainText("system.mmd");
      await expect(card.getByRole("switch")).toBeVisible();
      const clear = card.getByRole("button", { name: "Clear the staged handoff" });
      expect((await clear.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      const connectBar = panel.locator('[data-slot="agent-connect-bar"] button');
      await expect(connectBar).toBeInViewport();
      await page.waitForTimeout(150);
      await noHorizontalOverflow(page);
      await page.screenshot({ path: path.join(OUT, `handoff-agent-${theme}-${viewport.width}.png`) });
    });
  }
}
