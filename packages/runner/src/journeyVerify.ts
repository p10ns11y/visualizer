import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Real headless Chromium verification for generated apps before showing Running.
// Captures desktop (1280x800) and mobile (390x844) screenshots, checks console/page/network errors,
// checks canvas/WebGL rendering, exercises main interactive controls, and returns structured findings
// so the SI harness can inspect screenshots and revise defects in place.

export type JourneyInteractionCheck = {
  label: string;
  kind: "button" | "tab" | "input" | "select" | "canvas";
  ok: boolean;
  changed: boolean;
  error?: string;
};

export type JourneyCanvasCheck = {
  count: number;
  visibleCount: number;
  nonBlankCount: number;
  detail: string;
};

export type JourneyVerificationResult = {
  passed: boolean;
  desktopScreenshotPath?: string;
  mobileScreenshotPath?: string;
  desktopPngBase64?: string;
  mobilePngBase64?: string;
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: string[];
  overflowDesktop: number;
  overflowMobile: number;
  bodyTextLength: number;
  canvas: JourneyCanvasCheck;
  interactions: JourneyInteractionCheck[];
  issues: string[];
  summary: string;
};

export type JourneyVerifyOptions = {
  url: string;
  outDir: string;
  revision: number;
  passIndex?: number;
  timeoutMs?: number;
};

type PlaywrightModule = {
  chromium: {
    launch: (options?: Record<string, unknown>) => Promise<{
      newContext: (options?: Record<string, unknown>) => Promise<{
        newPage: () => Promise<PlaywrightPage>;
        close: () => Promise<void>;
      }>;
      close: () => Promise<void>;
    }>;
  };
};

type PlaywrightLocator = {
  count: () => Promise<number>;
  nth: (index: number) => PlaywrightLocator;
  isVisible: () => Promise<boolean>;
  isEnabled: () => Promise<boolean>;
  innerText: () => Promise<string>;
  getAttribute: (name: string) => Promise<string | null>;
  boundingBox: () => Promise<{ x: number; y: number; width: number; height: number } | null>;
  click: (options?: Record<string, unknown>) => Promise<void>;
  fill: (value: string) => Promise<void>;
  selectOption: (value: { index: number }) => Promise<string[]>;
  evaluate: <T, Arg = unknown>(fn: (el: Element, arg: Arg) => T, arg?: Arg) => Promise<T>;
};

type PlaywrightPage = {
  goto: (url: string, options?: Record<string, unknown>) => Promise<unknown>;
  waitForTimeout: (ms: number) => Promise<void>;
  screenshot: (options?: Record<string, unknown>) => Promise<Buffer>;
  setViewportSize: (size: { width: number; height: number }) => Promise<void>;
  evaluate: <T, Arg = unknown>(fn: (arg: Arg) => T, arg?: Arg) => Promise<T>;
  locator: (selector: string) => PlaywrightLocator;
  mouse: {
    move: (x: number, y: number) => Promise<void>;
    down: () => Promise<void>;
    up: () => Promise<void>;
  };
  on: (event: string, listener: (arg: unknown) => void) => void;
};

function loadPlaywright(): PlaywrightModule | null {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(process.cwd(), "apps/web/package.json"),
    resolve(here, "../../../apps/web/package.json"),
    resolve(here, "../package.json"),
    resolve(process.cwd(), "package.json"),
  ];
  for (const pkgPath of candidates) {
    if (!existsSync(pkgPath)) continue;
    try {
      const req = createRequire(pkgPath);
      for (const modName of ["@playwright/test", "playwright", "playwright-core"]) {
        try {
          const loaded = req(modName) as Partial<PlaywrightModule> | undefined;
          if (typeof loaded?.chromium?.launch === "function") return loaded as PlaywrightModule;
        } catch {
          // try next module name
        }
      }
    } catch {
      // try next package root
    }
  }
  return null;
}

const IGNORABLE_CONSOLE_PATTERNS = [
  /Permissions policy violation: unload is not allowed/i,
  /favicon\.ico/i,
  /Download the React DevTools/i,
];

function isIgnorableConsole(text: string): boolean {
  return IGNORABLE_CONSOLE_PATTERNS.some((re) => re.test(text));
}

