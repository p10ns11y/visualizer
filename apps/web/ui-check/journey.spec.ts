import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";

/** Opt-in doc screenshots: set UI_SCREENSHOTS to a folder. */
async function shot(page: Page, name: string) {
  const dir = process.env.UI_SCREENSHOTS;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  const size = page.viewportSize();
  const scheme = await page.evaluate(() => (document.documentElement.classList.contains("dark") ? "dark" : "light"));
  await page.screenshot({ path: path.join(dir, `${name}-${scheme}-${size?.width ?? 0}.png`) });
}

const TTV_BUDGET_MS = 4_000;
const CARD = "Journey card";
const IDEA = "A website for a neighborhood bakery";
const SESSION_PHASE = /^(ready|running|asking|ended)$/;

type ConsoleBag = { errors: string[]; runnerHttp: string[] };

function isBrowserNoise(text: string) {
  return text.includes("Permissions policy violation: unload is not allowed");
}

function watchConsole(page: Page): ConsoleBag {
  const bag: ConsoleBag = { errors: [], runnerHttp: [] };
  page.on("console", (msg) => {
    if (msg.type() === "error" && !isBrowserNoise(msg.text())) bag.errors.push(msg.text());
  });
  page.on("pageerror", (error) => {
    bag.errors.push(error.message);
  });
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.pathname.startsWith("/runner/") && response.status() >= 400) {
      bag.runnerHttp.push(`${response.status()} ${response.request().method()} ${url.pathname}`);
    }
  });
  return bag;
}

function expectClean(bag: ConsoleBag) {
  expect(bag.errors, bag.errors.join("\n")).toEqual([]);
  expect(bag.runnerHttp, bag.runnerHttp.join("\n")).toEqual([]);
}

async function expectNoHorizontalOverflow(page: Page) {
  const measured = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(measured.scrollWidth).toBeLessThanOrEqual(measured.innerWidth);
}

async function expectAxe(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const ids = results.violations.map((violation) => violation.id);
  process.stdout.write(`axe violations ${ids.join(",") || "none"}\n`);
  expect(results.violations).toEqual([]);
}

async function openStart(page: Page, theme: "light" | "dark", viewport: { width: number; height: number }) {
  await page.addInitScript((next) => {
    try {
      localStorage.setItem("visualizer:theme", next);
    } catch {
      return;
    }
  }, theme);
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "no-preference" });
  await page.setViewportSize(viewport);
}

async function waitForSaved(page: Page) {
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 15_000 });
}

async function hideProjects(page: Page) {
  const hide = page.getByRole("button", { name: "Hide projects" }).first();
  if (await hide.isVisible()) await hide.click();
}

async function typeInto(page: Page, name: string, text: string) {
  const field = page.getByRole("textbox", { name, exact: true });
  await field.click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type(text);
}

async function pickWebsite(page: Page) {
  await typeInto(page, "Describe the idea", IDEA);
  await page.keyboard.press("Enter");
  await page.getByRole("radio", { name: "Website" }).click();
  await expect(page.locator("[data-lcv='preview']")).toBeVisible();
  await expect(page.locator("[data-lcv-machine='board']")).toBeVisible();
  await hideProjects(page);
}

async function addCanvasCard(page: Page, text = CARD) {
  await hideProjects(page);
  await page.getByRole("button", { name: "Add a freehand sheet", exact: true }).click();
  await typeInto(page, "Tell the board", text);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText(text).first()).toBeVisible();
}

async function openQuestions(page: Page) {
  const questions = page.getByRole("complementary", { name: "Questions" });
  if (await questions.isVisible()) return questions;
  const desktop = page.getByRole("button", { name: "Questions", exact: true });
  if (await desktop.isVisible()) await desktop.click();
  else await page.getByRole("button", { name: "Questions" }).click();
  await expect(questions).toBeVisible();
  return questions;
}

