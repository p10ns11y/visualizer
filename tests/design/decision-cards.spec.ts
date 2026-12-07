import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { narrow, open, overlaps, type Box } from "./support.js";

const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
const hostingQuestion = "Where is it served?";

async function toEditingWebsite(page: Page) {
  await open(page);
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "editing");
}

async function settledHosting(page: Page) {
  await toEditingWebsite(page);
  await page.locator("[data-gap='hosting']").getByRole("button", { name: "Decided", exact: true }).click();
  await expect(page.locator("[data-gap='hosting'] [data-slot='decision-card']")).toBeVisible();
}

async function installAgent(page: Page) {
  await page.addInitScript(() => {
    const tools = new Map<string, { execute: (input: object) => Promise<unknown> }>();
    Object.assign(document, {
      modelContext: {
        registerTool: async (tool: { name: string; execute: (input: object) => Promise<unknown> }) => {
          tools.set(tool.name, tool);
          Object.assign(window, { __agentTools: tools });
        },
      },
    });
  });
}

async function agentSet(page: Page, ref: string, value: string) {
  await page.evaluate(
    async ([name, next]) => {
      const host = window as unknown as {
        __agentTools?: Map<string, { execute: (input: object) => Promise<unknown> }>;
      };
      const act = host.__agentTools?.get("act");
      if (act === undefined) throw new Error("missing act");
      await act.execute({ steps: [{ ref: name, action: "setValue", args: [next] }] });
    },
    [ref, value],
  );
}

async function exportedDecisions(page: Page): Promise<unknown> {
  for (const stage of ["choosingTools", "building", "done"]) {
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", stage);
  }
  const text = await page.locator(".handoff pre").innerText();
  return (JSON.parse(text) as { decisions?: unknown }).decisions;
}

test("decision choices are 44 pixels on every side and a pick is marked by an indicator, not colour alone", async ({
  page,
}) => {
  await settledHosting(page);
  const cards = page.locator("[data-gap='hosting'] label[data-slot='card']");
  await expect(cards).toHaveCount(3);
  for (let index = 0; index < 3; index += 1) {
    const box = await cards.nth(index).boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(43.9);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(43.9);
  }
  await page.getByRole("radio", { name: "App platform", exact: true }).click();
  const selected = page.locator("[data-gap='hosting'] label[data-slot='card'][data-selected='true']");
  await expect(selected).toHaveCount(1);
  await expect(selected.locator("[data-slot='radio-indicator']")).toBeVisible();
  await expect(page.getByRole("radio", { name: "App platform", exact: true })).toHaveAttribute("aria-checked", "true");
  const toggle = await page.getByRole("button", { name: "Add a note", exact: true }).boundingBox();
  expect(toggle?.height ?? 0).toBeGreaterThanOrEqual(43.9);
  expect(toggle?.width ?? 0).toBeGreaterThanOrEqual(43.9);
});

test("axe stays clean at 1280, 390 and 360 with a decided card, its note and the routing list open", async ({ page }) => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
    { width: 360, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await settledHosting(page);
    await page.getByRole("radio", { name: "Own server", exact: true }).click();
    await page.getByRole("button", { name: "Add a note", exact: true }).click();
    await page.getByLabel("Note").fill("Behind the VPN.");
    await expect
      .poll(async () => page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length))
      .toBe(0);
    const results = await new AxeBuilder({ page }).withTags(tags).analyze();
    expect(results.violations, `${viewport.width}x${viewport.height}`).toEqual([]);
  }
  await open(page);
  await page.getByRole("radio", { name: "In my words", exact: true }).first().click();
  await page.getByRole("button", { name: "Routing decisions · 7" }).click();
  await expect(page.locator(".routing-list [data-slot='decision-card']")).toHaveCount(7);
  const results = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(results.violations, "routing list open").toEqual([]);
});

test("the keyboard picks a choice with the arrow keys and opens the note with Enter", async ({ page }) => {
  test.skip(narrow(page), "Keyboard focus order is the same at both widths; the wide run covers it.");
  await settledHosting(page);
  await page.getByRole("radio", { name: "Static host", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "App platform", exact: true })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Add a note", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Note")).toBeFocused();
});

