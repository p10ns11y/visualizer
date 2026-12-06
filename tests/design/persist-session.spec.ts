import { expect, test, type Page } from "@playwright/test";
import { narrow, open } from "./support.js";

async function choose(page: Page, name: string) {
  const radio = page.getByRole("radio", { name, exact: true });
  if (narrow(page) && (await radio.count()) === 0) {
    await page.getByRole("button", { name: "Next", exact: true }).click();
  }
  await radio.click();
}


const storedSessionKey = "visualizer:state:v1";

test("reload restores work and Clear session clears it", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("button", { name: "Clear session", exact: true })).toBeDisabled();
  await page.getByRole("radio", { name: "Web app", exact: true }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "editing");
  await expect(page.getByRole("button", { name: "Clear session", exact: true })).toBeEnabled();
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "editing");
  await expect(page.locator("[data-answers]")).toHaveAttribute("data-answers", "what=webApp");
  await expect(page.getByRole("button", { name: "Clear session", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Clear session", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "asking");
  await expect(page.getByRole("radio", { name: "Web app", exact: true })).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Clear session", exact: true })).toBeDisabled();
  const stored = await page.evaluate((key) => window.sessionStorage.getItem(key), storedSessionKey);
  expect(stored).toBeNull();
  const width = page.viewportSize()?.width ?? 1280;
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(width + 1);
});

test("a corrupt or unknown stored session is ignored", async ({ page }) => {
  await open(page);
  await page.evaluate((key) => {
    window.sessionStorage.setItem(key, "{not-json");
  }, storedSessionKey);
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("[data-preview]")).toHaveAttribute("data-preview", "empty");
  await expect(page.getByRole("button", { name: "Clear session", exact: true })).toBeDisabled();
  const first = await page.evaluate((key) => window.sessionStorage.getItem(key), storedSessionKey);
  expect(first).toBeNull();

  await page.evaluate((key) => {
    window.sessionStorage.setItem(key, JSON.stringify({ version: 2, answers: { what: "webApp" } }));
  }, storedSessionKey);
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("[data-preview]")).toHaveAttribute("data-preview", "empty");
  await expect(page.getByRole("radio", { name: "Web app", exact: true })).not.toBeChecked();
  const second = await page.evaluate((key) => window.sessionStorage.getItem(key), storedSessionKey);
  expect(second).toBeNull();
});

test("Clear session can be undone without a confirmation", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "Web app", exact: true }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("button", { name: "Clear session", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("[data-session-cleared]")).toContainText("Session cleared");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "editing");
  await expect(page.locator("[data-answers]")).toHaveAttribute("data-answers", "what=webApp");
  await expect(page.locator("[data-session-cleared]")).toHaveCount(0);
});

test("the Clear session focus ring meets a 3:1 contrast ratio", async ({ page }) => {
  await open(page);
  const button = page.getByRole("button", { name: "Clear session", exact: true });
  await button.focus();
  const ratio = await button.evaluate((el) => {
    const parse = (value: string): [number, number, number] => {
      const parts = value.match(/[\d.]+/g) ?? [];
      return [Number(parts[0] ?? 0), Number(parts[1] ?? 0), Number(parts[2] ?? 0)];
    };
    const channel = (value: number) => {
      const unit = value / 255;
      return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (rgb: [number, number, number]) =>
      0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
    const ring = parse(getComputedStyle(el).outlineColor);
    const paper = parse(getComputedStyle(document.body).backgroundColor);
    const hi = Math.max(luminance(ring), luminance(paper));
    const lo = Math.min(luminance(ring), luminance(paper));
    return (hi + 0.05) / (lo + 0.05);
  });
  expect(ratio).toBeGreaterThanOrEqual(3);
});

test("a reload keeps the handoff bytes the same", async ({ page }) => {
  await open(page);
  await choose(page, "Web app");
  await choose(page, "Users");
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "done");
  await expect
    .poll(async () =>
      page.evaluate((key) => {
        try {
          return (JSON.parse(window.sessionStorage.getItem(key) ?? "null") as { flow?: { stage?: string } } | null)?.flow
            ?.stage;
        } catch {
          return null;
        }
      }, storedSessionKey),
    )
    .toBe("done");
  const first = await page.locator("[data-export]").getAttribute("data-export");
  expect(first).toBeTruthy();
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "done");
  const restored = await page.locator("[data-export]").getAttribute("data-export");
  expect(restored).toBe(first);
});

test("a second tab starts empty and does not overwrite the first", async ({ page, context }) => {
  await open(page);
  await page.getByRole("radio", { name: "Web app", exact: true }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "editing");
  const second = await context.newPage();
  await second.goto("/");
  await second.evaluate(() => document.fonts.ready);
  await expect(second.locator("[data-preview]")).toHaveAttribute("data-preview", "empty");
  await expect(second.locator("#stage-line")).toHaveAttribute("data-stage", "asking");
  const website = second.getByRole("radio", { name: "Website", exact: true });
  if ((await website.count()) === 0) {
    await second.getByRole("button", { name: "Next", exact: true }).click();
  }
  await second.getByRole("radio", { name: "Website", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "editing");
  await expect(page.locator("[data-answers]")).toHaveAttribute("data-answers", "what=webApp");
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "editing");
  await expect(page.locator("[data-answers]")).toHaveAttribute("data-answers", "what=webApp");
  await second.close();
});
