import { expect, test, type Page } from "@playwright/test";
import { narrow, open } from "./support.js";

async function choose(page: Page, name: string) {
  const radio = page.getByRole("radio", { name, exact: true });
  if (narrow(page) && (await radio.count()) === 0) {
    await page.getByRole("button", { name: "Next", exact: true }).click();
  }
  await radio.click();
}

async function fillExport(page: Page) {
  await open(page);
  for (const name of ["Web app", "Users", "Records", "A page"]) await choose(page, name);
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "editing");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "choosingTools");
  for (const name of ["TypeScript", "React", "Vite"]) {
    await page.getByRole("button", { name, exact: true }).click();
  }
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "building");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "done");
}

type Reach = {
  equal: boolean;
  lastKey: string;
  overflows: boolean;
  hintAtRest: boolean;
  hintAtEnd: boolean;
  keyInside: boolean;
  endInside: boolean;
};

async function readReach(page: Page): Promise<Reach> {
  await expect
    .poll(async () =>
      page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length),
    )
    .toBe(0);
  const rest = await page.evaluate(() => {
    const pre = document.querySelector(".handoff pre");
    const mark = document.querySelector("[data-export]");
    if (!(pre instanceof HTMLElement) || !(mark instanceof HTMLElement)) {
      return { equal: false, lastKey: "", overflows: false, hintAtRest: false };
    }
    const text = pre.textContent ?? "";
    const exported = mark.getAttribute("data-export") ?? "";
    const parsed: unknown = JSON.parse(exported);
    const keys = parsed !== null && typeof parsed === "object" ? Object.keys(parsed) : [];
    const style = getComputedStyle(pre, "::after");
    const hintAtRest = style.content !== "none" && style.content !== "normal" && Number(style.opacity) > 0.5;
    return {
      equal: text === exported,
      lastKey: keys.at(-1) ?? "",
      overflows: pre.scrollHeight > pre.clientHeight + 1,
      hintAtRest,
    };
  });
  await page.locator(".handoff pre").evaluate((node) => {
    if (!(node instanceof HTMLElement)) return;
    if (node.scrollHeight > node.clientHeight + 1) node.scrollTop = node.scrollHeight;
  });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
  const end = await page.evaluate(() => {
    const pre = document.querySelector(".handoff pre");
    if (!(pre instanceof HTMLElement)) return { hintAtEnd: true, keyInside: false, endInside: false };
    const block = pre;
    const text = block.textContent ?? "";
    const parsed: unknown = JSON.parse(document.querySelector("[data-export]")?.getAttribute("data-export") ?? "{}");
    const keys = parsed !== null && typeof parsed === "object" ? Object.keys(parsed) : [];
    const lastKey = keys.at(-1) ?? "";
    function shown(): boolean {
      const style = getComputedStyle(block, "::after");
      if (style.content === "none" || style.content === "normal") return false;
      return Number(style.opacity) > 0.5;
    }
    function box(needle: string): DOMRect | null {
      const idx = text.lastIndexOf(needle);
      if (idx < 0) return null;
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      let offset = 0;
      let node = walker.nextNode();
      while (node) {
        const value = node.textContent ?? "";
        if (offset + value.length > idx) {
          const range = document.createRange();
          const start = idx - offset;
          range.setStart(node, start);
          range.setEnd(node, start + needle.length);
          return range.getBoundingClientRect();
        }
        offset += value.length;
        node = walker.nextNode();
      }
      return null;
    }
    function inside(rect: DOMRect | null): boolean {
      if (rect === null || rect.height < 1 || rect.width < 1) return false;
      const edge = block.getBoundingClientRect();
      const slop = 1;
      return (
        rect.top >= edge.top - slop &&
        rect.bottom <= edge.bottom + slop &&
        rect.left >= edge.left - slop &&
        rect.right <= edge.right + slop &&
        rect.bottom <= window.innerHeight + slop &&
        rect.top >= -slop
      );
    }
    return {
      hintAtEnd: shown(),
      keyInside: inside(box(`"${lastKey}"`)),
      endInside: inside(box("}")),
    };
  });
  return { ...rest, ...end };
}

test("a short export sits fully inside the block", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.locator("[data-view]")).toHaveAttribute("data-view", "done");
  const reach = await readReach(page);
  expect(reach.equal).toBe(true);
  expect(reach.overflows).toBe(false);
  expect(reach.hintAtRest).toBe(false);
  expect(reach.keyInside).toBe(true);
  expect(reach.endInside).toBe(true);
});

test("the on-screen export matches the file and its last key is fully inside the block", async ({ page }) => {
  await fillExport(page);
  await expect(page.getByRole("button", { name: "Copy", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Download", exact: true })).toBeVisible();
  const reach = await readReach(page);
  expect(reach.equal).toBe(true);
  expect(reach.lastKey).toBe("tools");
  expect(reach.overflows).toBe(true);
  expect(reach.hintAtRest).toBe(true);
  expect(reach.hintAtEnd).toBe(false);
  expect(reach.keyInside).toBe(true);
  expect(reach.endInside).toBe(true);
});
