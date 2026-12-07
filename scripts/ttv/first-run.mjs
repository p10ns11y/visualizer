import { chromium } from "@playwright/test";

const base = process.argv[2];
if (!base) {
  console.error("usage: node scripts/ttv/first-run.mjs <base-url>");
  process.exit(2);
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
let clicks = 0;
let steps = 0;

async function click(locator) {
  await locator.click();
  clicks += 1;
}

const started = Date.now();
await page.goto(base, { waitUntil: "domcontentloaded" });
await page.evaluate(() => document.fonts.ready);

for (const name of ["Website", "Just me", "Nothing yet", "A page"]) {
  await click(page.getByRole("radio", { name, exact: true }));
}

await page.locator("[data-preview]").waitFor();

const decided = page.getByRole("button", { name: "Decided", exact: true });
const count = await decided.count();
for (let index = 0; index < count; index += 1) {
  const button = decided.nth(index);
  if ((await button.isVisible()) && (await button.isEnabled())) await click(button);
}

for (const stage of ["editing", "choosingTools", "building", "done"]) {
  const start = page.getByRole("button", { name: "Start", exact: true });
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-action="start"]');
    return el instanceof HTMLButtonElement && !el.disabled;
  });
  await click(start);
  steps += 1;
  await page.waitForFunction(
    (expected) => document.querySelector("[data-stage]")?.getAttribute("data-stage") === expected,
    stage,
  );
}

const download = page.getByRole("button", { name: "Download", exact: true });
await download.waitFor({ state: "visible" });
await Promise.all([page.waitForEvent("download").catch(() => null), click(download)]);

const ms = Date.now() - started;
await browser.close();
console.log(JSON.stringify({ url: base, ms, clicks, steps }));
