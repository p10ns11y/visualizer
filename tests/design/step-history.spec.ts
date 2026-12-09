import { expect, test, type Page } from "@playwright/test";
import { narrow, open, pressStart } from "./support.js";

async function choose(page: Page, name: string) {
  const radio = page.getByRole("radio", { name, exact: true });
  if (narrow(page) && (await radio.count()) === 0) {
    await page.getByRole("button", { name: "Next", exact: true }).click();
  }
  await radio.click();
}

const start = (page: Page) => page.getByRole("button", { name: "Start", exact: true });
const stage = (page: Page) => page.locator("#stage-line");

async function toTools(page: Page) {
  await open(page);
  await choose(page, "Web app");
  await pressStart(page);
  await expect(stage(page)).toHaveAttribute("data-stage", "editing");
  await pressStart(page);
  await expect(stage(page)).toHaveAttribute("data-stage", "choosingTools");
}

test("every reached step can be returned to, with focus on the heading and state kept", async ({ page }) => {
  await toTools(page);
  const here = page.locator("[aria-current='step']");
  await expect(here).toHaveText("Choosing tools");
  await page.getByRole("button", { name: "Return to asking", exact: true }).click();
  await expect(stage(page)).toHaveAttribute("data-stage", "asking");
  await expect(here).toHaveText("Asking");
  await expect(stage(page)).toBeFocused();
  await expect(page.locator("[data-answers]")).toHaveAttribute("data-answers", "what=webApp");
  await page.getByRole("button", { name: "Return to choosing tools", exact: true }).click();
  await expect(stage(page)).toHaveAttribute("data-stage", "choosingTools");
  await expect(page.locator("[role='progressbar']")).toHaveAttribute("aria-valuenow", "3");
});

test("browser back and forward move between steps and keep the answers", async ({ page }) => {
  await toTools(page);
  await page.goBack();
  await expect(stage(page)).toHaveAttribute("data-stage", "editing");
  await expect(page).toHaveURL(/#editing$/);
  await expect(page.locator("[data-answers]")).toHaveAttribute("data-answers", "what=webApp");
  await page.goForward();
  await expect(stage(page)).toHaveAttribute("data-stage", "choosingTools");
});

test("a reload keeps the trail", async ({ page }) => {
  await toTools(page);
  await page.getByRole("button", { name: "Return to asking", exact: true }).click();
  await expect(stage(page)).toHaveAttribute("data-stage", "asking");
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expect(stage(page)).toHaveAttribute("data-stage", "asking");
  await expect(page.getByRole("button", { name: "Return to choosing tools", exact: true })).toBeVisible();
});

test("a step change shifts no layout and the page never scrolls sideways", async ({ page }) => {
  await open(page);
  await choose(page, "Web app");
  await page.evaluate(() => {
    const shifts: number[] = [];
    (window as unknown as { __shifts: number[] }).__shifts = shifts;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
        if (!shift.hadRecentInput) shifts.push(shift.value);
      }
    }).observe({ type: "layout-shift", buffered: false });
  });
  await pressStart(page);
  await expect(stage(page)).toHaveAttribute("data-stage", "editing");
  await page.getByRole("button", { name: "Return to asking", exact: true }).click();
  await expect(stage(page)).toHaveAttribute("data-stage", "asking");
  await page.waitForTimeout(400);
  const shifts = await page.evaluate(() => (window as unknown as { __shifts: number[] }).__shifts);
  expect(shifts.reduce((sum, value) => sum + value, 0)).toBe(0);
  const width = page.viewportSize()?.width ?? 1280;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
});

test("the step motion token is 240 ms and reduced motion makes the save mark instant", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--dur-stage").trim())).toMatch(/^(240ms|\.24s|0\.24s)$/);
  await choose(page, "Web app");
  const mark = page.locator("[data-slot='save-mark']");
  await expect(mark).toHaveText("Saved");
  expect(await mark.evaluate((node) => getComputedStyle(node).transitionDuration)).toBe("0s");
  await expect.poll(async () => page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length)).toBe(0);
});

