import { expect, test } from "@playwright/test";
import { narrow, open } from "./support.js";

test("arrows and space move a question through the native radio keys", async ({ page }) => {
  await open(page);
  const website = page.getByRole("radio", { name: "Website", exact: true });
  await website.focus();
  await page.keyboard.press(" ");
  await expect(website).toBeChecked();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Web app", exact: true })).toBeChecked();
  await page.keyboard.press("ArrowLeft");
  await expect(website).toBeChecked();
  await page.keyboard.press(" ");
  await expect(website).toBeChecked();
});

test("arrow past the last option opens In my words, then loops on a wide screen and steps on a narrow screen", async ({ page }) => {
  await open(page);
  const own = page.getByRole("radio", { name: "In my words", exact: true }).first();
  await page.getByRole("radio", { name: "Mobile", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(own).toBeChecked();
  await expect(page.getByLabel("Describe what you are making")).toBeVisible();
  await expect(own).toBeFocused();
  await page.keyboard.press("ArrowRight");
  if (narrow(page)) {
    await expect(page.locator("[data-slot='question-stepper']")).toHaveAttribute("data-step", "1");
    await expect(page.getByRole("radio", { name: "Just me", exact: true })).toBeFocused();
  } else {
    await expect(page.getByRole("radio", { name: "Website", exact: true })).toBeChecked();
    await expect(page.locator("[data-slot='question-stepper']")).toHaveAttribute("data-step", "0");
  }
});

test("next keeps focus on the bar or the current question", async ({ page }) => {
  test.skip(!narrow(page), "narrow viewport only");
  await open(page);
  const next = page.getByRole("button", { name: "Next", exact: true });
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-slot='question-stepper']")).toHaveAttribute("data-step", "1");
  const held = await page.evaluate(() => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement) || el === document.body) return "";
    if (el.closest("[data-slot='step-bar']")) return "bar";
    if (el.closest("[data-current='true']")) return "question";
    return "";
  });
  expect(held === "bar" || held === "question").toBe(true);
  await page.keyboard.press("Tab");
  const after = await page.evaluate(() => document.activeElement?.tagName ?? "BODY");
  expect(after).not.toBe("BODY");
});

test("escape closes settings and the focus ring is visible", async ({ page }) => {
  await open(page);
  await page.keyboard.press("Tab");
  const ring = await page.evaluate(() => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement)) return "none";
    return getComputedStyle(el).outlineStyle;
  });
  expect(ring === "none").toBe(false);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeHidden();
});