async function answerAndDecide(page: Page) {
  const questions = await openQuestions(page);
  await expect(page.locator("[data-lcv='must-show']").first()).toBeVisible();
  const answers: [string, string][] = [
    ["Who is it for?", "The public"],
    ["What will it hold?", "Nothing yet"],
    ["How will people reach it?", "A page"],
  ];
  for (const [prompt, choice] of answers) {
    const group = questions.getByRole("radiogroup", { name: prompt });
    if ((await group.count()) === 0) continue;
    await group.getByRole("radio", { name: choice, exact: true }).click();
  }
  const account = questions.getByRole("radiogroup", { name: "Do people need an account?" });
  if ((await account.count()) > 0) {
    await account.getByRole("radio", { name: "No account", exact: true }).click();
  }
}

async function reviewAndHandoff(page: Page) {
  const questions = await openQuestions(page);
  const review = questions.getByRole("button", { name: "Review", exact: true });
  if (await review.isVisible()) await review.click();
  const handoff = questions.getByRole("button", { name: "Hand off", exact: true });
  await expect(handoff).toBeVisible();
  await handoff.click();
  await expect(questions.getByRole("heading", { name: "Handed off" })).toBeVisible();
}

/**
 * After a viewport resize, React applies the new device role one render later. At 599 px and below the
 * desktop "Local agent" header button is replaced by the mobile "Agent" tab, so a click started on the
 * old button finds it detached and retries until the test times out. Wait until <html data-role> matches
 * the current width before choosing which control to click.
 */
async function waitForDeviceRole(page: Page) {
  await page.waitForFunction(() => {
    const role = document.documentElement.dataset.role;
    const width = window.innerWidth;
    if (width <= 599) return role === "mobile";
    if (width >= 1024) return role === "desktop";
    return role === "desktop" || role === "tablet";
  });
}

async function openRunner(page: Page) {
  const runner = page.locator("[data-lcv='runner']");
  await waitForDeviceRole(page);
  if (await runner.isVisible()) return runner;
  const local = page.getByRole("button", { name: "Local agent", exact: true });
  if (await local.isVisible()) await local.click();
  else await page.getByRole("button", { name: "Agent", exact: true }).click();
  await expect(runner).toBeVisible();
  return runner;
}

async function expectLiveSession(runner: Locator) {
  await expect(runner).toHaveAttribute("data-phase", SESSION_PHASE, { timeout: 15_000 });
  const status = runner.getByRole("status");
  await expect(status).toHaveText(/^Connected to Grok\./);
  await expect(runner.getByRole("alert")).toHaveCount(0);
  await expect(runner.getByRole("button", { name: "Connect", exact: true })).toHaveCount(0);
  await expect(runner.getByRole("button", { name: "Disconnect" })).toBeEnabled();
  await expect(runner.getByText(/^Starting/)).toHaveCount(0);
  await expect(runner.getByRole("button", { name: "New session" })).toHaveCount(0);
}

async function startInstalledHarness(page: Page, runner: Locator, keyboard = false) {
  const listed = await page.request.get("/runner/agents");
  expect(listed.status(), await listed.text()).toBeLessThan(400);
  const body = (await listed.json()) as {
    agents?: string[];
    harnesses?: { id: string; label: string; reach: string; spawn?: string }[];
  };
  process.stdout.write(
    `agents ${JSON.stringify(body.agents ?? [])} harnesses ${JSON.stringify(body.harnesses ?? [])}\n`,
  );
  const installed = body.harnesses?.find((card) => card.reach === "installed" || card.reach === "live");
  expect(installed, "installed or live harness").toBeTruthy();
  await expect(runner).not.toHaveAttribute("data-phase", "checking", { timeout: 10_000 });
  if (await runner.getByText(/^Connected to /).isVisible()) return;
  await expect(runner.getByText("grok agent stdio", { exact: true })).toBeVisible();
  const grok = runner.getByRole("radio", { name: /Grok/ });
  await expect(grok).toBeVisible({ timeout: 10_000 });
  const connect = runner.getByRole("button", { name: "Connect" });
  await expect(connect).toBeEnabled();
  await shot(page, "agent-connect");
  const started = page.waitForResponse(
    (response) => response.url().includes("/runner/start") && response.request().method() === "POST",
  );
  if (keyboard) {
    await grok.focus();
    await expect(grok).toBeFocused();
    await page.keyboard.press("Space");
    await connect.focus();
    await expect(connect).toBeFocused();
    await page.keyboard.press("Enter");
  } else {
    await grok.click();
    await connect.click();
  }
  const startReply = await started;
  expect(startReply.status(), await startReply.text()).toBeLessThan(400);
}

