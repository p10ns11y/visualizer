import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { open } from "./support.js";

const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];

test("choice cards are at least 44 pixels on every side", async ({ page }) => {
  await open(page);
  const cards = page.locator("label[data-slot='card']");
  const count = await cards.count();
  expect(count).toBeGreaterThan(0);
  for (let index = 0; index < count; index += 1) {
    const card = cards.nth(index);
    if (!(await card.isVisible())) continue;
    const box = await card.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole("radio", { name: "In my words", exact: true }).first().click();
  const field = page.getByLabel("Describe what you are making");
  await expect(field).toBeVisible();
  const visible = await field.evaluate((el) => {
    const box = el.getBoundingClientRect();
    return box.top >= 0 && box.bottom <= window.innerHeight + 1 && box.left >= 0 && box.right <= window.innerWidth + 1;
  });
  expect(visible).toBe(true);
});

test("a selected card is marked by a radio indicator, not colour alone", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  const selected = page.locator("label[data-slot='card'][data-selected='true']");
  await expect(selected).toHaveCount(1);
  await expect(selected).toContainText("Website");
  await expect(selected.locator("[data-slot='radio-indicator']")).toBeVisible();
  const radio = page.getByRole("radio", { name: "Website", exact: true });
  await expect(radio).toHaveAttribute("aria-checked", "true");
});

test("axe stays clean at 1280, 390 and 360 with own words open", async ({ page }) => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
    { width: 360, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await open(page);
    await page.getByRole("radio", { name: "In my words", exact: true }).first().click();
    const field = page.getByLabel("Describe what you are making");
    await expect(field).toBeVisible();
    await field.fill("A seed-swap board for one street.");
    await expect
      .poll(async () =>
        page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length),
      )
      .toBe(0);
    const results = await new AxeBuilder({ page }).withTags(tags).analyze();
    expect(results.violations, `${viewport.width}x${viewport.height}`).toEqual([]);
  }
});

test("Start is aria-disabled and described until What is answered", async ({ page }) => {
  await open(page);
  const start = page.getByRole("button", { name: "Start", exact: true });
  await expect(start).toHaveAttribute("aria-disabled", "true");
  const describedBy = await start.getAttribute("aria-describedby");
  expect(describedBy).toBeTruthy();
  await expect(page.locator("[data-slot='start-reason']")).toHaveAttribute("id", describedBy ?? "");
  await expect(page.locator("[data-slot='start-reason']")).toHaveText(
    "Pick what you are making, or say it in your words, to start.",
  );
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  await expect(start).not.toHaveAttribute("aria-disabled", "true");
  await expect(page.locator("[data-slot='start-reason']")).toHaveCount(0);
});

test("an agent Start is refused until What is set", async ({ page }) => {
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
  await open(page);
  await page.evaluate(async () => {
    const host = window as unknown as {
      __agentTools?: Map<string, { execute: (input: object) => Promise<unknown> }>;
    };
    const act = host.__agentTools?.get("act");
    if (act === undefined) throw new Error("missing act");
    await act.execute({ steps: [{ ref: "Start", action: "press" }] });
  });
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "asking");
  await page.evaluate(async () => {
    const host = window as unknown as {
      __agentTools?: Map<string, { execute: (input: object) => Promise<unknown> }>;
    };
    const act = host.__agentTools?.get("act");
    if (act === undefined) throw new Error("missing act");
    await act.execute({ steps: [{ ref: "What are you making?", action: "setValue", args: ["website"] }] });
    await act.execute({ steps: [{ ref: "Start", action: "press" }] });
  });
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "editing");
});

test("reduced motion keeps the note reveal still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await page.getByRole("radio", { name: "In my words", exact: true }).first().click();
  await expect(page.getByLabel("Describe what you are making")).toBeVisible();
  const sampled = await page.evaluate(() => {
    const node = document.querySelector("[data-slot='note-field']");
    let maxDuration = 0;
    let moving = false;
    for (const animation of document.getAnimations()) {
      const effect = animation.effect;
      if (!(effect instanceof KeyframeEffect) || effect.target !== node) continue;
      const timing = effect.getComputedTiming();
      const duration = typeof timing.duration === "number" ? timing.duration : 0;
      if (duration > maxDuration) maxDuration = duration;
      const frames = effect.getKeyframes();
      for (const key of ["transform", "translate", "scale"]) {
        const values = frames.map((frame) => frame[key]).filter((value) => value !== undefined);
        if (values.length > 1 && values.some((value) => value !== values[0])) moving = true;
      }
    }
    const style = node === null ? "" : getComputedStyle(node).animationName;
    return { maxDuration, moving, animationName: style };
  });
  expect(sampled.moving).toBe(false);
  expect(sampled.maxDuration).toBeLessThanOrEqual(80);
  expect(sampled.animationName === "none" || sampled.animationName === "").toBe(true);
});

test("the open note field uses the question width on narrow screens", async ({ page }) => {
  const text = "A calm tool for a small studio";
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 360, height: 844 },
    { width: 320, height: 640 },
  ]) {
    await page.setViewportSize(viewport);
    await open(page);
    await page.getByRole("radio", { name: "In my words", exact: true }).first().click();
    const field = page.getByLabel("Describe what you are making");
    await expect(field).toBeVisible();
    await field.fill(text);
    const measured = await page.evaluate(() => {
      const question = document.querySelector("[data-current='true']") ?? document.querySelector(".question");
      const note = document.querySelector("[data-slot='note-field']");
      const chip = document.querySelector("[data-current='true'] label[data-slot='card'][data-selected='true']");
      const scroller = document.querySelector("[data-current='true'] .chip-scroller");
      const wire = document.querySelector(".ask .wire");
      const preview = document.querySelector(".ask .preview");
      if (chip instanceof HTMLElement) chip.scrollIntoView({ block: "nearest", inline: "nearest" });
      const box = (el: Element | null) => {
        if (el === null) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      };
      const q = box(question);
      const n = box(note);
      const c = box(chip);
      const s = box(scroller);
      const w = box(wire);
      const p = box(preview);
      const overlap = (a: typeof c, b: typeof n) =>
        a !== null && b !== null && Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1;
      const chipVisible =
        c !== null && s !== null && c.x >= s.x - 1 && c.x + c.w <= s.x + s.w + 1 && c.y >= s.y - 1 && c.y + c.h <= s.y + s.h + 1;
      return {
        fieldPct: q !== null && n !== null && q.w > 0 ? n.w / q.w : 0,
        chipVisible,
        overlap: overlap(c, n),
        wireH: w?.h ?? 0,
        wireW: w?.w ?? 0,
        previewW: p?.w ?? 0,
        pageX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(measured.fieldPct, `${viewport.width}`).toBeGreaterThanOrEqual(0.9);
    expect(measured.chipVisible, `${viewport.width}`).toBe(true);
    expect(measured.overlap, `${viewport.width}`).toBe(false);
    expect(measured.pageX, `${viewport.width}`).toBeLessThanOrEqual(1);
    if (viewport.width === 320) {
      expect(measured.wireH).toBeGreaterThanOrEqual(80);
      expect(measured.wireW).toBeGreaterThanOrEqual(measured.previewW * 0.9);
    }
  }
});
