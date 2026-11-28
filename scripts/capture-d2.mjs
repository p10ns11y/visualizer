import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";

const phase = process.argv[2] === "before" ? "before" : "after";
const base = process.env.VISUALIZER_PREVIEW_URL ?? "http://127.0.0.1:4173";
const outDir = path.resolve("docs/evidence/d2");
await mkdir(outDir, { recursive: true });

const questions = [
  { id: "what", label: "What are you making?" },
  { id: "who", label: "Who is it for?" },
  { id: "hold", label: "What should it hold?" },
  { id: "reach", label: "How do people open it?" },
];

const browser = await chromium.launch({ headless: true });

async function settle(page) {
  await page.goto(base, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole("radio", { name: "Web app", exact: true }).click();
  const next = page.getByRole("button", { name: "Next", exact: true });
  if (await next.isVisible()) await next.click();
  await page.getByRole("radio", { name: "Users", exact: true }).click();
  const prev = page.getByRole("button", { name: "Prev", exact: true });
  if (await prev.isVisible()) await prev.click();
}

try {
  const wide = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  await settle(wide);
  await wide.screenshot({ path: path.join(outDir, `${phase}-wide.png`) });
  await wide.close();

  const narrow = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
  });
  await settle(narrow);
  const stepped = await narrow.locator("[data-slot='step-bar']").isVisible();
  for (let index = 0; index < questions.length; index += 1) {
    const question = questions[index];
    if (stepped) {
      const current = Number(await narrow.locator("[data-slot='question-stepper']").getAttribute("data-step"));
      const delta = index - current;
      const name = delta > 0 ? "Next" : "Prev";
      for (let hop = 0; hop < Math.abs(delta); hop += 1) {
        await narrow.getByRole("button", { name, exact: true }).click();
      }
    } else {
      await narrow.locator(`#${question.id}-prompt`).scrollIntoViewIfNeeded();
    }
    await narrow.screenshot({ path: path.join(outDir, `${phase}-narrow-${question.id}.png`) });
  }
  await narrow.close();
} finally {
  await browser.close();
}