test("a decision settles in 160 ms with the SDK animateIn and never blocks input", async ({ page }) => {
  test.skip(narrow(page), "Timing is the same at both widths.");
  await toEditingWebsite(page);
  await page.evaluate(() => {
    const seen: number[] = [];
    Object.assign(window, { __settle: seen });
    document.addEventListener(
      "transitionend",
      (event) => {
        const target = event.target;
        if (target instanceof HTMLElement && target.matches("[data-slot='decision-card']") && event.propertyName === "opacity") {
          seen.push(event.elapsedTime);
        }
      },
      true,
    );
  });
  await page.locator("[data-gap='hosting']").getByRole("button", { name: "Decided", exact: true }).click();
  const card = page.locator("[data-gap='hosting'] [data-slot='decision-card']");
  await expect(card).toBeVisible();
  await page.getByRole("radio", { name: "Own server", exact: true }).click();
  await expect(page.getByRole("radio", { name: "Own server", exact: true })).toHaveAttribute("aria-checked", "true");
  await expect(card).not.toHaveAttribute("inert", "");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __settle: number[] }).__settle.length)).toBeGreaterThan(0);
  const [elapsed] = await page.evaluate(() => (window as unknown as { __settle: number[] }).__settle);
  expect((elapsed ?? 0) * 1000).toBeGreaterThanOrEqual(120);
  expect((elapsed ?? 0) * 1000).toBeLessThanOrEqual(240);
});

test("reduced motion shortens the settle to a fade with no movement", async ({ page }) => {
  test.skip(narrow(page), "Timing is the same at both widths.");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await settledHosting(page);
  const style = await page
    .locator("[data-gap='hosting'] [data-slot='decision-card']")
    .evaluate((el) => ({ property: getComputedStyle(el).transitionProperty, duration: getComputedStyle(el).transitionDuration }));
  expect(style.property).toBe("opacity");
  expect(Number.parseFloat(style.duration) * 1000).toBeLessThanOrEqual(100);
});

test("an agent pick stays a suggestion until a human confirms, and only then reaches the handoff", async ({ page }) => {
  test.skip(narrow(page), "The agent flow is the same at both widths.");
  await installAgent(page);
  await settledHosting(page);
  await agentSet(page, hostingQuestion, "app-platform");
  const card = page.locator("[data-gap='hosting'] [data-slot='decision-card']");
  await expect(card).toHaveAttribute("data-by", "agent");
  await expect(card.locator("[data-slot='decision-proposal']")).toContainText("Agent suggested this.");
  await expect(page.locator("html")).not.toHaveAttribute("data-change-source", "agent", { timeout: 5000 });
  await card.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(card).toHaveAttribute("data-by", "human");
  await expect(card.locator("[data-slot='decision-proposal']")).toHaveCount(0);
  expect(await exportedDecisions(page)).toEqual([{ card: "hosting", choice: "app-platform" }]);
});

test("an unconfirmed agent pick is left out of the handoff", async ({ page }) => {
  test.skip(narrow(page), "The agent flow is the same at both widths.");
  await installAgent(page);
  await settledHosting(page);
  await agentSet(page, hostingQuestion, "app-platform");
  await expect(page.locator("[data-gap='hosting'] [data-slot='decision-card']")).toHaveAttribute("data-by", "agent");
  expect(await exportedDecisions(page)).toBeUndefined();
});

