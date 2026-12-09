import { readFileSync } from "node:fs";
import { cssTokens } from "@visualizer/core";
import { describe, expect, it } from "vitest";

type Tokens = Record<string, string>;
const tokens = cssTokens as Tokens;

function rules(file: string): { selectors: string[]; body: string }[] {
  const css = readFileSync(new URL(file, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const found: { selectors: string[]; body: string }[] = [];
  const stack: { prelude: string; start: number }[] = [];
  let start = 0;
  for (let index = 0; index < css.length; index += 1) {
    const char = css[index];
    if (char === "{") {
      stack.push({ prelude: css.slice(start, index).trim(), start: index + 1 });
      start = index + 1;
    } else if (char === "}") {
      const rule = stack.pop();
      if (rule !== undefined && !rule.prelude.startsWith("@") && !stack.some((outer) => outer.prelude.startsWith("@"))) {
        found.push({ selectors: rule.prelude.split(",").map((part) => part.trim().replace(/\s+/g, " ")), body: css.slice(rule.start, index) });
      }
      start = index + 1;
    }
  }
  return found;
}

function declaration(file: string, selector: string, property: string): string | undefined {
  const values = rules(file)
    .filter((rule) => rule.selectors.includes(selector))
    .flatMap((rule) => [...rule.body.matchAll(new RegExp(`(?:^|[;\\s])${property}\\s*:\\s*([^;]+)`, "g"))].map((hit) => (hit[1] ?? "").trim()));
  return values.at(-1);
}

function colour(value: string | undefined): string {
  const hex = /^#[0-9a-f]{6}$/i.test(value ?? "") ? value : tokens[/^var\((--[a-z0-9-]+)\)$/.exec(value ?? "")?.[1] ?? ""];
  if (hex === undefined) throw new Error(`not a colour: ${value}`);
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

const styles = "../styles.css";
const motion = "../motion.css";

describe("failing-spec queue: Sensory contrast", () => {
  it.fails("C-LOG: .log-actor ink text is 16.35:1 on the card", () => {
    const label = colour(declaration(styles, ".log-actor", "color"));
    expect(declaration(styles, '.log li[data-actor="agent"] .log-actor', "color")).toBeUndefined();
    near(contrast(label, tokens["--card"] ?? ""), 16.35);
  });

  it.fails("C-ERROR: [data-error] ink on ruby-light is 11.03:1", () => {
    const text = colour(declaration(motion, '[data-error="true"]', "color"));
    const wash = colour(declaration(motion, '[data-error="true"]', "background"));
    near(contrast(text, wash), 11.03);
  });

  it.fails("C-EDGE: input and textarea edges use --line-ui at 3.81/3.43/3.52", () => {
    for (const selector of [".wire input", ".model-line input", '.model-line [data-slot="input"]', '[data-slot="note-field"] textarea']) {
      expect(declaration(styles, selector, "border"), selector).toBe("1px solid var(--line-ui)");
    }
    const edge = tokens["--line-ui"] ?? "";
    expect(edge.toUpperCase()).toBe("#5E8782");
    near(contrast(edge, tokens["--card"] ?? ""), 3.81);
    near(contrast(edge, tokens["--paper"] ?? ""), 3.43);
    near(contrast(edge, tokens["--inset"] ?? ""), 3.52);
  });
});