async function promptAgent(page: Page, runner: Locator) {
  const dock = page.getByRole("textbox", { name: "Tell the board" });
  if (!(await dock.isVisible())) return;
  const allow = runner.getByRole("button", { name: /^Allow/ }).first();
  if (await allow.isVisible()) await allow.click();
  await dock.click();
  await page.keyboard.type("Read the bakery handoff");
  // A busy agent answers 409 and the dock keeps the text, so Enter again retries the same prompt.
  let status = 0;
  for (let attempt = 0; attempt < 20 && !(status > 0 && status < 400); attempt += 1) {
    if (attempt > 0) await page.waitForTimeout(250);
    const prompted = page.waitForResponse(
      (response) => response.url().includes("/runner/prompt") && response.request().method() === "POST",
    );
    await dock.click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    status = (await prompted).status();
  }
  expect(status, "prompt accepted by the connected session").toBeLessThan(400);
  await expect(runner.getByText("Read the bakery handoff", { exact: true })).toBeVisible();
  await expect(
    runner.getByText(/I'll read the README|The agent is waiting for you|Read README.md|Done\./).first(),
  ).toBeVisible({ timeout: 15_000 });
  await shot(page, "agent-prompt");
}

async function runAgent(page: Page, keyboard = false) {
  const runner = await openRunner(page);
  await startInstalledHarness(page, runner, keyboard);
  await expectLiveSession(runner);
  await promptAgent(page, runner);
  await expectLiveSession(runner);
}

async function keyboardActivate(page: Page, name: string, root?: ReturnType<Page["locator"]>) {
  const scope = root ?? page;
  const control = scope.getByRole("button", { name, exact: true }).first();
  await control.focus();
  await expect(control).toBeFocused();
  await page.keyboard.press("Enter");
}

async function keyboardAnswer(page: Page, prompt: string, choice: string) {
  const questions = page.getByRole("complementary", { name: "Questions" });
  const radio = questions.getByRole("radiogroup", { name: prompt }).getByRole("radio", { name: choice, exact: true });
  await radio.focus();
  await expect(radio).toBeFocused();
  await page.keyboard.press("Space");
}

async function resumeOrPick(page: Page) {
  if (await page.getByRole("button", { name: /Continue / }).isVisible()) {
    await page.getByRole("button", { name: /Continue / }).click();
  } else if (await page.getByRole("button", { name: "Resume session" }).isVisible()) {
    await page.getByRole("button", { name: "Resume session" }).click();
  } else if (await page.locator("[data-lcv='preview']").isVisible()) {
    return;
  } else {
    await pickWebsite(page);
  }
  await hideProjects(page);
}

async function waitForApp(page: Page) {
  const start = page.getByRole("heading", { name: "What are you making?" });
  const preview = page.locator("[data-lcv='preview']");
  const companion = page.locator("[data-surface-profile='mobile-companion']");
  await expect(start.or(preview).or(companion)).toBeVisible({ timeout: 15_000 });
}

async function openHome(page: Page) {
  await page.goto("/");
  await waitForApp(page);
  await page.waitForLoadState("networkidle");
  await waitForApp(page);
}

async function backToStart(page: Page) {
  await openHome(page);
  const preview = page.locator("[data-lcv='preview']");
  const companion = page.locator("[data-surface-profile='mobile-companion']");
  if ((await preview.isVisible()) || (await companion.isVisible())) {
    const back = page.getByRole("button", { name: "Back to the start", exact: true });
    await expect(back).toBeVisible();
    await back.click();
  }
  await expect(page.getByRole("heading", { name: "What are you making?" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Describe the idea", exact: true })).toBeVisible();
}

test.describe.configure({ mode: "serial" });

test("cold time-to-value stays measurable on the start screen", async ({ page }) => {
  const bag = watchConsole(page);
  await openStart(page, "light", { width: 1280, height: 800 });
  const started = Date.now();
  await page.goto("/");
  await expect(page.locator("[data-slot='primary-content']")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What are you making?" })).toBeVisible();
  const elapsed = Date.now() - started;
  process.stdout.write(`ttv measured ${elapsed}ms budget ${TTV_BUDGET_MS}ms\n`);
  if (elapsed > TTV_BUDGET_MS) {
    process.stdout.write(`::warning::time-to-value ${elapsed}ms exceeds warning budget ${TTV_BUDGET_MS}ms\n`);
  }
  expectClean(bag);
});

test("workspace journey: start, pick, canvas edit, decide, handoff, agent, reload", async ({ page, request }) => {
  const bag = watchConsole(page);
  await openStart(page, "light", { width: 1280, height: 800 });
  await openHome(page);
  await expect(page.getByRole("heading", { name: "What are you making?" })).toBeVisible();
  await pickWebsite(page);
  await addCanvasCard(page);
  await hideProjects(page);
  await answerAndDecide(page);
  await reviewAndHandoff(page);
  await runAgent(page);
  await waitForSaved(page);
  const disk = await request.get("/runner/workspace");
  expect(disk.status(), await disk.text()).toBeLessThan(400);
  const payload = (await disk.json()) as { snapshot?: { items?: { text?: string }[]; flow?: string } };
  expect(payload.snapshot?.flow).toBe("handedOff");
  expect(payload.snapshot?.items?.some((item) => item.text === CARD)).toBeTruthy();
  await page.evaluate(() => {
    sessionStorage.clear();
    localStorage.removeItem("visualizer:projects:v1");
    localStorage.removeItem("visualizer:current:v1");
    localStorage.removeItem("visualizer:state:v1");
  });
  await page.reload();
  await expect(page.locator("[data-lcv='preview']")).toBeVisible();
  const restored = await request.get("/runner/workspace");
  expect(restored.status(), await restored.text()).toBeLessThan(400);
  const restoredBody = (await restored.json()) as {
    snapshot?: { items?: { text?: string }[]; flow?: string; freehand?: { id: string }[] };
  };
  expect(restoredBody.snapshot?.flow).toBe("handedOff");
  expect(restoredBody.snapshot?.items?.some((item) => item.text === CARD)).toBeTruthy();
  expect(restoredBody.snapshot?.freehand?.length ?? 0).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Freehand", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Freehand", exact: true })).toHaveAttribute("aria-pressed", "true");
  const runner = await openRunner(page);
  await expectLiveSession(runner);
  await expectNoHorizontalOverflow(page);
  expectClean(bag);
});

test("keyboard path covers the journey pointer actions", async ({ page }) => {
  const bag = watchConsole(page);
  await openStart(page, "light", { width: 1280, height: 800 });
  await backToStart(page);
  await typeInto(page, "Describe the idea", IDEA);
  await page.keyboard.press("Enter");
  await page.getByRole("radio", { name: "Website" }).click();
  await expect(page.locator("[data-lcv='preview']")).toBeVisible();
  await hideProjects(page);
  await keyboardActivate(page, "Add a freehand sheet");
  await typeInto(page, "Tell the board", "Keyboard card");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Keyboard card").first()).toBeVisible();
  const questions = page.getByRole("complementary", { name: "Questions" });
  if (!(await questions.isVisible())) await keyboardActivate(page, "Questions");
  await expect(questions).toBeVisible();
  await keyboardAnswer(page, "Who is it for?", "The public");
  await keyboardAnswer(page, "What will it hold?", "Nothing yet");
  await keyboardAnswer(page, "How will people reach it?", "A page");
  await keyboardActivate(page, "Review", questions);
  await expect(questions.getByRole("button", { name: "Hand off", exact: true })).toBeVisible();
  await keyboardActivate(page, "Hand off", questions);
  await expect(questions.getByRole("heading", { name: "Handed off" })).toBeVisible();
  await keyboardActivate(page, "Local agent");
  await runAgent(page, true);
  await page.keyboard.press("Escape");
  await expectNoHorizontalOverflow(page);
  expectClean(bag);
});

for (const theme of ["light", "dark"] as const) {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ] as const) {
    test(`open board axe ${theme} ${viewport.width}`, async ({ page }) => {
      const bag = watchConsole(page);
      await openStart(page, theme, { width: 1280, height: 800 });
      await openHome(page);
      await resumeOrPick(page);
      await hideProjects(page);
      await page.setViewportSize(viewport);
      await expect(page.locator("[data-slot='primary-content']")).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await expectAxe(page);
      if (viewport.width >= 1280) {
        await page.getByRole("button", { name: "System", exact: true }).click();
        await expect(page.locator("[data-archify-canvas='true']")).toBeVisible();
        await expectAxe(page);
        await page.getByRole("button", { name: "Design", exact: true }).click();
      }
      expectClean(bag);
    });
  }
}

