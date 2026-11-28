import { expect, test } from "@playwright/test";
import { expectCurrentQuestionHeld, narrow, open } from "./support.js";

test("one line scrolls sideways, and the bar steps without covering the page", async ({ page }) => {
  test.skip(!narrow(page), "narrow viewport only");
  await open(page);
  await page.getByRole("radio", { name: "Web app", exact: true }).click();
  const line = await page.locator("[data-current='true'] .chip-scroller").evaluate((el) => {
    el.scrollLeft = 60;
    const group = el.querySelector("[data-slot='question-chip']");
    const items = [...el.querySelectorAll("[data-slot='question-chip-item']")];
    const tops = items.map((item) => item.getBoundingClientRect().top);
    const first = tops[0] ?? 0;
    return {
      scrollLeft: el.scrollLeft,
      overflow: el.scrollWidth > el.clientWidth + 1,
      wrap: group === null ? "" : getComputedStyle(group).flexWrap,
      mask: getComputedStyle(el).maskImage,
      flat: tops.length > 1 && tops.every((top) => Math.abs(top - first) < 2),
    };
  });
  expect(line.overflow).toBe(true);
  expect(line.scrollLeft).toBeGreaterThan(0);
  expect(line.wrap).toBe("nowrap");
  expect(line.flat).toBe(true);
  expect(line.mask.includes("linear-gradient")).toBe(true);

  for (const name of ["Prev", "Next", "Start", "Settings"]) {
    const target = await page.getByRole("button", { name, exact: true }).boundingBox();
    expect(target).not.toBeNull();
    expect(target?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(target?.width ?? 0).toBeGreaterThanOrEqual(44);
  }
  const chip = await page.locator("[data-current='true'] [data-slot='question-chip-item']").first().boundingBox();
  expect(chip?.height ?? 0).toBeGreaterThanOrEqual(44);

  const before = await page.locator("[data-slot='step-bar']").boundingBox();
  await page.locator(".view").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  const after = await page.locator("[data-slot='step-bar']").boundingBox();
  const viewport = page.viewportSize();
  expect(before).not.toBeNull();
  expect(after).not.toBeNull();
  if (before !== null && after !== null && viewport !== null) {
    expect(Math.abs(before.y - after.y)).toBeLessThanOrEqual(1);
    expect(after.y + after.height).toBeLessThanOrEqual(viewport.height + 1);
  }
  const view = await page.locator(".view").boundingBox();
  const log = await page.locator(".log-wrap").boundingBox();
  if (view !== null && log !== null && after !== null) {
    expect(view.y + view.height).toBeLessThanOrEqual(log.y + 1);
    expect(log.y + log.height).toBeLessThanOrEqual(after.y + 1);
  }

  await expect(page.getByRole("button", { name: "Prev", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Next", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("[data-slot='question-stepper']")).toHaveAttribute("data-step", "1");
  await expect(page.locator("[data-step-count]")).toHaveText("2/4");
  await page.getByRole("button", { name: "Prev", exact: true }).click();
  await expect(page.locator("[data-slot='question-stepper']")).toHaveAttribute("data-step", "0");
});

test("the current question stays above the bar on every narrow step", async ({ page }) => {
  test.skip(!narrow(page), "narrow viewport only");
  await open(page);
  const steps = ["what", "who", "hold", "reach"] as const;
  for (const [index, id] of steps.entries()) {
    if (index > 0) await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.locator("[data-slot='question-stepper'] [data-current='true']")).toHaveAttribute("data-question", id);
    await expectCurrentQuestionHeld(page);
  }
  await open(page);
  await page.getByRole("radio", { name: "Web app", exact: true }).click();
  for (const [index, id] of steps.entries()) {
    if (index > 0) await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.locator("[data-slot='question-stepper'] [data-current='true']")).toHaveAttribute("data-question", id);
    await expectCurrentQuestionHeld(page);
  }
});

test("a touch swipe moves to the next question and back", async ({ page }) => {
  test.skip(!narrow(page), "narrow viewport only");
  await open(page);
  const bar = page.locator("[data-slot='step-bar']");
  const box = await bar.boundingBox();
  expect(box).not.toBeNull();
  if (box === null) return;
  const client = await page.context().newCDPSession(page);
  const y = Math.round(box.y + box.height / 2);
  const startX = Math.round(box.x + box.width - 28);
  const endX = Math.round(box.x + 28);
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: startX, y }] });
  await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: endX, y }] });
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.locator("[data-slot='question-stepper']")).toHaveAttribute("data-step", "1");
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: endX, y }] });
  await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: startX, y }] });
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.locator("[data-slot='question-stepper']")).toHaveAttribute("data-step", "0");
});

test("the log keeps one line until earlier lines are opened", async ({ page }) => {
  test.skip(!narrow(page), "narrow viewport only");
  await open(page);
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator("[data-log] li")).toHaveCount(2);
  const closed = await page.locator("[data-log] li").evaluateAll((items) =>
    items.filter((item) => getComputedStyle(item).display !== "none").length,
  );
  expect(closed).toBe(1);
  await page.getByRole("button", { name: "Earlier", exact: true }).click();
  const opened = await page.locator("[data-log] li").evaluateAll((items) =>
    items.filter((item) => getComputedStyle(item).display !== "none").length,
  );
  expect(opened).toBe(2);
});
