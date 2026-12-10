import { expect, test, type Page } from "@playwright/test";
import { narrow, open, pressStart, expectStartScreen } from "./support.js";

const storedSessionKey = "visualizer:state:v1";

async function choose(page: Page, name: string) {
  const radio = page.getByRole("radio", { name, exact: true });
  if (narrow(page) && (await radio.count()) === 0) {
    await page.getByRole("button", { name: "Next", exact: true }).click();
  }
  await radio.click();
}

async function reachDone(page: Page) {
  await choose(page, "Web app");
  await choose(page, "Users");
  const stop = page.getByRole("button", { name: "Stop", exact: true });
  if ((page.viewportSize()?.width ?? 1280) < 390) await stop.dispatchEvent("click");
  else await stop.click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "done");
}

const clearButton = (page: Page) => page.getByRole("button", { name: "Clear session", exact: true });
const undoButton = (page: Page) => page.getByRole("button", { name: "Undo", exact: true });
const status = (page: Page) => page.locator("[data-slot='session-status']");

async function activeLabel(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (el === null) return "";
    return el.getAttribute("data-action") ?? el.id ?? el.tagName;
  });
}

async function storedStage(page: Page) {
  return page.evaluate((key) => {
    try {
      return (JSON.parse(window.sessionStorage.getItem(key) ?? "null") as { flow?: { stage?: string } } | null)?.flow
        ?.stage;
    } catch {
      return null;
    }
  }, storedSessionKey);
}

test("reload restores work in this tab and leaves localStorage alone", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "Web app", exact: true }).click();
  await pressStart(page);
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "editing");
  await expect.poll(() => storedStage(page)).toBe("editing");
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "editing");
  await expect(page.locator("[data-answers]")).toHaveAttribute("data-answers", "what=webApp");
  expect(await page.evaluate((key) => window.localStorage.getItem(key), storedSessionKey)).toBeNull();
});

test("Clear session is not rendered while the session is empty or before done", async ({ page }) => {
  await open(page);
  await expect(clearButton(page)).toHaveCount(0);
  await page.getByRole("radio", { name: "Web app", exact: true }).click();
  await expect(clearButton(page)).toHaveCount(0);
  await pressStart(page);
  for (const stage of ["editing", "choosingTools", "building"]) {
    await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", stage);
    await expect(clearButton(page)).toHaveCount(0);
    if (stage !== "building") await pressStart(page);
  }
  await pressStart(page);
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "done");
  await expect(clearButton(page)).toHaveCount(1);
  await expect(page.locator("[role='toolbar'] [data-action='clear-session']")).toHaveCount(0);
});

