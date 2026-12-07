import { expect, test } from "@playwright/test";
import { expectPageStill, expectStacked, expectStage, narrow, open, reach, readMarks, stages } from "./support.js";

const modes = ["simple", "advanced"] as const;

test.describe("stage mode viewport", () => {
  for (const mode of modes) {
    for (const stage of stages) {
      test(`${mode} ${stage}`, async ({ page }) => {
        await reach(page, stage, mode);
        await expectStage(page, stage, mode);
        await expectPageStill(page);
        await expectStacked(page);
        const marks = await readMarks(page);
        expect(marks.stage).toBe(stage);
        expect(marks.view).toBe(stage);
        expect(marks.mark).toBe(stage);
        expect(marks.mode).toBe(mode);
        if (narrow(page) && stage === "asking") {
          const controls = await page.locator("[data-slot='control-bar']").boundingBox();
          const frame = await page.locator("[data-slot='preview-frame']").boundingBox();
          const bar = await page.locator(".subbar").boundingBox();
          expect(controls).not.toBeNull();
          expect(bar).not.toBeNull();
          expect(frame).not.toBeNull();
          if (controls !== null && frame !== null && bar !== null) {
            expect(frame.y).toBeGreaterThan(controls.y + controls.height - 1);
            expect(frame.y - (controls.y + controls.height) - bar.height).toBeLessThan(96);
          }
        }
      });
    }
  }
});

test("answers, templates, and settled gaps match the marks", async ({ page }) => {
  await open(page);
  const labels = ["Website", "Web app", "SaaS", "Game", "Three.js", "Mobile"] as const;
  const wires = ["website", "webApp", "saas", "game", "three", "mobile"] as const;
  for (let index = 0; index < labels.length; index += 1) {
    const label = labels[index];
    const wire = wires[index];
    if (label === undefined || wire === undefined) continue;
    await page.getByRole("radio", { name: label, exact: true }).click();
    await expect(page.locator("[data-slot='preview-frame']")).toHaveAttribute("data-wire", wire);
    if (wire === "website") {
      const readBox = await page.getByRole("button", { name: "Read", exact: true }).boundingBox();
      const frameBox = await page.locator("[data-slot='preview-frame']").boundingBox();
      expect(readBox).not.toBeNull();
      expect(frameBox).not.toBeNull();
      if (readBox !== null && frameBox !== null) expect(readBox.width).toBeLessThan(frameBox.width / 2);
    }
    const marks = await readMarks(page);
    expect(marks.answers).toContain(`what=${wire}`);
    expect(marks.stage).toBe("asking");
  }
  await page.getByRole("radio", { name: "SaaS", exact: true }).click();
  if (narrow(page)) await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("radio", { name: "Users", exact: true }).click();
  await expect(page.locator("[data-gap][data-settled='false']")).toHaveCount(3);
  for (let left = 3; left > 0; left -= 1) {
    await page.getByRole("button", { name: "Decided", exact: true }).first().click();
    await expect(page.locator("[data-gap][data-settled='false']")).toHaveCount(left - 1);
  }
  await expect(page.locator("[data-gap][data-settled='true']")).toHaveCount(3);
  const settled = await readMarks(page);
  expect(settled.gaps).toBe("");
});

test("start, stop, and reset move the stage and the focus", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expectStage(page, "done", "simple");
  await expect(page.locator("#stage-line")).toHaveRole("heading");
  await expect(page.locator("#stage-line")).toBeFocused();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expectStage(page, "asking", "simple");
  await expect(page.locator("#stage-line")).toBeFocused();
  for (const stage of ["editing", "choosingTools", "building", "done"] as const) {
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page.locator("[data-view]")).toHaveAttribute("data-view", stage);
    await expect(page.locator("#stage-line")).toBeFocused();
  }
});

test("stop from each live stage reaches done", async ({ page }) => {
  for (const stage of ["asking", "editing", "choosingTools", "building"] as const) {
    await reach(page, stage);
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    await expectStage(page, "done", "simple");
    await expect(page.locator("#stage-line")).toBeFocused();
  }
});

test("settings open and close, and the mode toggles", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-mode", "advanced");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeHidden();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-panel", "later");
});

test("an edit move changes the element place", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  const read = page.locator("[data-element='website-2']");
  await read.focus();
  const before = await read.getAttribute("data-x");
  await page.keyboard.press("Alt+ArrowRight");
  await expect(read).not.toHaveAttribute("data-x", before ?? "");
  const marks = await readMarks(page);
  expect(marks.stage).toBe("editing");
  expect(marks.gaps).toContain("layout");
});

test("no running motion and no sparkle glyphs", async ({ page }) => {
  await open(page);
  await expect(page.locator("[data-slot='gem-layer'] > span")).toHaveCount(0);
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  await expect.poll(async () =>
    page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length),
  ).toBe(0);
  await expect(page.locator("[data-slot='gem-layer'] > span")).toHaveCount(0);
  const text = await page.locator("body").innerText();
  for (const glyph of ["\u2605", "\u2606", "\u2726", "\u2727", "\u2B50", "\u2728"]) {
    expect(text.includes(glyph)).toBe(false);
  }
});