test("a settled card, the routing list and the note fit with no overlap or sideways overflow", async ({ page }) => {
  for (const width of [1280, 390, 360, 320]) {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 740 });
    await settledHosting(page);
    await page.getByRole("radio", { name: "Own server", exact: true }).click();
    await page.getByRole("button", { name: "Add a note", exact: true }).click();
    await page.getByLabel("Note").fill("A long note that wraps over more than one line at the narrowest width.");
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sideways, `${width} page`).toBeLessThanOrEqual(1);
    const card = page.locator("[data-gap='hosting']");
    const box = await card.boundingBox();
    expect(box).not.toBeNull();
    const parts = page.locator("[data-gap='hosting'] label[data-slot='card'], [data-gap='hosting'] .note-toggle, [data-gap='hosting'] textarea");
    const boxes: Box[] = [];
    for (let index = 0; index < (await parts.count()); index += 1) {
      const part = await parts.nth(index).boundingBox();
      if (part !== null) boxes.push(part);
    }
    for (let left = 0; left < boxes.length; left += 1) {
      for (let right = left + 1; right < boxes.length; right += 1) {
        const a = boxes[left];
        const b = boxes[right];
        if (a !== undefined && b !== undefined) expect(overlaps(a, b), `${width} parts ${left}/${right}`).toBe(false);
      }
    }
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll("[data-gap='hosting'] [data-slot='decision-card'] *")].filter((el) => {
        const node = el as HTMLElement;
        return node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflowX === "visible" && node.clientWidth > 0 && node.tagName !== "SPAN";
      }).length,
    );
    expect(clipped, `${width} clipped text`).toBe(0);
    await open(page);
    await page.getByRole("radio", { name: "In my words", exact: true }).first().click();
    await page.getByRole("button", { name: "Routing decisions · 7" }).click();
    const list = await page.locator(".routing-list").boundingBox();
    expect(list).not.toBeNull();
    expect((list?.x ?? 0) + (list?.width ?? 0)).toBeLessThanOrEqual(width + 1);
    expect(list?.x ?? 0).toBeGreaterThanOrEqual(-1);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide, `${width} routing`).toBeLessThanOrEqual(1);
  }
});

const previewViewports = [
  { width: 320, height: 640 },
  { width: 360, height: 740 },
  { width: 1280, height: 800 },
] as const;

async function wireHeight(page: Page): Promise<number> {
  const box = await page.locator(".ask .wire").boundingBox();
  return box?.height ?? 0;
}

async function answerWhatOwn(page: Page) {
  await page.getByRole("radio", { name: "In my words", exact: true }).first().click();
  await page.getByLabel("Describe what you are making").fill("A calm tool for a small studio");
}

async function addReachGap(page: Page) {
  const choice = page.getByRole("radio", { name: "A page", exact: true });
  if (!(await choice.isVisible())) {
    for (let step = 0; step < 4; step += 1) {
      const next = page.getByRole("button", { name: "Next", exact: true });
      if (!(await next.isVisible()) || (await next.isDisabled())) break;
      await next.click();
      if (await choice.isVisible()) break;
    }
  }
  await choice.scrollIntoViewIfNeeded();
  await choice.click();
  await expect(page.locator("[data-gap='hosting']")).toBeVisible();
}

async function routingTrigger(page: Page) {
  const toggle = page.getByRole("button", { name: /Routing decisions ·/ });
  await toggle.scrollIntoViewIfNeeded();
  return toggle;
}

async function expectControlsWhileCollapsed(page: Page) {
  const toggle = await routingTrigger(page);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  const id = await toggle.getAttribute("aria-controls");
  expect(id, "aria-controls while collapsed").toBeTruthy();
  await expect(page.locator(`[id="${id ?? ""}"]`)).toHaveCount(1);
}

test("the live mockup stays at least 80 px in every routing state, and aria-controls resolves while collapsed", async ({
  page,
}) => {
  for (const viewport of previewViewports) {
    await page.setViewportSize(viewport);
    await open(page);
    await answerWhatOwn(page);
    const collapsedNoGaps = await wireHeight(page);
    expect(collapsedNoGaps, `${viewport.width} collapsed, no gaps`).toBeGreaterThanOrEqual(80);
    await expectControlsWhileCollapsed(page);

    await addReachGap(page);
    const collapsedWithGaps = await wireHeight(page);
    expect(collapsedWithGaps, `${viewport.width} collapsed, with gaps`).toBeGreaterThanOrEqual(80);
    await expectControlsWhileCollapsed(page);

    await (await routingTrigger(page)).click();
    await expect(await routingTrigger(page)).toHaveAttribute("aria-expanded", "true");
    const gapsPlusList = await wireHeight(page);
    expect(gapsPlusList, `${viewport.width} gaps plus list open`).toBeGreaterThanOrEqual(80);

    await open(page);
    await answerWhatOwn(page);
    await (await routingTrigger(page)).click();
    await expect(await routingTrigger(page)).toHaveAttribute("aria-expanded", "true");
    const listOpen = await wireHeight(page);
    expect(listOpen, `${viewport.width} list open, no gaps`).toBeGreaterThanOrEqual(80);
  }
});
