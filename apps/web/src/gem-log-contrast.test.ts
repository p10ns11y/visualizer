import { readFileSync } from "node:fs";
import { cssTokens } from "@visualizer/core";
import { describe, expect, it } from "vitest";

type Rule = { selectors: string[]; body: string };

function rules(file: string): Rule[] {
  const css = readFileSync(new URL(file, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const found: Rule[] = [];
  let depth = 0;
  let start = 0;
  let prelude = "";
  for (let index = 0; index < css.length; index += 1) {
    const char = css[index];
    if (char === "{") {
      if (depth === 0) {
        prelude = css.slice(start, index).trim();
        start = index + 1;
      }
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        if (!prelude.startsWith("@")) {
          found.push({ selectors: prelude.split(",").map((part) => part.trim()), body: css.slice(start, index) });
        }
        start = index + 1;
      }
    }
  }
  return found;
}

function declaration(file: string, selector: string, property: string): string | undefined {
  const matches = rules(file).filter((rule) => rule.selectors.includes(selector));
  const values = matches.flatMap((rule) =>
    [...rule.body.matchAll(new RegExp(`(?:^|[;\\s])${property}\\s*:\\s*([^;]+)`, "g"))].map((hit) => (hit[1] ?? "").trim()),
  );
  return values.at(-1);
}

function token(value: string | undefined): string {
  const name = /^var\((--[a-z-]+)\)$/.exec(value ?? "")?.[1];
  const hex = name === undefined ? undefined : (cssTokens as Record<string, string>)[name];
  if (hex === undefined) throw new Error(`not a token reference: ${value}`);
  return hex;
}

function channel(hex: string, index: number): number {
  const raw = Number.parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
  return raw <= 0.04045 ? raw / 12.92 : ((raw + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  return 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
}

function contrast(a: string, b: string): number {
  const left = luminance(a);
  const right = luminance(b);
  return (Math.max(left, right) + 0.05) / (Math.min(left, right) + 0.05);
}

function near(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThan(0.06);
}

function lengthPx(value: string | undefined, rootPx: number): number {
  const match = /^([0-9.]+)(px|rem)$/.exec(value ?? "");
  if (match === null) throw new Error(`not a length: ${value}`);
  return Number(match[1]) * (match[2] === "rem" ? rootPx : 1);
}

const BROWSER_DEFAULT_PX = 16;
const rootPx = lengthPx(cssTokens["--size-ui"], BROWSER_DEFAULT_PX);

const styles = "./styles.css";

describe("log actor contrast", () => {
  const card = cssTokens["--card"];
  const ink = cssTokens["--ink"];

  it("sets the label in ink, never a gem mid", () => {
    expect(declaration(styles, ".log-actor", "color")).toBe("var(--ink)");
    expect(declaration(styles, '.log li[data-actor="agent"] .log-actor', "color")).toBeUndefined();
    expect(lengthPx(declaration(styles, ".log-actor", "font-size"), rootPx)).toBeGreaterThanOrEqual(12);
    near(contrast(token(declaration(styles, ".log-actor", "color")), card), 16.35);
    expect(contrast(ink, card)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the actor colour on the pip, at 3:1 or more on the card", () => {
    expect(declaration(styles, '.log li[data-actor="human"] [data-gem="garnet"]', "color")).toBe("var(--gem-garnet)");
    expect(declaration(styles, '.log li[data-actor="agent"] [data-gem="aquamarine"]', "color")).toBe("var(--gem-aquamarine)");
    near(contrast(token(declaration(styles, '.log li[data-actor="human"] [data-gem="garnet"]', "color")), card), 9.16);
    near(contrast(token(declaration(styles, '.log li[data-actor="agent"] [data-gem="aquamarine"]', "color")), card), 5.97);
  });
});
