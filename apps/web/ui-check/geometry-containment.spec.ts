import { mkdirSync } from "node:fs";
import path from "node:path";
import { emptySnapshot, type Snapshot } from "@p10ns11y/sdk";
import { expect, test, type Locator, type Page } from "@playwright/test";

const THEMES = ["light", "dark"] as const;
const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
  { width: 360, height: 780 },
  { width: 320, height: 568 },
] as const;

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

type Rect = { x: number; y: number; width: number; height: number };

function assertStrictlyContained(inner: Rect, outer: Rect, label: string, tolerance = 0.5) {
  expect(inner.width, `${label} width > 0`).toBeGreaterThan(0);
  expect(inner.height, `${label} height > 0`).toBeGreaterThan(0);
  expect(inner.x, `${label} left (${inner.x}) >= outer left (${outer.x})`).toBeGreaterThanOrEqual(outer.x - tolerance);
  expect(
    inner.x + inner.width,
    `${label} right (${inner.x + inner.width}) <= outer right (${outer.x + outer.width})`,
  ).toBeLessThanOrEqual(outer.x + outer.width + tolerance);
  expect(inner.y, `${label} top (${inner.y}) >= outer top (${outer.y})`).toBeGreaterThanOrEqual(outer.y - tolerance);
  expect(
    inner.y + inner.height,
    `${label} bottom (${inner.y + inner.height}) <= outer bottom (${outer.y + outer.height})`,
  ).toBeLessThanOrEqual(outer.y + outer.height + tolerance);
}

async function assertSwitchThumbContained(switchEl: Locator, expectedChecked: boolean, label: string) {
  await expect(switchEl).toHaveAttribute("aria-checked", expectedChecked ? "true" : "false");
  const thumb = switchEl.locator('[data-slot="switch-thumb"]');
  await expect(thumb).toBeVisible();
  const trackBox = await switchEl.boundingBox();
  const thumbBox = await thumb.boundingBox();
  expect(trackBox, `${label} track bounding box`).not.toBeNull();
  expect(thumbBox, `${label} thumb bounding box`).not.toBeNull();
  if (!trackBox || !thumbBox) return;

  assertStrictlyContained(thumbBox, trackBox, `${label} switch thumb`, 0.25);

  const trackCenter = trackBox.x + trackBox.width / 2;
  const thumbCenter = thumbBox.x + thumbBox.width / 2;
  if (expectedChecked) {
    expect(thumbCenter, `${label} checked thumb sits in right half`).toBeGreaterThan(trackCenter);
  } else {
    expect(thumbCenter, `${label} unchecked thumb sits in left half`).toBeLessThan(trackCenter);
  }
}

async function assertRadioIndicatorsContained(scope: Locator, label: string) {
  const radios = scope.locator('[role="radio"]');
  const count = await radios.count();
  expect(count, `${label} has radio items`).toBeGreaterThan(0);
  let checkedCount = 0;
  for (let i = 0; i < count; i += 1) {
    const radio = radios.nth(i);
    if (!(await radio.isVisible())) continue;
    const indicator = radio.locator('[data-slot="radio-indicator"]');
    if ((await indicator.count()) === 0) continue;
    if (!(await indicator.isVisible())) continue;
    checkedCount += 1;
    const radioBox = await radio.boundingBox();
    const indBox = await indicator.boundingBox();
    expect(radioBox, `${label} radio ${i} box`).not.toBeNull();
    expect(indBox, `${label} radio ${i} indicator box`).not.toBeNull();
    if (radioBox && indBox) {
      assertStrictlyContained(indBox, radioBox, `${label} radio ${i} indicator`, 0.25);
    }
  }
  expect(checkedCount, `${label} checked radio indicator verified`).toBeGreaterThanOrEqual(1);
}

async function assertInteractiveControlsInside(container: Locator, label: string) {
  const containerBox = await container.boundingBox();
  expect(containerBox, `${label} container box`).not.toBeNull();
  if (!containerBox) return;
  const controls = container.locator('button:visible, [role="switch"]:visible, [role="radio"]:visible');
  const count = await controls.count();
  for (let i = 0; i < count; i += 1) {
    const control = controls.nth(i);
    const box = await control.boundingBox();
    if (!box || box.width === 0 || box.height === 0) continue;
    assertStrictlyContained(box, containerBox, `${label} control ${i}`, 1);
  }
}

async function assertNoHorizontalOverflow(page: Page) {
  const { scroll, inner } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(scroll, `scrollWidth ${scroll} <= innerWidth ${inner}`).toBeLessThanOrEqual(inner);
}