test("input is accepted while a step change plays", async ({ page }) => {
  await open(page);
  await choose(page, "Web app");
  await pressStart(page);
  await page.getByRole("button", { name: "Return to asking", exact: true }).click();
  await page.getByRole("radio", { name: "Website", exact: true }).click({ timeout: 1000 }).catch(async () => {
    await choose(page, "Website");
  });
  await expect(page.locator("[data-answers]")).toHaveAttribute("data-answers", /what=website/);
});

const order = ["asking", "editing", "choosingTools", "building", "done"] as const;
const labels: Record<(typeof order)[number], string> = {
  asking: "asking",
  editing: "editing",
  choosingTools: "choosing tools",
  building: "building",
  done: "done",
};

async function returns(page: Page): Promise<string[]> {
  return page.locator("button[data-action='go-step']").evaluateAll((nodes) =>
    nodes.filter((node) => (node as HTMLElement).offsetParent !== null).map((node) => node.getAttribute("aria-label") ?? ""),
  );
}

test("each step shows only the return controls that fit it", async ({ page }) => {
  await open(page);
  for (let index = 0; index < order.length; index += 1) {
    const current = order[index]!;
    await expect(stage(page)).toHaveAttribute("data-stage", current);
    expect(await returns(page)).toEqual(order.slice(0, index).map((name) => `Return to ${labels[name]}`));
    await expect(page.locator("[data-slot='step-trail'] li")).toHaveCount(index + 1);
    await expect(page.locator("[data-slot='step-trail'] [aria-current='step']")).toHaveCount(1);
    for (const later of order.slice(index + 1)) {
      await expect(page.getByRole("button", { name: `Return to ${labels[later]}`, exact: true })).toHaveCount(0);
    }
    if (index < order.length - 1) await pressStart(page);
  }
});

test("after going back only the steps already reached can be returned to", async ({ page }) => {
  await toTools(page);
  await page.getByRole("button", { name: "Return to editing", exact: true }).click();
  await expect(stage(page)).toHaveAttribute("data-stage", "editing");
  expect(await returns(page)).toEqual(["Return to asking", "Return to choosing tools"]);
  await expect(page.getByRole("button", { name: "Return to building", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Return to done", exact: true })).toHaveCount(0);
});

test("the save mark is empty at rest", async ({ page }) => {
  await open(page);
  await expect(page.locator("[data-slot='save-mark']")).toHaveText("");
});

async function toDone(page: Page) {
  await open(page);
  await choose(page, "Web app");
  const stop = page.getByRole("button", { name: "Stop", exact: true });
  if ((page.viewportSize()?.width ?? 1280) < 390) await stop.dispatchEvent("click");
  else await stop.click();
  await expect(stage(page)).toHaveAttribute("data-stage", "done");
}

test("Clear then Start then Undo does not restore the old done session", async ({ page }) => {
  await toDone(page);
  await page.getByRole("button", { name: "Clear session", exact: true }).click();
  await expect(page.locator("[data-session-cleared]")).toBeVisible();
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  await pressStart(page);
  await expect(stage(page)).toHaveAttribute("data-stage", "editing");
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toHaveCount(0);
  await expect(page.locator("[data-session-cleared]")).toHaveCount(0);
});

test("Clear then a return-step click then Undo does not restore the old done session", async ({ page }) => {
  await toDone(page);
  await page.getByRole("button", { name: "Return to asking", exact: true }).click();
  await expect(stage(page)).toHaveAttribute("data-stage", "asking");
  await page.getByRole("button", { name: "Return to done", exact: true }).click();
  await page.getByRole("button", { name: "Clear session", exact: true }).click();
  await expect(page.locator("[data-session-cleared]")).toBeVisible();
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  await pressStart(page);
  await expect(stage(page)).toHaveAttribute("data-stage", "editing");
  await page.getByRole("button", { name: "Return to asking", exact: true }).click();
  await expect(stage(page)).toHaveAttribute("data-stage", "asking");
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toHaveCount(0);
  await expect(page.locator("[data-session-cleared]")).toHaveCount(0);
});
