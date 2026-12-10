import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

const axeTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];

export async function animationsIdle(page: Page) {
  await expect
    .poll(async () => page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length))
    .toBe(0);
}

/** Every axe run waits until no animation is running, so a fade in progress cannot fail contrast. */
export async function analyze(page: Page, skip: string[] = []) {
  await animationsIdle(page);
  return new AxeBuilder({ page }).withTags(axeTags).disableRules(skip).analyze();
}

export async function expectClean(page: Page, label?: string, skip: string[] = []) {
  const results = await analyze(page, skip);
  expect(results.violations, label).toEqual([]);
}

export const stages = ["asking", "editing", "choosingTools", "building", "done"] as const;

export type StageName = (typeof stages)[number];

export type Box = { x: number; y: number; width: number; height: number };

const gems: Record<StageName, string> = {
  asking: "sapphire",
  editing: "emerald",
  choosingTools: "amethyst",
  building: "topaz",
  done: "pearl",
};

export function narrow(page: Page): boolean {
  return (page.viewportSize()?.width ?? 1280) <= 720;
}

const storedSessionKey = "visualizer:state:v1";

export async function openStart(page: Page) {
  await page.goto("/");
  const hadSession = await page.evaluate((key) => {
    const present = window.sessionStorage.getItem(key) !== null;
    window.sessionStorage.removeItem(key);
    return present;
  }, storedSessionKey);
  if (hadSession) await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole("heading", { name: "What do you want to make?", exact: true })).toBeVisible();
}

