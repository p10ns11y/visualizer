import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cssTokenNames, cssTokens, gemIds, tokenCss } from "./tokens.js";

const cssPath = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../apps/web/src/tokens.css");

function namesIn(css: string): string[] {
  return [...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((match) => match[1] ?? "");
}

describe("design tokens", () => {
  it("uses the same names in the stylesheet", () => {
    const css = readFileSync(cssPath, "utf8");
    expect(namesIn(css).sort()).toEqual([...cssTokenNames].sort());
    expect(new Set(namesIn(css)).size).toBe(cssTokenNames.length);
    expect(css).toBe(tokenCss());
    expect(cssTokens["--teal"]).toBe("#0F5C50");
    expect(gemIds).toHaveLength(12);
  });
});