test("390 px walk answers, reviews, approves, and tweaks", async ({ page }) => {
  const bag = watchConsole(page);
  await openStart(page, "light", { width: 1280, height: 800 });
  await backToStart(page);
  await pickWebsite(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("[data-surface-profile='mobile-companion']")).toBeVisible();
  await page.getByRole("button", { name: "Questions" }).click();
  const who = page.getByRole("radiogroup", { name: "Who is it for?" });
  if ((await who.count()) > 0) await who.getByRole("radio", { name: "The public", exact: true }).click();
  const hold = page.getByRole("radiogroup", { name: "What will it hold?" });
  if ((await hold.count()) > 0) await hold.getByRole("radio", { name: "Nothing yet", exact: true }).click();
  const reach = page.getByRole("radiogroup", { name: "How will people reach it?" });
  if ((await reach.count()) > 0) await reach.getByRole("radio", { name: "A page", exact: true }).click();
  const questions = page.getByRole("complementary", { name: "Questions" });
  const review = questions.getByRole("button", { name: "Review", exact: true });
  if (await review.isVisible()) await review.click();
  const handoff = questions.getByRole("button", { name: "Hand off", exact: true });
  if (await handoff.isVisible()) await handoff.click();
  await page.getByRole("button", { name: "Notes" }).click();
  await typeInto(page, "Tell the board", "Tweak the header");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Tweak the header").first()).toBeVisible();
  await page.getByRole("button", { name: "Agent", exact: true }).click();
  await runAgent(page);
  await expectNoHorizontalOverflow(page);
  expectClean(bag);
});

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 1920, height: 1080 },
  { width: 1024, height: 1366 },
  { width: 960, height: 1440 },
] as const) {
  test(`overlay drawers at ${viewport.width}x${viewport.height} keep canvas stationary with safe insets`, async ({
    page,
  }) => {
    const bag = watchConsole(page);
    await openStart(page, "light", viewport);
    await backToStart(page);
    await page.getByRole("button", { name: "Kiln & Co.", exact: true }).click();
    const canvas = page.locator("[data-lcv='preview']");
    await expect(canvas).toBeVisible();
    await hideProjects(page);
    await expect(page.locator("[data-split='true']")).toHaveCount(0);

    const baseCanvas = await canvas.boundingBox();
    expect(baseCanvas).not.toBeNull();
    if (!baseCanvas) return;

    const expectStationary = async (label: string) => {
      const next = await canvas.boundingBox();
      expect(next, label).not.toBeNull();
      if (!next) return;
      expect(Math.abs(next.x - baseCanvas.x), `${label} x`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(next.y - baseCanvas.y), `${label} y`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(next.width - baseCanvas.width), `${label} width`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(next.height - baseCanvas.height), `${label} height`).toBeLessThanOrEqual(0.5);
    };

    const preview = page.getByRole("button", { name: "Preview", exact: true });
    await expect(preview).toBeVisible();
    const previewBox = await preview.boundingBox();
    expect(previewBox).not.toBeNull();
    if (!previewBox) return;

    await openQuestions(page);
    await expect(page.locator("[data-split='true']")).toHaveCount(0);
    const sidebar = page.getByRole("complementary", { name: "Questions" });
    await expect(sidebar).toBeVisible();
    const sideBox = await sidebar.boundingBox();
    expect(sideBox).not.toBeNull();
    if (!sideBox) return;
    expect(sideBox.width).toBeGreaterThanOrEqual(319.5);
    expect(sideBox.width).toBeLessThanOrEqual(460.5);
    expect(sideBox.y + sideBox.height).toBeLessThanOrEqual(previewBox.y + 1);
    await expectStationary("questions open");

    await page.getByRole("button", { name: "Local agent", exact: true }).click();
    const runner = page.locator("[data-lcv='runner']");
    await expect(runner).toBeVisible();
    const agentBox = await runner.boundingBox();
    expect(agentBox).not.toBeNull();
    if (!agentBox) return;
    expect(agentBox.width).toBeGreaterThanOrEqual(319.5);
    expect(agentBox.width).toBeLessThanOrEqual(460.5);
    expect(agentBox.y + agentBox.height).toBeLessThanOrEqual(previewBox.y + 1);
    await expectStationary("agent open");

    await preview.click();
    await expect(preview).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: /Show projects Workspace/ }).click();
    const projects = page.getByRole("complementary", { name: "Projects" });
    await expect(projects).toBeVisible();
    const projBox = await projects.boundingBox();
    expect(projBox).not.toBeNull();
    if (!projBox) return;
    expect(projBox.width).toBeGreaterThanOrEqual(319.5);
    expect(projBox.width).toBeLessThanOrEqual(460.5);
    expect(projBox.y + projBox.height).toBeLessThanOrEqual(previewBox.y + 1);
    await expectStationary("projects open");

    await page.keyboard.press("Escape");
    await expect(projects).toHaveCount(0);
    await expectStationary("drawers closed");
    await expectNoHorizontalOverflow(page);
    expectClean(bag);
  });
}

