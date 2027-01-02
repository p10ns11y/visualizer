import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
  { width: 360, height: 800 },
  { width: 320, height: 568 },
] as const;

async function reset(page: Page, request: APIRequestContext) {
  await page.addInitScript(() => {
    localStorage.removeItem("visualizer:projects:v1");
    localStorage.removeItem("visualizer:current:v1");
    sessionStorage.clear();
  });
  const reply = await request.get("/runner/workspace");
  if (reply.ok()) {
    const body = (await reply.json()) as { projects?: { id?: unknown }[] };
    for (const project of body.projects ?? []) {
      if (typeof project.id === "string") {
        await request.post("/runner/workspace/forget", { data: { id: project.id } });
      }
    }
    await request.put("/runner/workspace/session", { data: { currentId: null, snapshot: null } });
  }
}

async function measure(page: Page) {
  return page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
    const inScroll = (node: HTMLElement) => {
      let parent = node.parentElement;
      while (parent) {
        const style = getComputedStyle(parent);
        if (/(auto|scroll)/.test(`${style.overflowX}${style.overflowY}${style.overflow}`)) return true;
        parent = parent.parentElement;
      }
      return false;
    };
    const visibleBox = (node: HTMLElement) => {
      const box = node.getBoundingClientRect();
      let left = Math.max(box.left, 0);
      let top = Math.max(box.top, 0);
      let right = Math.min(box.right, window.innerWidth);
      let bottom = Math.min(box.bottom, window.innerHeight);
      let parent = node.parentElement;
      while (parent) {
        const style = getComputedStyle(parent);
        if (style.overflow !== "visible" || style.overflowX !== "visible" || style.overflowY !== "visible") {
          const clipBox = parent.getBoundingClientRect();
          left = Math.max(left, clipBox.left);
          top = Math.max(top, clipBox.top);
          right = Math.min(right, clipBox.right);
          bottom = Math.min(bottom, clipBox.bottom);
        }
        parent = parent.parentElement;
      }
      return { left, top, right, bottom, width: right - left, height: bottom - top };
    };
    const chrome = [...document.querySelectorAll<HTMLElement>("header.shell-header, [data-name='board-dock']")];
    const clip = chrome.some((node) => {
      const box = node.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return false;
      return box.right > window.innerWidth + 1 || box.left < -1 || box.bottom > window.innerHeight + 1 || box.top < -1;
    });
    const clipped = [
      ...chrome,
      ...[...document.querySelectorAll<HTMLElement>("button, [role='radio']")].filter((node) => !inScroll(node)),
    ]
      .filter((node) => {
        const style = getComputedStyle(node);
        if (style.visibility === "hidden" || style.display === "none") return false;
        const box = node.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) return false;
        const vis = visibleBox(node);
        return vis.width + 1 < Math.min(box.width, window.innerWidth) || vis.height + 1 < Math.min(box.height, 24);
      })
      .map((node) => node.getAttribute("aria-label") ?? node.textContent?.trim() ?? node.tagName);
    const interactive = [
      ...document.querySelectorAll<HTMLElement>(
        'button, [role="button"], [role="radio"], a[href], input, select, textarea',
      ),
    ].filter((node) => {
      const style = getComputedStyle(node);
      if (style.visibility === "hidden" || style.display === "none" || style.pointerEvents === "none") return false;
      const box = visibleBox(node);
      return box.width > 1 && box.height > 1;
    });
    const overlaps: string[] = [];
    for (let i = 0; i < interactive.length; i += 1) {
      const first = interactive[i];
      if (!first) continue;
      for (let j = i + 1; j < interactive.length; j += 1) {
        const second = interactive[j];
        if (!second) continue;
        if (first.contains(second) || second.contains(first)) continue;
        const a = visibleBox(first);
        const b = visibleBox(second);
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 1 && h > 1) {
          overlaps.push(
            `${first.getAttribute("aria-label") ?? first.textContent?.trim()} <> ${second.getAttribute("aria-label") ?? second.textContent?.trim()}`,
          );
        }
      }
    }
    return { overflow, clip: clip || clipped.length > 0, clipped, overlaps };
  });
}

async function pickWebsite(page: Page) {
  const idea = page.getByRole("textbox", { name: "Describe the idea" });
  await expect(idea).toBeVisible();
  await idea.fill("A website for a neighborhood bakery");
  await idea.press("Enter");
  await page.getByRole("radio", { name: "Website" }).click();
  await expect(page.getByRole("textbox", { name: "Tell the board" })).toBeVisible();
}

async function openAgent(page: Page) {
  const companion = page.getByRole("button", { name: "Agent", exact: true });
  if (await companion.isVisible()) {
    await companion.click();
    return;
  }
  const agent = page.getByRole("button", { name: "Local agent", exact: true });
  if (await agent.isVisible()) await agent.click();
}

async function assertFit(page: Page, label: string) {
  const measured = await measure(page);
  expect(measured.overflow, `${label} ${JSON.stringify(measured)}`).toBe(false);
  expect(measured.clip, `${label} ${JSON.stringify(measured)}`).toBe(false);
  expect(measured.overlaps, `${label}\n${measured.overlaps.join("\n")}`).toEqual([]);
}

async function chromeBoxes(page: Page) {
  return page.evaluate(() => {
    const read = (selector: string) => {
      const node = document.querySelector(selector);
      if (!node) return null;
      const box = node.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    };
    return {
      header: read("header.shell-header"),
      dock: read("[data-name='board-dock']"),
      primary: read("[data-slot='primary-content']"),
    };
  });
}

function expectUnshifted(
  before: Awaited<ReturnType<typeof chromeBoxes>>,
  after: Awaited<ReturnType<typeof chromeBoxes>>,
  label: string,
) {
  for (const key of ["header", "dock", "primary"] as const) {
    const start = before[key];
    const next = after[key];
    if (!start || !next) continue;
    expect(Math.abs(next.x - start.x), `${label} ${key} x`).toBeLessThanOrEqual(0.5);
    expect(Math.abs(next.y - start.y), `${label} ${key} y`).toBeLessThanOrEqual(0.5);
    expect(Math.abs(next.width - start.width), `${label} ${key} width`).toBeLessThanOrEqual(0.5);
    expect(Math.abs(next.height - start.height), `${label} ${key} height`).toBeLessThanOrEqual(0.5);
  }
}

for (const hint of ["missing", "suboptimal"] as const) {
  for (const viewport of VIEWPORTS) {
    test(`css fit holds at ${viewport.width} with a ${hint} table hint`, async ({ page, request }) => {
      await reset(page, request);
      await page.addInitScript((value) => {
        document.documentElement.dataset.stageLayout = value;
      }, hint);
      await page.setViewportSize(viewport);
      await page.goto("/");
      await pickWebsite(page);
      await page.evaluate((value) => {
        document.documentElement.dataset.stageLayout = value;
      }, hint);
      await assertFit(page, "composing");

      const chips = page.getByRole("group", { name: "Suggestions" });
      const review = chips.getByRole("button", { name: "Review", exact: true });
      if (await review.isVisible()) await review.click();
      await assertFit(page, "reviewing");

      await openAgent(page);
      await assertFit(page, "agent");

      const handOff = chips.getByRole("button", { name: "Hand off", exact: true });
      await expect(handOff).toBeEnabled();
      const before = await chromeBoxes(page);
      await handOff.click();
      await expect(page.getByRole("alertdialog")).toBeVisible();
      expectUnshifted(before, await chromeBoxes(page), "confirm");
      await assertFit(page, "confirm");
      await page.getByRole("button", { name: "No", exact: true }).click();
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
    });
  }
}
