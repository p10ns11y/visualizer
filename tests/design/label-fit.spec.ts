import { expect, test, type Page } from "@playwright/test";
import { reach } from "./support.js";

test("the later control is labeled and opens the tool and model lines", async ({ page }) => {
  await reach(page, "asking", "advanced");
  const trigger = page.getByRole("button", { name: "later", exact: true });
  await expect(trigger).toBeVisible();
  await expect(trigger).toHaveText("later");
  const box = await trigger.boundingBox();
  expect(box).not.toBeNull();
  if (box !== null) {
    expect(box.width).toBeGreaterThan(box.height);
  }
  await trigger.click();
  const panel = page.locator("[data-later]");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("No tools picked.");
  await expect(panel).toContainText("Model unset.");
});

test("wire board labels stay on one line", async ({ page }) => {
  await reach(page, "asking");
  await page.getByRole("radio", { name: "Web app", exact: true }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator(".board")).toBeVisible();
  const rows = await page.locator(".board [data-element]").evaluateAll((nodes) =>
    nodes.map((node) => {
      const holder = node.querySelector("span") ?? node;
      const style = getComputedStyle(holder);
      return {
        text: holder.textContent ?? "",
        lines: holder.getClientRects().length,
        scrollWidth: holder.scrollWidth,
        clientWidth: holder.clientWidth,
        overflow: style.textOverflow,
      };
    }),
  );
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row.lines, row.text).toBe(1);
    expect(row.scrollWidth, row.text).toBeLessThanOrEqual(row.clientWidth);
    expect(row.overflow === "ellipsis" && row.scrollWidth > row.clientWidth, row.text).toBe(false);
  }
});

test("a pressed tool chip matches the selected question chip", async ({ page }) => {
  await reach(page, "asking");
  await page.getByRole("radio", { name: "Web app", exact: true }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "choosingTools");
  await page.getByRole("button", { name: "React", exact: true }).click();
  await expect(page.locator("[data-tool='react']")).toHaveAttribute("aria-pressed", "true");
  const question = await chipPaint(page, "[data-slot='question-chip-item'][data-selected='true']");
  const tool = await chipPaint(page, "[data-tool='react']");
  expect(tool).toEqual(question);
});

async function chipPaint(page: Page, selector: string) {
  return page.locator(selector).evaluate((el) => {
    const style = getComputedStyle(el);
    const before = getComputedStyle(el, "::before");
    return {
      background: style.backgroundColor,
      color: style.color,
      borderColor: style.borderTopColor,
      borderWidth: style.borderTopWidth,
      beforeContent: before.content,
      beforeBackground: before.backgroundColor,
      beforeWidth: before.width,
    };
  });
}