/** Proves an element sits fully inside the viewport and is the top hit at its centre, so no ancestor clips or covers it. */
async function expectUnclipped(page: Page, target: Locator, label: string) {
  await expect(target, label).toBeVisible();
  const box = await target.boundingBox();
  const size = page.viewportSize();
  expect(box, `${label} box`).not.toBeNull();
  if (!box || !size) return;
  expect(box.x, `${label} left`).toBeGreaterThanOrEqual(0);
  expect(box.y, `${label} top`).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, `${label} right`).toBeLessThanOrEqual(size.width + 0.5);
  expect(box.y + box.height, `${label} bottom`).toBeLessThanOrEqual(size.height + 0.5);
  expect(box.width, `${label} touch width`).toBeGreaterThanOrEqual(44);
  expect(box.height, `${label} touch height`).toBeGreaterThanOrEqual(44);
  const hit = await target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
    // Edge midpoints, not corners: hit testing follows the rounded border.
    const points = [
      [cx, cy],
      [cx, r.top + 3],
      [cx, r.bottom - 3],
      [r.left + 3, cy],
      [r.right - 3, cy],
    ];
    return points
      .filter(([x, y]) => {
        const top = document.elementFromPoint(x, y);
        return !(top && (top === el || el.contains(top)));
      })
      .map(
        ([x, y]) =>
          `${Math.round(x)},${Math.round(y)} hits ${document.elementFromPoint(x, y)?.outerHTML.slice(0, 120)}`,
      );
  });
  expect(hit, `${label} is not clipped or covered`).toEqual([]);
}