export async function open(page: Page) {
  await openStart(page);
  await page.getByRole("radio", { name: "Web app", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Visualizer", exact: true })).toBeVisible();
}

export async function reach(page: Page, stage: StageName, mode: "simple" | "advanced" = "simple") {
  await open(page);
  const index = stages.indexOf(stage);
  for (let step = 0; step < index; step += 1) {
    await page.getByRole("button", { name: "Start", exact: true }).click();
    const next = stages[step + 1];
    if (next === undefined) break;
    await expect(page.locator("[data-view]")).toHaveAttribute("data-view", next);
  }
  if (mode === "advanced") {
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("button", { name: "Advanced", exact: true }).click();
    await page.getByRole("button", { name: "Close", exact: true }).click();
  }
}

export async function expectStage(page: Page, stage: StageName, mode: "simple" | "advanced") {
  const line = page.locator("#stage-line");
  await expect(line).toHaveAttribute("data-stage", stage);
  await expect(line).toHaveAttribute("data-mode", mode);
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", stage);
  await expect(page.locator("[data-view]")).toHaveAttribute("data-mode", mode);
  await expect(page.locator("[data-stage-mark]")).toHaveAttribute("data-stage-mark", stage);
  if (mode === "advanced") {
    await expect(page.locator("[data-view]")).toHaveAttribute("data-panel", "later");
  } else {
    await expect(page.locator("[data-panel='later']")).toHaveCount(0);
  }
  const seen = await page.locator("[data-stage-mark]").evaluate((el) => getComputedStyle(el).color);
  const gem = gems[stage];
  const expected = await page.evaluate((name) => {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(`--gem-${name}`).trim();
    const probe = document.createElement("span");
    probe.style.color = raw;
    document.body.append(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    return resolved;
  }, gem);
  expect(seen).toBe(expected);
}

export function overlaps(a: Box, b: Box): boolean {
  const x = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const y = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return x > 1 && y > 1;
}

export async function regionBox(page: Page, selector: string): Promise<Box | null> {
  const found = page.locator(selector).first();
  if ((await found.count()) === 0) return null;
  if (!(await found.isVisible())) return null;
  return found.boundingBox();
}

export async function expectPageStill(page: Page) {
  const overflow = await page.evaluate(() => {
    const main = document.querySelector("main");
    return {
      page: document.documentElement.scrollHeight - document.documentElement.clientHeight,
      main: main === null ? 0 : main.scrollHeight - main.clientHeight,
      reach: main === null ? "" : getComputedStyle(main).overflowY,
    };
  });
  if (narrow(page)) {
    if (overflow.reach === "hidden") expect(overflow.main).toBeLessThanOrEqual(1);
    else expect(overflow.reach).toBe("visible");
    return;
  }
  expect(overflow.page).toBeLessThanOrEqual(1);
  expect(overflow.main).toBeLessThanOrEqual(1);
}

export async function expectCurrentQuestionHeld(page: Page) {
  const viewport = page.viewportSize();
  const question = await page.locator("[data-slot='question-stepper'] [data-current='true']").boundingBox();
  const bar = await page.locator("[data-slot='step-bar']").boundingBox();
  const frame = await page.locator(".ask .wire").boundingBox();
  const view = await page.locator(".view").boundingBox();
  expect(viewport).not.toBeNull();
  expect(question).not.toBeNull();
  expect(bar).not.toBeNull();
  expect(frame).not.toBeNull();
  expect(view).not.toBeNull();
  if (viewport === null || question === null || bar === null || frame === null || view === null) return;
  expect(frame.y + frame.height).toBeLessThanOrEqual(question.y + 2);
  expect(question.y).toBeGreaterThanOrEqual(0);
  expect(question.x).toBeGreaterThanOrEqual(-1);
  expect(question.x + question.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(question.y + question.height).toBeLessThanOrEqual(bar.y + 1);
  expect(question.y + question.height).toBeLessThanOrEqual(viewport.height + 1);
  const cards = page.locator(".ask [data-slot='gap-card']");
  const cardCount = await cards.count();
  const tail = cardCount === 0 ? question : await page.locator(".ask .gaps").boundingBox();
  expect(tail).not.toBeNull();
  if (tail === null) return;
  if (cardCount > 0) {
    expect(question.y + question.height).toBeLessThanOrEqual(tail.y + 2);
    expect(tail.y).toBeGreaterThanOrEqual(0);
    expect(tail.x + tail.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(tail.y + tail.height).toBeLessThanOrEqual(bar.y + 1);
    expect(tail.y + tail.height).toBeLessThanOrEqual(viewport.height + 1);
  } else {
    expect(frame.height).toBeGreaterThan(280);
  }
  expect(view.y + view.height - (tail.y + tail.height)).toBeLessThanOrEqual(32);
}

export async function expectStacked(page: Page) {
  const names = [".topbar", ".view", ".log-wrap", "[data-slot='step-bar']"];
  const boxes: Box[] = [];
  for (const name of names) {
    const next = await regionBox(page, name);
    if (next !== null) boxes.push(next);
  }
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const left = boxes[i];
      const right = boxes[j];
      if (left === undefined || right === undefined) continue;
      expect(overlaps(left, right)).toBe(false);
    }
  }
  const viewport = page.viewportSize();
  const bar = await regionBox(page, "[data-slot='step-bar']");
  if (viewport !== null && bar !== null) {
    expect(bar.y).toBeGreaterThanOrEqual(0);
    expect(bar.y + bar.height).toBeLessThanOrEqual(viewport.height + 1);
  }
}

export async function readMarks(page: Page) {
  return page.evaluate(() => ({
    stage: document.querySelector("#stage-line")?.getAttribute("data-stage") ?? "",
    mode: document.querySelector("#stage-line")?.getAttribute("data-mode") ?? "",
    view: document.querySelector("[data-view]")?.getAttribute("data-view") ?? "",
    mark: document.querySelector("[data-stage-mark]")?.getAttribute("data-stage-mark") ?? "",
    answers: document.querySelector("[data-answers]")?.getAttribute("data-answers") ?? "",
    gaps: document.querySelector("[data-gaps]")?.getAttribute("data-gaps") ?? "",
    step: document.querySelector("[data-slot='question-stepper']")?.getAttribute("data-step") ?? "",
  }));
}

export async function chooseWhat(page: Page) {
  const radio = page.getByRole("radio", { name: "Web app", exact: true });
  if ((await radio.getAttribute("aria-checked")) !== "true") await radio.click();
}

export async function pressStart(page: Page) {
  const start = page.getByRole("button", { name: "Start", exact: true });
  if ((await start.getAttribute("aria-disabled")) === "true") await chooseWhat(page);
  await start.click();
}

export async function expectStartScreen(page: Page) {
  await expect(page.locator(".start[data-start]")).toBeVisible();
  await expect(page.locator("[data-preview]")).toHaveCount(0);
  await expect(page.locator("#stage-line")).toHaveCount(0);
}
