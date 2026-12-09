import { readFileSync } from "node:fs";
import { cssTokens, gems } from "@visualizer/core";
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

const motion = "./motion.css";
const styles = "./styles.css";

describe("error text contrast", () => {
  const ink = cssTokens["--ink"];

  it("sets the error in ink on the ruby wash with a ruby mid edge", () => {
    const text = token(declaration(motion, '[data-error="true"]', "color"));
    const wash = token(declaration(motion, '[data-error="true"]', "background"));
    expect(declaration(motion, '[data-error="true"]', "color")).toBe("var(--ink)");
    expect(wash).toBe(gems.ruby.light);
    near(contrast(text, wash), 11.03);
    expect(contrast(text, wash)).toBeGreaterThanOrEqual(4.5);
    expect(declaration(motion, '[data-error="true"]', "border")).toBe("1px solid var(--gem-ruby)");
    expect(contrast(gems.ruby.mid, cssTokens["--card"])).toBeGreaterThanOrEqual(3);
  });

  it("keeps the error panel in ink on paper", () => {
    expect(declaration(styles, ".error-panel", "background")).toBe("var(--paper)");
    expect(declaration(styles, ".error-panel", "color")).toBeUndefined();
    expect(declaration(styles, ".error-panel p", "color")).toBeUndefined();
    expect(declaration(styles, "body", "color")).toBe("var(--ink)");
    near(contrast(ink, cssTokens["--paper"]), 14.71);
  });
});