/**
 * No text line is sliced by an edge: every line box that shows inside the container's visible band
 * (its box, narrowed by the whole-line mask it reports in data-cut-top / data-cut-bottom) sits fully
 * inside that band. Text inside `skip` is checked by its own call.
 */
async function expectNoSlicedText(container: Locator, label: string, skip?: string) {
  const sliced = await container.evaluate((root, skipSel) => {
    const box = root.getBoundingClientRect();
    const cutTop = Number(root.getAttribute("data-cut-top") ?? 0);
    const cutBottom = Number(root.getAttribute("data-cut-bottom") ?? box.height);
    const band = { top: box.top + cutTop, bottom: Math.min(box.top + cutBottom, window.innerHeight) };
    const out: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const host = node.parentElement;
      if (!host || !node.textContent?.trim()) continue;
      if (skipSel && host.closest(skipSel) && host.closest(skipSel) !== root) continue;
      const style = getComputedStyle(host);
      if (style.visibility === "hidden" || host.closest(".sr-only")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of Array.from(range.getClientRects())) {
        if (r.height < 1 || r.width < 1) continue;
        const overlaps = r.bottom > band.top + 0.5 && r.top < band.bottom - 0.5;
        const inside = r.top >= band.top - 0.5 && r.bottom <= band.bottom + 0.5;
        if (overlaps && !inside)
          out.push(`"${node.textContent.trim().slice(0, 40)}" ${Math.round(r.top)}..${Math.round(r.bottom)}`);
      }
    }
    return { out, band: `${Math.round(band.top)}..${Math.round(band.bottom)}` };
  }, skip);
  expect(sliced.out, `${label}: text sliced by the edge of ${sliced.band}`).toEqual([]);
}

