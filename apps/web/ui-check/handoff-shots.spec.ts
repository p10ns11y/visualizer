import { mkdirSync } from "node:fs";
import path from "node:path";
import { emptySnapshot, type Snapshot } from "@p10ns11y/sdk";
import { expect, test, type Locator, type Page } from "@playwright/test";

// Two-flow handoff (VIS-10) screenshots for review: UI_SHOTS=handoff UI_PORT=4321 pnpm --filter @p10ns11y/web check:ui
// Questions after Hand off at first paint (Handed off), then the Local agent with the staged bundle attached.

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

type Box = { top: number; bottom: number };

/**
 * The part of a scroll container a reader sees: its client box, narrowed by the whole-lines mask
 * (data-cut-top / data-cut-bottom, INV-023) when one is set.
 */
async function visibleBand(container: Locator): Promise<Box> {
  return container.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const top = el.getAttribute("data-cut-top");
    const bottom = el.getAttribute("data-cut-bottom");
    return {
      top: box.top + el.clientTop + (top === null ? 0 : Number(top)),
      bottom: box.top + el.clientTop + (bottom === null ? el.clientHeight : Number(bottom)),
    };
  });
}

/** Every text line box of an element, in viewport px. */
async function lineBoxes(target: Locator): Promise<Box[]> {
  return target.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return Array.from(range.getClientRects())
      .filter((r) => r.height >= 1 && r.width >= 1)
      .map((r) => ({ top: r.top, bottom: r.bottom }));
  });
}

const inside = (b: Box, band: Box) => b.top >= band.top - 0.5 && b.bottom <= band.bottom + 0.5;
const outside = (b: Box, band: Box) => b.bottom <= band.top + 0.5 || b.top >= band.bottom - 0.5;

/** Each line of `target` is either whole inside the container's visible band or wholly out of it. */
async function wholeOrHidden(container: Locator, target: Locator, what: string) {
  await expect
    .poll(async () => {
      const band = await visibleBand(container);
      const sliced = (await lineBoxes(target)).filter((l) => !inside(l, band) && !outside(l, band));
      return sliced.length ? `${what} sliced: ${JSON.stringify({ band, sliced })}` : "whole";
    })
    .toBe("whole");
}

/** A box (a row with its border) is whole inside the container's visible band or wholly out of it. */
async function boxWholeOrHidden(container: Locator, target: Locator, what: string) {
  await expect
    .poll(async () => {
      const band = await visibleBand(container);
      const box = await target.boundingBox();
      if (!box) return "whole";
      const b = { top: box.y, bottom: box.y + box.height };
      return inside(b, band) || outside(b, band) ? "whole" : `${what} peeks: ${JSON.stringify({ band, b })}`;
    })
    .toBe("whole");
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
      const scroller = aside.locator('[data-slot="questions-scroll"]');
      const status = aside.getByText(/\d+ of \d+ answered/);
      const helper = aside.getByText("One file with the IR JSON", { exact: false });
      // First paint starts at the top: capture "Handed off" before any scroll to Export handoff.
      const heading = aside.getByRole("heading", { name: "Handed off" });
      await expect(heading).toBeInViewport({ ratio: 1 });
      await wholeOrHidden(scroller, heading, "Handed off");
      await wholeOrHidden(scroller, status, "status line");
      await noHorizontalOverflow(page);
      await page.screenshot({ path: path.join(OUT, `handoff-questions-${theme}-${viewport.width}.png`) });
      await scroller.evaluate((port) => {
        const start = [...port.querySelectorAll("button")].find((button) =>
          (button.textContent ?? "").includes("Start in agent"),
        );
        start?.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
      await expect(exportBtn).toBeVisible();
      await wholeOrHidden(scroller, status, "status line");
      await wholeOrHidden(scroller, helper, "helper sentence");
      await expect(start).toBeVisible();
      await expect(exportBtn).toBeVisible();
      await expect(aside.getByRole("button", { name: "Copy JSON" })).toBeVisible();
      for (const button of [start, exportBtn]) {
        const box = await button.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
      await noHorizontalOverflow(page);

      await start.click();
      const panel = page.getByRole("region", { name: "Local agent" });
      await expect(panel).toBeVisible();
      const card = panel.getByRole("region", { name: "Staged handoff" });
      await expect(card).toBeVisible();
      await expect(card.getByRole("list", { name: "Attached artifacts" })).toContainText("system.mmd");
      const sw = card.getByRole("switch");
      await expect(sw).toBeVisible();
      const trackBox = await sw.boundingBox();
      const thumbBox = await sw.locator('[data-slot="switch-thumb"]').boundingBox();
      expect(trackBox, "switch track box").not.toBeNull();
      expect(thumbBox, "switch thumb box").not.toBeNull();
      if (trackBox && thumbBox) {
        expect(thumbBox.x).toBeGreaterThanOrEqual(trackBox.x - 0.25);
        expect(thumbBox.x + thumbBox.width).toBeLessThanOrEqual(trackBox.x + trackBox.width + 0.25);
        expect(thumbBox.y).toBeGreaterThanOrEqual(trackBox.y - 0.25);
        expect(thumbBox.y + thumbBox.height).toBeLessThanOrEqual(trackBox.y + trackBox.height + 0.25);
      }
      // The state word shows whole at every width; the file count gives way first.
      const state = card.locator('[data-slot="staged-state"]');
      await expect(state).toHaveText("Handoff attached");
      // Measured against the clipping line box: an ellipsis or a wrap onto the hidden line both fail.
      const fit = await state.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const clip = (el.closest("p") ?? el).getBoundingClientRect();
        return { right: r.right - clip.right, left: clip.left - r.left, below: r.bottom - clip.bottom };
      });
      expect(Math.max(fit.right, fit.left), `Handoff attached truncated ${JSON.stringify(fit)}`).toBeLessThanOrEqual(
        0.5,
      );
      expect(fit.below, `Handoff attached wrapped out of view ${JSON.stringify(fit)}`).toBeLessThanOrEqual(0.5);
      await expect(state).toBeInViewport({ ratio: 1 });
      // The selected harness shows whole before Connect, and no next row peeks at the list's edges.
      const list = panel.locator('[data-slot="agent-scroll"]');
      const rows = list.getByRole("radio", { includeHidden: true });
      const selectedRow = list.locator('[role="radio"][aria-checked="true"]');
      await expect(selectedRow).toBeInViewport({ ratio: 1 });
      const selectedBand = await visibleBand(list);
      const selectedBox = (await selectedRow.boundingBox()) ?? { y: 0, height: 0 };
      expect(
        inside({ top: selectedBox.y, bottom: selectedBox.y + selectedBox.height }, selectedBand),
        `selected harness row hidden: ${JSON.stringify({ selectedBand, selectedBox })}`,
      ).toBe(true);
      for (let i = 0; i < (await rows.count()); i++) await boxWholeOrHidden(list, rows.nth(i), `harness row ${i}`);
      const clear = card.getByRole("button", { name: "Clear the staged handoff" });
      expect((await clear.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      const connectBar = panel.locator('[data-slot="agent-connect-bar"] button');
      await page.waitForTimeout(150);
      await expect(connectBar).toBeInViewport({ ratio: 1 });
      await noHorizontalOverflow(page);
      await page.screenshot({ path: path.join(OUT, `handoff-agent-${theme}-${viewport.width}.png`) });
    });
  }
}