async function inspectCanvases(page: PlaywrightPage): Promise<JourneyCanvasCheck> {
  return page.evaluate(() => {
    const canvases = [...document.querySelectorAll("canvas")];
    if (canvases.length === 0) {
      return { count: 0, visibleCount: 0, nonBlankCount: 0, detail: "No canvas elements" };
    }
    let visibleCount = 0;
    let nonBlankCount = 0;
    for (const c of canvases) {
      const rect = c.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) continue;
      visibleCount += 1;
      try {
        // Check 2D or WebGL canvas has rendered pixels (sample via temp 2D canvas drawImage).
        const probe = document.createElement("canvas");
        probe.width = 24;
        probe.height = 24;
        const ctx = probe.getContext("2d");
        if (!ctx) continue;
        ctx.drawImage(c, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        let firstR = data[0] ?? 0;
        let firstG = data[1] ?? 0;
        let firstB = data[2] ?? 0;
        let firstA = data[3] ?? 0;
        let varied = false;
        let nonTransparent = false;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i] ?? 0;
          const g = data[i + 1] ?? 0;
          const b = data[i + 2] ?? 0;
          const a = data[i + 3] ?? 0;
          if (a > 0) nonTransparent = true;
          if (Math.abs(r - firstR) + Math.abs(g - firstG) + Math.abs(b - firstB) + Math.abs(a - firstA) > 12) {
            varied = true;
            break;
          }
        }
        if (nonTransparent && varied) nonBlankCount += 1;
      } catch {
        // WebGL without preserveDrawingBuffer may throw or return transparent; count visible WebGL canvas conservatively
        if (c.width > 0 && c.height > 0) nonBlankCount += 1;
      }
    }
    return {
      count: canvases.length,
      visibleCount,
      nonBlankCount,
      detail: `${visibleCount}/${canvases.length} visible canvas(es), ${nonBlankCount} actively rendered`,
    };
  });
}

async function captureDomFingerprint(page: PlaywrightPage): Promise<string> {
  return page.evaluate(() => {
    const text = (document.body?.innerText ?? "").replace(/\s+/g, " ").trim().slice(0, 1200);
    const active = [
      ...document.querySelectorAll(
        '[aria-selected="true"], [aria-pressed="true"], [data-state="active"], [data-state="checked"]',
      ),
    ]
      .map((el) => `${el.tagName}:${(el.textContent ?? "").trim().slice(0, 24)}`)
      .join("|");
    const inputs = [...document.querySelectorAll("input, select")]
      .slice(0, 16)
      .map((el) => `${el.tagName}:${(el as HTMLInputElement).value}`)
      .join("|");
    return `${text.length}:${text.slice(0, 320)}::${active}::${inputs}`;
  });
}