/** Same check at scroll offsets that land mid-row, then back to where the panel put it. */
async function expectNoSlicedTextWhileScrolling(container: Locator, label: string) {
  await expectNoSlicedText(container, label);
  const start = await container.evaluate((el) => el.scrollTop);
  const room = await container.evaluate((el) => el.scrollHeight - el.clientHeight);
  for (const offset of [7, 23, 37].filter((n) => n < room)) {
    await container.evaluate((el, n) => el.scrollTo({ top: n }), offset);
    await expect(async () => expectNoSlicedText(container, `${label} scrolled ${offset}px`)).toPass({
      timeout: 2_000,
    });
  }
  await container.evaluate((el, n) => el.scrollTo({ top: n }), start);
}

async function expectTouchHeight(target: Locator, label: string) {
  const box = await target.boundingBox();
  expect(box, `${label} box`).not.toBeNull();
  expect(box?.height ?? 0, `${label} height`).toBeGreaterThanOrEqual(44);
  return box?.height ?? 0;
}

/** Visible and wholly inside the viewport, with no scrolling first. */
async function expectInViewport(page: Page, target: Locator, label: string) {
  await expect(target, label).toBeVisible();
  const box = await target.boundingBox();
  const size = page.viewportSize();
  expect(box, `${label} box`).not.toBeNull();
  if (!box || !size) return;
  expect(box.x, `${label} left`).toBeGreaterThanOrEqual(0);
  expect(box.y, `${label} top`).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, `${label} right`).toBeLessThanOrEqual(size.width + 0.5);
  expect(box.y + box.height, `${label} bottom`).toBeLessThanOrEqual(size.height + 0.5);
  // Not hidden behind a scroll container's edge either: the middle of the line is the top element.
  const shown = await target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + Math.min(8, r.width / 2), r.top + r.height / 2);
    if (top && (el === top || el.contains(top))) return "shown";
    const slot = top?.closest("[data-slot]")?.getAttribute("data-slot");
    return `${top?.tagName ?? "nothing"}${slot ? ` in ${slot}` : ""} at y ${Math.round(r.top)}`;
  });
  expect(shown, `${label} not covered or scrolled away`).toBe("shown");
}