for (const size of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
  { width: 360, height: 740 },
]) {
  test(`Clear session fits on one line without clipping at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    await open(page);
    await reachDone(page);
    const button = clearButton(page);
    await button.scrollIntoViewIfNeeded();
    const box = await button.boundingBox();
    expect(box).not.toBeNull();
    if (box === null) return;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    const fit = await button.evaluate((el) => {
      const lines = new Set([...el.getClientRects()].map((rect) => Math.round(rect.top)));
      const range = document.createRange();
      range.selectNodeContents(el);
      const rows = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
      return { lines: lines.size, rows: rows.size, clipped: el.scrollWidth > el.clientWidth };
    });
    expect(fit.rows).toBe(1);
    expect(fit.clipped).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
  });
}

test("Clear session resets in place and Undo restores without a confirmation", async ({ page }) => {
  await open(page);
  await reachDone(page);
  await expect.poll(() => storedStage(page)).toBe("done");
  const before = await page.locator("[data-export]").getAttribute("data-export");
  await page.evaluate(() => {
    document.querySelector("main[data-screen]")?.setAttribute("data-same-node", "true");
  });
  await clearButton(page).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expectStartScreen(page);
  await expect(page.locator("main[data-screen]")).toHaveAttribute("data-same-node", "true");
  await expect(status(page)).toHaveText("Session cleared.Undo");
  expect(await storedStage(page)).toBeUndefined();
  expect(await page.evaluate((key) => window.sessionStorage.getItem(key), storedSessionKey)).toBeNull();
  await undoButton(page).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "done");
  await expect(page.locator("[data-export]")).toHaveAttribute("data-export", before ?? "");
  await expect(undoButton(page)).toHaveCount(0);
  await expect.poll(() => storedStage(page)).toBe("done");
});

test("the Undo status is fixed, polite, and causes no layout shift", async ({ page }) => {
  await open(page);
  await reachDone(page);
  await clearButton(page).click();
  await expect(status(page)).toHaveAttribute("role", "status");
  await expect(status(page)).toHaveAttribute("aria-live", "polite");
  await expect(undoButton(page)).toBeVisible();
  await page.waitForFunction(() => document.getAnimations().every((item) => item.playState !== "running"));
  const position = await status(page).evaluate((el) => getComputedStyle(el).position);
  expect(position).toBe("fixed");
  const probes = ["section.view", "[data-slot='step-bar']", "#stage-line", "[data-slot='control-bar']"];
  const measure = () =>
    page.evaluate((selectors) => {
      const out: Record<string, number | null> = {};
      for (const selector of selectors) {
        const rect = document.querySelector(selector)?.getBoundingClientRect();
        out[selector] = rect === undefined ? null : Math.round(rect.y * 10) / 10;
      }
      const chip = document.querySelector("[role='radio']")?.getBoundingClientRect();
      out.chip = chip === undefined ? null : Math.round(chip.y * 10) / 10;
      return out;
    }, probes);
  const shown = await measure();
  await page.evaluate(() => {
    const w = window as unknown as { __shift: number };
    w.__shift = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) w.__shift += (entry as unknown as { value: number }).value;
    }).observe({ type: "layout-shift", buffered: false });
  });
  await page.keyboard.press("Escape");
  await expect(undoButton(page)).toHaveCount(0);
  await page.waitForTimeout(150);
  const hidden = await measure();
  expect(hidden).toEqual(shown);
  expect(await page.evaluate(() => (window as unknown as { __shift: number }).__shift)).toBe(0);
});

test("the status stays inside the viewport and covers no control", async ({ page }) => {
  await open(page);
  await reachDone(page);
  await clearButton(page).click();
  await expect(undoButton(page)).toBeVisible();
  await page.waitForFunction(() => document.getAnimations().every((item) => item.playState !== "running"));
  const size = page.viewportSize() ?? { width: 1280, height: 800 };
  const notice = await page.locator("[data-session-cleared]").boundingBox();
  expect(notice).not.toBeNull();
  if (notice === null) return;
  expect(notice.x).toBeGreaterThanOrEqual(0);
  expect(notice.x + notice.width).toBeLessThanOrEqual(size.width);
  expect(notice.y).toBeGreaterThanOrEqual(0);
  expect(notice.y + notice.height).toBeLessThanOrEqual(size.height);
  const covered = await page.evaluate((box) => {
    const hits: string[] = [];
    const controls = document.querySelectorAll("button, [role='radio'], [role='textbox'], input, a[href], [tabindex='0']");
    for (const el of controls) {
      if (el.closest("[data-slot='session-status']") !== null || el.closest("[inert]") !== null) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const x = Math.min(rect.right, box.x + box.width) - Math.max(rect.left, box.x);
      const y = Math.min(rect.bottom, box.y + box.height) - Math.max(rect.top, box.y);
      if (x > 1 && y > 1) hits.push(el.getAttribute("aria-label") ?? el.textContent ?? el.tagName);
    }
    return hits;
  }, notice);
  expect(covered).toEqual([]);
  const undo = await undoButton(page).boundingBox();
  expect(undo?.height ?? 0).toBeGreaterThanOrEqual(44);
});

test("focus goes to Undo after Clear and to the stage heading after Undo", async ({ page }) => {
  await open(page);
  await reachDone(page);
  await clearButton(page).click();
  await expect(undoButton(page)).toBeFocused();
  await undoButton(page).press("Enter");
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "done");
  expect(await activeLabel(page)).toBe("stage-line");
  await expect(page.locator("#stage-line")).toBeFocused();
});

test("Escape dismisses the status and the first answer dismisses it", async ({ page }) => {
  await open(page);
  await reachDone(page);
  await clearButton(page).click();
  await expect(undoButton(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(undoButton(page)).toHaveCount(0);
  await expect(page.locator("#start-heading")).toBeFocused();

  await open(page);
  await reachDone(page);
  await clearButton(page).click();
  await expect(undoButton(page)).toBeVisible();
  await choose(page, "Website");
  await expect(undoButton(page)).toHaveCount(0);
});

test("the status expires after about nine seconds and pauses on hover", async ({ page }) => {
  await open(page);
  await reachDone(page);
  await page.clock.install();
  await clearButton(page).click();
  await expect(undoButton(page)).toBeVisible();
  await page.mouse.move(2, 2);
  await page.clock.runFor(8000);
  await expect(undoButton(page)).toBeVisible();
  await page.clock.runFor(1500);
  await expect(undoButton(page)).toHaveCount(0);

  await open(page);
  await reachDone(page);
  await page.clock.install();
  await clearButton(page).click();
  const notice = page.locator("[data-session-cleared] span");
  await expect(notice).toBeVisible();
  await notice.hover();
  await page.clock.runFor(20000);
  await expect(undoButton(page)).toBeVisible();
  await page.mouse.move(600, 100);
  await page.clock.runFor(8000);
  await expect(undoButton(page)).toBeVisible();
  await page.clock.runFor(1500);
  await expect(undoButton(page)).toHaveCount(0);
});

test("the stage heading holds focus in the same commit that shows the stage", async ({ page }) => {
  await open(page);
  await choose(page, "Web app");
  await choose(page, "Users");
  await page.evaluate(() => {
    const line = document.querySelector("#stage-line");
    (window as unknown as { focusAtDone: Promise<string> }).focusAtDone = new Promise((resolve) => {
      new MutationObserver(() => {
        if (line?.getAttribute("data-stage") === "done") resolve(document.activeElement?.tagName ?? "");
      }).observe(line as Element, { attributes: true });
    });
  });
  const stop = page.getByRole("button", { name: "Stop", exact: true });
  if ((page.viewportSize()?.width ?? 1280) < 390) await stop.dispatchEvent("click");
  else await stop.click();
  expect(await page.evaluate(() => (window as unknown as { focusAtDone: Promise<string> }).focusAtDone)).toBe("H2");
});

test("the status waits while Undo has keyboard focus", async ({ page }) => {
  await open(page);
  await reachDone(page);
  await page.clock.install();
  await clearButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(undoButton(page)).toBeFocused();
  await page.clock.runFor(20000);
  await expect(undoButton(page)).toBeVisible();
  await page.keyboard.press("Tab");
  await page.clock.runFor(9500);
  await expect(undoButton(page)).toHaveCount(0);
});

test("a refused write keeps Undo and says Not saved in this browser", async ({ page }) => {
  await page.addInitScript((key) => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name: string, value: string) {
      if (name === key) throw new DOMException("full", "QuotaExceededError");
      return write.call(this, name, value);
    };
  }, storedSessionKey);
  await open(page);
  await reachDone(page);
  await expect(status(page)).toContainText("Not saved in this browser");
  const before = await page.locator("[data-export]").getAttribute("data-export");
  await clearButton(page).click();
  await expectStartScreen(page);
  await expect(undoButton(page)).toBeVisible();
  await undoButton(page).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "done");
  await expect(page.locator("[data-export]")).toHaveAttribute("data-export", before ?? "");
});

test("storage that throws on access keeps Undo and says so", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "sessionStorage", {
      configurable: true,
      get() {
        throw new DOMException("denied", "SecurityError");
      },
    });
  });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await reachDone(page);
  await expect(status(page)).toContainText("Not saved in this browser");
  const before = await page.locator("[data-export]").getAttribute("data-export");
  await clearButton(page).click();
  await expect(undoButton(page)).toBeVisible();
  await undoButton(page).click();
  await expect(page.locator("[data-export]")).toHaveAttribute("data-export", before ?? "");
});

test("a stored done stage with no answers falls back to a fresh asking stage", async ({ page }) => {
  await open(page);
  await page.evaluate((key) => {
    const entry = {
      id: "log-1",
      stateVersion: 1,
      type: "STOP",
      fromStage: "asking",
      toStage: "done",
      fromMotion: "live",
      toMotion: "live",
      fromMode: "simple",
      toMode: "simple",
    };
    const flow = { stateVersion: 1, stage: "done", motion: "live", mode: "simple", eventLog: [entry] };
    const session = {
      version: 1,
      flow,
      answers: {},
      design: { settled: [] },
      tools: { picked: [] },
      modelId: "",
    };
    window.sessionStorage.setItem(key, JSON.stringify(session));
  }, storedSessionKey);
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expectStartScreen(page);
  expect(await page.evaluate((key) => window.sessionStorage.getItem(key), storedSessionKey)).toBeNull();
});

test("an oversized stored log is cut to the limit on restore", async ({ page }) => {
  await open(page);
  await page.evaluate((key) => {
    const entry = {
      id: "log-x",
      stateVersion: 1,
      type: "START",
      fromStage: "asking",
      toStage: "editing",
      fromMotion: "live",
      toMotion: "live",
      fromMode: "simple",
      toMode: "simple",
    };
    const eventLog = Array.from({ length: 5000 }, (_, index) => ({ ...entry, id: `log-${index + 1}`, stateVersion: index + 1 }));
    const flow = { stateVersion: 5000, stage: "editing", motion: "live", mode: "simple", eventLog };
    const session = {
      version: 1,
      flow,
      answers: { what: { card: "what", choice: "webApp", by: "human", seq: 1 } },
      design: { settled: [] },
      tools: { picked: [] },
      modelId: "",
    };
    window.sessionStorage.setItem(key, JSON.stringify(session));
  }, storedSessionKey);
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "editing");
  const size = await page.evaluate((key) => (window.sessionStorage.getItem(key) ?? "").length, storedSessionKey);
  expect(size).toBeGreaterThan(0);
  expect(size).toBeLessThan(64 * 1024);
});

test("a corrupt or unknown stored session is ignored", async ({ page }) => {
  await open(page);
  await page.evaluate((key) => {
    window.sessionStorage.setItem(key, "{not-json");
  }, storedSessionKey);
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expectStartScreen(page);
  const first = await page.evaluate((key) => window.sessionStorage.getItem(key), storedSessionKey);
  expect(first).toBeNull();

  await page.evaluate((key) => {
    window.sessionStorage.setItem(key, JSON.stringify({ version: 2, answers: { what: "webApp" } }));
  }, storedSessionKey);
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expectStartScreen(page);
  await expect(page.getByRole("radio", { name: "Web app", exact: true })).not.toBeChecked();
  const second = await page.evaluate((key) => window.sessionStorage.getItem(key), storedSessionKey);
  expect(second).toBeNull();
});

test("the Clear session focus ring meets a 3:1 contrast ratio", async ({ page }) => {
  await open(page);
  await reachDone(page);
  const button = clearButton(page);
  await button.focus();
  const ratio = await button.evaluate((el) => {
    const parse = (value: string): [number, number, number] => {
      const parts = value.match(/[\d.]+/g) ?? [];
      return [Number(parts[0] ?? 0), Number(parts[1] ?? 0), Number(parts[2] ?? 0)];
    };
    const channel = (value: number) => {
      const unit = value / 255;
      return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (rgb: [number, number, number]) =>
      0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
    const ring = parse(getComputedStyle(el).outlineColor);
    const paper = parse(getComputedStyle(document.body).backgroundColor);
    const hi = Math.max(luminance(ring), luminance(paper));
    const lo = Math.min(luminance(ring), luminance(paper));
    return (hi + 0.05) / (lo + 0.05);
  });
  expect(ratio).toBeGreaterThanOrEqual(3);
});

test("a reload keeps the handoff bytes the same", async ({ page }) => {
  await open(page);
  await reachDone(page);
  await expect.poll(() => storedStage(page)).toBe("done");
  const first = await page.locator("[data-export]").getAttribute("data-export");
  expect(first).toBeTruthy();
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "done");
  const restored = await page.locator("[data-export]").getAttribute("data-export");
  expect(restored).toBe(first);
});

test("a second tab starts empty and does not overwrite the first", async ({ page, context }) => {
  await open(page);
  await page.getByRole("radio", { name: "Web app", exact: true }).click();
  await pressStart(page);
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "editing");
  const second = await context.newPage();
  await second.goto("/");
  await second.evaluate(() => document.fonts.ready);
  await expectStartScreen(second);
  const website = second.getByRole("radio", { name: "Website", exact: true });
  if ((await website.count()) === 0) {
    await second.getByRole("button", { name: "Next", exact: true }).click();
  }
  await second.getByRole("radio", { name: "Website", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "editing");
  await expect(page.locator("[data-answers]")).toHaveAttribute("data-answers", "what=webApp");
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", "editing");
  await expect(page.locator("[data-answers]")).toHaveAttribute("data-answers", "what=webApp");
  await second.close();
});