async function maybeShot(page: Page, name: string) {
  const dir = process.env.UI_CASCADE_SHOTS;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name) });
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
  // Wide boards show the System button; below 768 px it sits inside the Notes sheet.
  const width = page.viewportSize()?.width ?? 0;
  await expect(page.getByRole("button", { name: width >= 768 ? "System" : "Notes", exact: true })).toBeVisible();
}

test.describe.configure({ mode: "serial" });

for (const theme of THEMES) {
  for (const viewport of VIEWPORTS) {
    test(`geometry containment ${theme} ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.request.put("/runner/workspace/session", {
        data: { currentId: null, snapshot: null },
      });
      await page.addInitScript((next) => {
        localStorage.setItem("visualizer:theme", next);
        localStorage.removeItem("visualizer.stagedHandoff.v1");
      }, theme);
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.setViewportSize(viewport);
      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);
      await assertNoHorizontalOverflow(page);
      await maybeShot(page, `start-${theme}-${viewport.width}.png`);

      // Settings dialog: Theme segmented control + Canvas preset radio cards
      await page.getByRole("button", { name: "Settings" }).click();
      const settingsDialog = page.getByRole("dialog", { name: "Settings" });
      await expect(settingsDialog).toBeVisible();
      await assertRadioIndicatorsContained(
        settingsDialog.getByRole("radiogroup", { name: "Canvas preset" }),
        "settings",
      );
      await assertInteractiveControlsInside(settingsDialog, "settings dialog");
      await assertNoHorizontalOverflow(page);
      await maybeShot(page, `settings-${theme}-${viewport.width}.png`);
      await page.keyboard.press("Escape");
      await expect(settingsDialog).toBeHidden();

      // Seed handed-off board and open Questions -> Start in agent -> Local Agent modal
      await seedHandedOffAndReload(page, handedOffBoard);
      await assertNoHorizontalOverflow(page);
      await maybeShot(page, `board-${theme}-${viewport.width}.png`);

      // System sheet Export menu screenshot & containment
      if (viewport.width >= 768) {
        await page.getByRole("button", { name: "System", exact: true }).click();
      } else {
        await page.getByRole("button", { name: "Notes", exact: true }).click();
        await page.getByRole("button", { name: "System", exact: true }).click();
      }
      const sysCanvas = page.locator("[data-archify-canvas='true']");
      await expect(sysCanvas).toBeVisible();
      const exportTrigger = sysCanvas.getByRole("button", { name: "Export diagram" });
      await exportTrigger.click();
      const exportPopover = page.locator("[aria-label='Export options']");
      await expect(exportPopover).toBeVisible();
      await assertInteractiveControlsInside(exportPopover, "export popover");
      await assertNoHorizontalOverflow(page);
      await maybeShot(page, `export-menu-${theme}-${viewport.width}.png`);
      await page.keyboard.press("Escape");
      await expect(exportPopover).toBeHidden();

      // Open Questions drawer and stage handoff into Local agent
      const hide = page.getByRole("button", { name: "Hide projects" }).first();
      if (await hide.isVisible().catch(() => false)) await hide.click();
      await page.getByRole("button", { name: "Questions", exact: true }).click();
      const aside = page.getByRole("complementary", { name: "Questions" });
      await expect(aside).toBeVisible();
      await assertNoHorizontalOverflow(page);
      await maybeShot(page, `questions-${theme}-${viewport.width}.png`);

      const startBtn = aside.getByRole("button", { name: "Start in agent" });
      const questionsScroll = aside.locator("[data-slot='questions-scroll']");
      await questionsScroll.evaluate((port) => {
        const start = [...port.querySelectorAll("button")].find((button) =>
          (button.textContent ?? "").includes("Start in agent"),
        );
        start?.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
      await expect(startBtn).toBeVisible();
      await startBtn.click();

      const panel = page.getByRole("region", { name: "Local agent" });
      await expect(panel).toBeVisible();
      const card = panel.getByRole("region", { name: "Staged handoff" });
      await expect(card).toBeVisible();
      const sw = card.getByRole("switch");
      await expect(sw).toBeVisible();

      // Switch thumb containment in BOTH checked and unchecked states (INV-047)
      await assertSwitchThumbContained(sw, true, `agent-checked-${theme}-${viewport.width}`);
      await assertInteractiveControlsInside(card, `staged-card-${theme}-${viewport.width}`);
      await assertRadioIndicatorsContained(
        panel.locator('[data-slot="agent-scroll"]'),
        `agent-harness-${theme}-${viewport.width}`,
      );
      await assertNoHorizontalOverflow(page);
      await maybeShot(page, `agent-handoff-checked-${theme}-${viewport.width}.png`);

      await sw.click();
      await assertSwitchThumbContained(sw, false, `agent-unchecked-${theme}-${viewport.width}`);
      await maybeShot(page, `agent-handoff-unchecked-${theme}-${viewport.width}.png`);
    });
  }
}