/** One viewport, no page scroll in either axis. */
async function expectSingleViewport(page: Page, label: string) {
  const fit = await page.evaluate(() => {
    const root = document.scrollingElement ?? document.documentElement;
    return {
      x: root.scrollWidth - window.innerWidth,
      y: root.scrollHeight - window.innerHeight,
    };
  });
  expect(fit.x, `${label} horizontal scroll`).toBeLessThanOrEqual(0);
  expect(fit.y, `${label} page scroll`).toBeLessThanOrEqual(0);
}

// The Local agent panel at every supported width and theme: Connect before, then connected with a
// dock prompt, a pending approval card, and the dock. Allow and Decline stay unclipped and tappable.
// Set UI_SCREENSHOTS to a folder to also write the agent-connect-* and agent-prompt-* doc pictures.
for (const theme of ["light", "dark"] as const) {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1024, height: 1366 },
    { width: 390, height: 844 },
    { width: 360, height: 780 },
    { width: 320, height: 568 },
  ]) {
    test(`agent approval card fits ${theme} ${viewport.width}x${viewport.height}`, async ({ page, request }) => {
      await request.post("/runner/clear", { data: {} });
      await page.addInitScript((next) => localStorage.setItem("visualizer:theme", next), theme);
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.setViewportSize({ width: 1280, height: 800 });
      await openHome(page);
      await resumeOrPick(page);
      await page.setViewportSize(viewport);
      const runner = await openRunner(page);
      const connect = runner.getByRole("button", { name: "Connect", exact: true });
      await expect(connect).toBeVisible({ timeout: 10_000 });
      await expect(runner.getByText("Command to run")).toBeVisible();
      await expectSingleViewport(page, "before connect");
      await expectUnclipped(page, connect, "Connect");
      await expectNoSlicedTextWhileScrolling(runner.locator("[data-slot='agent-scroll']"), "harness list");
      await expectNoSlicedText(runner, "before connect panel", "[data-slot='agent-scroll']");
      // Claude Code is not installed in this harness, so its reason and the shared-adapter line show unselected.
      const helper = runner.getByText("Claude Agent uses the same Claude adapter here.", { exact: true });
      await expect(helper).toHaveCount(1);
      const note = runner.locator("[data-slot='claude-code-note']");
      await expect(note).toContainText("Not installed");
      await expectInViewport(page, note.locator("p").first(), "Claude Code reason");
      await expectInViewport(page, helper, "Claude adapter line");
      await shot(page, "agent-connect");
      await connect.click();
      await expectLiveSession(runner);
      const dock = page.getByRole("textbox", { name: "Tell the board" });
      await expect(dock).toBeVisible();
      await dock.click();
      await page.keyboard.type("Read the bakery handoff");
      await page.keyboard.press("Enter");
      const live = await openRunner(page);
      await expect(live.getByText("Read the bakery handoff", { exact: true })).toBeVisible();
      const allow = live.getByRole("button", { name: /^Allow: / }).first();
      const decline = live.getByRole("button", { name: /^Decline: / }).first();
      await expect(allow).toBeVisible({ timeout: 15_000 });
      await expectUnclipped(page, allow, "Allow");
      await expectUnclipped(page, decline, "Decline");
      await expect(dock).toBeVisible();
      const stop = page.getByRole("button", { name: "Stop Grok", exact: true });
      // A pending approval means Grok is still working, so the dock shows Stop in place of Send.
      await expectUnclipped(page, stop, "Stop");
      const stopHeight = await expectTouchHeight(stop, "Stop");
      process.stdout.write(`stop-height ${theme} ${viewport.width}x${viewport.height} ${stopHeight}\n`);
      await expectNoSlicedTextWhileScrolling(live.locator("[data-slot='agent-thread']"), "conversation");
      await expectNoSlicedText(live, "connected panel", "[data-slot='agent-thread']");
      await expect(live.getByText("Grok needs your answer.", { exact: true })).toBeVisible();
      await expectSingleViewport(page, "connected with approval");
      await shot(page, "agent-prompt");
      await request.post("/runner/clear", { data: {} });
    });
  }
}
