import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { open } from "./support.js";

const css = readFileSync(new URL("../../apps/web/src/tokens.css", import.meta.url), "utf8");
const support = css.slice(css.indexOf("@supports not"));

function fallback(opener: string): Record<string, string> {
  const start = support.indexOf(opener);
  const body = support.slice(start, support.indexOf("\n  }", start));
  return Object.fromEntries([...body.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map((match) => [match[1] ?? "", match[2] ?? ""]));
}

const light = fallback("  :root {");
const dark = fallback('  :root[data-theme="dark"] {');

async function resolved(page: Page, expected: Record<string, string>) {
  return page.evaluate((table) => {
    const root = document.documentElement;
    const probe = document.createElement("span");
    const literal = document.createElement("span");
    document.body.append(probe, literal);
    const wrong: string[] = [];
    for (const [name, value] of Object.entries(table)) {
      probe.style.color = `var(${name})`;
      literal.style.color = value;
      const seen = getComputedStyle(probe).color;
      const want = getComputedStyle(literal).color;
      if (seen !== want) wrong.push(`${name} ${seen} != ${want}`);
    }
    probe.remove();
    literal.remove();
    return { wrong, scheme: getComputedStyle(root).colorScheme };
  }, expected);
}

test("the pair table is complete", () => {
  expect(Object.keys(light)).toHaveLength(55);
  expect(Object.keys(dark)).toEqual(Object.keys(light));
});

test("light renders the plain hex values", async ({ page }) => {
  await open(page);
  expect(await resolved(page, light)).toEqual({ wrong: [], scheme: "light" });
});

test.describe("with a dark system setting", () => {
  test.use({ colorScheme: "dark" });

  test("the page stays light", async ({ page }) => {
    await open(page);
    expect(await resolved(page, light)).toEqual({ wrong: [], scheme: "light" });
  });
});

test("the dark values apply when a test sets data-theme", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    document.documentElement.dataset.theme = "dark";
  });
  expect(await resolved(page, dark)).toEqual({ wrong: [], scheme: "dark" });
});