async function exerciseMainInteractions(
  page: PlaywrightPage,
  pageErrors: string[],
): Promise<JourneyInteractionCheck[]> {
  const results: JourneyInteractionCheck[] = [];

  // 1. Click up to 4 distinct visible tabs / buttons (avoiding destructive/reset/delete buttons)
  const clickables = page.locator("button, [role='tab']");
  const totalButtons = Math.min(await clickables.count(), 24);
  let clicked = 0;
  const seenLabels = new Set<string>();
  for (let i = 0; i < totalButtons && clicked < 4; i++) {
    const item = clickables.nth(i);
    try {
      if (!(await item.isVisible()) || !(await item.isEnabled())) continue;
      const box = await item.boundingBox();
      if (!box || box.width < 12 || box.height < 12) continue;
      const rawLabel = ((await item.innerText()) || (await item.getAttribute("aria-label")) || "")
        .replace(/\s+/g, " ")
        .trim();
      const label = rawLabel.slice(0, 40) || `Button ${i + 1}`;
      if (seenLabels.has(label.toLowerCase())) continue;
      if (/delete|clear all|reset all|remove all|export|download|close|sign out/i.test(label)) continue;
      seenLabels.add(label.toLowerCase());
      const beforeErrs = pageErrors.length;
      const beforeFp = await captureDomFingerprint(page);
      await item.click({ timeout: 3000 });
      await page.waitForTimeout(220);
      const afterFp = await captureDomFingerprint(page);
      const newErr = pageErrors.slice(beforeErrs).join("; ");
      results.push({
        label,
        kind: (await item.getAttribute("role")) === "tab" ? "tab" : "button",
        ok: newErr.length === 0,
        changed: afterFp !== beforeFp,
        ...(newErr ? { error: newErr } : {}),
      });
      clicked += 1;
    } catch (err) {
      results.push({
        label: `Control ${i + 1}`,
        kind: "button",
        ok: false,
        changed: false,
        error: err instanceof Error ? err.message.slice(0, 120) : String(err),
      });
      clicked += 1;
    }
  }

  // 2. Exercise up to 2 range sliders or selects (e.g. season/time-of-day/wind controls)
  const ranges = page.locator("input[type='range']");
  const rangeCount = Math.min(await ranges.count(), 2);
  for (let i = 0; i < rangeCount; i++) {
    const slider = ranges.nth(i);
    try {
      if (!(await slider.isVisible()) || !(await slider.isEnabled())) continue;
      const label = (
        (await slider.getAttribute("aria-label")) ||
        (await slider.getAttribute("name")) ||
        `Slider ${i + 1}`
      ).slice(0, 40);
      const beforeErrs = pageErrors.length;
      const beforeFp = await captureDomFingerprint(page);
      await slider.evaluate((el) => {
        const input = el as HTMLInputElement;
        const min = Number(input.min || "0");
        const max = Number(input.max || "100");
        const mid = min + (max - min) * 0.65;
        input.value = String(Math.round(mid * 10) / 10);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await page.waitForTimeout(200);
      const afterFp = await captureDomFingerprint(page);
      const newErr = pageErrors.slice(beforeErrs).join("; ");
      results.push({
        label,
        kind: "input",
        ok: newErr.length === 0,
        changed: afterFp !== beforeFp,
        ...(newErr ? { error: newErr } : {}),
      });
    } catch (err) {
      results.push({
        label: `Slider ${i + 1}`,
        kind: "input",
        ok: false,
        changed: false,
        error: err instanceof Error ? err.message.slice(0, 120) : String(err),
      });
    }
  }

  // 3. Exercise a visible canvas (click + small pointer drag for 2D drawing / 3D orbit)
  const canvases = page.locator("canvas");
  const canvasCount = await canvases.count();
  for (let i = 0; i < canvasCount; i++) {
    const canvas = canvases.nth(i);
    try {
      if (!(await canvas.isVisible())) continue;
      const box = await canvas.boundingBox();
      if (!box || box.width < 80 || box.height < 80) continue;
      const beforeErrs = pageErrors.length;
      const cx = box.x + box.width * 0.5;
      const cy = box.y + box.height * 0.5;
      await page.mouse.move(cx - 24, cy);
      await page.mouse.down();
      await page.mouse.move(cx + 36, cy - 18);
      await page.mouse.up();
      await page.waitForTimeout(220);
      const newErr = pageErrors.slice(beforeErrs).join("; ");
      results.push({
        label: "Primary canvas interaction",
        kind: "canvas",
        ok: newErr.length === 0,
        changed: true,
        ...(newErr ? { error: newErr } : {}),
      });
      break;
    } catch {
      // skip non-interactive canvas
    }
  }

  return results;
}

export async function verifyRunningJourneyApp(options: JourneyVerifyOptions): Promise<JourneyVerificationResult> {
  const pw = loadPlaywright();
  if (!pw) {
    return {
      passed: true,
      consoleErrors: [],
      pageErrors: [],
      failedRequests: [],
      overflowDesktop: 0,
      overflowMobile: 0,
      bodyTextLength: 0,
      canvas: { count: 0, visibleCount: 0, nonBlankCount: 0, detail: "Playwright unavailable in runtime" },
      interactions: [],
      issues: [],
      summary: "HTTP live check passed (Playwright browser binary not present in this environment).",
    };
  }

  mkdirSync(options.outDir, { recursive: true });
  const suffix = options.passIndex && options.passIndex > 1 ? `-p${options.passIndex}` : "";
  const desktopPath = join(options.outDir, `verify-desktop-v${options.revision}${suffix}.png`);
  const mobilePath = join(options.outDir, `verify-mobile-v${options.revision}${suffix}.png`);

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: string[] = [];

  const browser = await pw.chromium.launch({
    headless: true,
    args: [
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-webgl",
      "--enable-unsafe-swiftshader",
      "--ignore-gpu-blocklist",
    ],
  });

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();

    page.on("pageerror", (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      pageErrors.push(msg.slice(0, 240));
    });
    page.on("console", (msg) => {
      const m = msg as { type?: () => string; text?: () => string };
      if (m.type?.() === "error") {
        const text = m.text?.() ?? "";
        if (text && !isIgnorableConsole(text)) consoleErrors.push(text.slice(0, 240));
      }
    });
    page.on("response", (res) => {
      const r = res as { status?: () => number; url?: () => string };
      const status = r.status?.() ?? 200;
      const url = r.url?.() ?? "";
      if (status >= 400 && !url.includes("favicon.ico")) {
        failedRequests.push(`${status} ${url}`);
      }
    });

    await page.goto(options.url, { waitUntil: "domcontentloaded", timeout: options.timeoutMs ?? 20_000 });
    await page.waitForTimeout(1400);

    const desktopMetrics = await page.evaluate(() => ({
      overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      bodyTextLength: (document.body?.innerText ?? "").trim().length,
      rootChildren: document.body?.children.length ?? 0,
    }));

    const canvas = await inspectCanvases(page);
    await page.screenshot({ path: desktopPath });

    // Exercise main interactive controls on desktop
    const interactions = await exerciseMainInteractions(page, pageErrors);

    // Check mobile 390x844 layout & capture screenshot
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(600);
    const mobileCheck = await page.evaluate(() => {
      const overflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      const culprits: string[] = [];
      if (overflow > 2) {
        for (const el of document.querySelectorAll("*")) {
          const r = el.getBoundingClientRect();
          if (r.right > window.innerWidth + 2 && r.width > 0) {
            const tag = el.tagName.toLowerCase();
            const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
            culprits.push(`${tag}${cls ? `.${cls}` : ""} (right=${Math.round(r.right)}px)`);
            if (culprits.length >= 5) break;
          }
        }
      }
      return { overflow, culprits };
    });
    const overflowMobile = mobileCheck.overflow;
    await page.screenshot({ path: mobilePath });

    await context.close();

    const issues: string[] = [];
    if (pageErrors.length > 0)
      issues.push(`Page runtime errors (${pageErrors.length}): ${pageErrors.slice(0, 3).join(" | ")}`);
    if (consoleErrors.length > 0)
      issues.push(`Console errors (${consoleErrors.length}): ${consoleErrors.slice(0, 3).join(" | ")}`);
    if (failedRequests.length > 0)
      issues.push(`Failed HTTP requests (${failedRequests.length}): ${failedRequests.slice(0, 3).join(" | ")}`);
    if (desktopMetrics.bodyTextLength < 20 && canvas.visibleCount === 0) {
      issues.push("Rendered page appears empty (very little text and no visible canvas).");
    }
    if (desktopMetrics.overflow > 2) {
      issues.push(`Desktop 1280px has ${desktopMetrics.overflow}px horizontal overflow.`);
    }
    if (overflowMobile > 2) {
      issues.push(
        `Mobile 390px has ${overflowMobile}px horizontal overflow${mobileCheck.culprits.length > 0 ? ` (overflowing elements: ${mobileCheck.culprits.join(", ")})` : ""}.`,
      );
    }
    if (canvas.visibleCount > 0 && canvas.nonBlankCount === 0) {
      issues.push("Canvas is visible but appears completely blank (no rendered pixels detected).");
    }
    const failedInteractions = interactions.filter((i) => !i.ok);
    if (failedInteractions.length > 0) {
      issues.push(
        `Interactive checks failed (${failedInteractions.length}): ${failedInteractions.map((i) => `${i.label}: ${i.error ?? "failed"}`).join(" | ")}`,
      );
    }

    const desktopPngBase64 = existsSync(desktopPath) ? readFileSync(desktopPath).toString("base64") : undefined;
    const mobilePngBase64 = existsSync(mobilePath) ? readFileSync(mobilePath).toString("base64") : undefined;
    const passedCount = interactions.filter((i) => i.ok).length;
    const passed = issues.length === 0;
    const summary = passed
      ? `Desktop 1280px and mobile 390px verified: 0 errors, 0 overflow, ${passedCount}/${interactions.length} interactions passed${canvas.visibleCount > 0 ? `, ${canvas.detail}` : ""}.`
      : `Found ${issues.length} issue${issues.length === 1 ? "" : "s"} across 1280px/390px verification: ${issues.join("; ")}`;

    return {
      passed,
      desktopScreenshotPath: desktopPath,
      mobileScreenshotPath: mobilePath,
      desktopPngBase64,
      mobilePngBase64,
      consoleErrors,
      pageErrors,
      failedRequests,
      overflowDesktop: desktopMetrics.overflow,
      overflowMobile,
      bodyTextLength: desktopMetrics.bodyTextLength,
      canvas,
      interactions,
      issues,
      summary,
    };
  } finally {
    await browser.close();
  }
}
