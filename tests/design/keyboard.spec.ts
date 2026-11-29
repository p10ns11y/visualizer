import { expect, test } from "@playwright/test";
import { narrow, open } from "./support.js";

test("arrows, home, end, and enter move a question", async ({ page }) => {
  await open(page);
  const website = page.getByRole("radio", { name: "Website", exact: true });
  await website.focus();
  await page.keyboard.press("Enter");
  await expect(website).toBeChecked();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Web app", exact: true })).toBeChecked();
  await page.keyboard.press("End");
  await expect(page.getByRole("radio", { name: "Mobile", exact: true })).toBeChecked();
  await page.keyboard.press("Home");
  await expect(website).toBeChecked();
  await page.keyboard.press(" ");
  await expect(website).toBeChecked();
});

test("arrow past the end steps on a narrow screen and loops on a wide screen", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "Mobile", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  if (narrow(page)) {
    await expect(page.locator("[data-slot='question-stepper']")).toHaveAttribute("data-step", "1");
    await expect(page.getByRole("radio", { name: "Just me", exact: true })).toBeFocused();
  } else {
    await expect(page.locator("[data-slot='question-stepper']")).toHaveAttribute("data-step", "0");
    await expect(page.getByRole("radio", { name: "Website", exact: true })).toBeChecked();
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
