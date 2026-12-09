import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { cssTokens } from "@visualizer/core";
import { expect } from "vitest";

export type Rule = { selectors: string[]; body: string };

export function rules(file: string): Rule[] {
  const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const found: Rule[] = [];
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

export function declaration(file: string, selector: string, property: string): string | undefined {
  const matches = rules(file).filter((rule) => rule.selectors.includes(selector));
  const values = matches.flatMap((rule) =>
    [...rule.body.matchAll(new RegExp(`(?:^|[;\\s])${property}\\s*:\\s*([^;]+)`, "g"))].map((hit) => (hit[1] ?? "").trim()),
  );
  return values.at(-1);
}

export function token(value: string | undefined): string {
  const name = /^var\((--[a-z-]+)\)$/.exec(value ?? "")?.[1];
  const hex = name === undefined ? undefined : (cssTokens as Record<string, string>)[name];
  if (hex === undefined) throw new Error(`not a token reference: ${value}`);
  return hex;
}

export function channel(hex: string, index: number): number {
  const raw = Number.parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
  return raw <= 0.04045 ? raw / 12.92 : ((raw + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  return 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
}

export function contrast(a: string, b: string): number {
  const left = luminance(a);
  const right = luminance(b);
  return (Math.max(left, right) + 0.05) / (Math.min(left, right) + 0.05);
}

export function near(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThan(0.06);
}

export function lengthPx(value: string | undefined, rootPx: number): number {
  const match = /^([0-9.]+)(px|rem)$/.exec(value ?? "");
  if (match === null) throw new Error(`not a length: ${value}`);
  return Number(match[1]) * (match[2] === "rem" ? rootPx : 1);
}
