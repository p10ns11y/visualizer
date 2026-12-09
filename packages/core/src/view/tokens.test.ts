import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cssTokenNames, cssTokens, gemIds, gems, themes, tokenCss } from "./tokens.js";

const here = dirname(fileURLToPath(import.meta.url));
const webSrc = resolve(here, "../../../../apps/web/src");
const css = readFileSync(join(webSrc, "tokens.css"), "utf8");

const darkNeutrals = {
  "--paper": "#16120D",
  "--card": "#221D18",
  "--surface-raised": "#29241F",
  "--inset": "#1C1712",
  "--tint": "#172F2A",
  "--tint-strong": "#1A3832",
  "--teal": "#55AA9A",
  "--teal-hover": "#64BEAD",
  "--line-ui": "#658E89",
  "--teal-line": "#335450",
  "--warm-line": "#322D26",
  "--ink": "#F1ECE4",
  "--muted": "#BBB3A6",
  "--disabled": "#7A736A",
  "--on-teal": "#081613",
  "--scrim": "rgba(6, 4, 2, 0.6)",
};

const darkGems = {
  sapphire: ["#7094C8", "#223043", "112, 148, 200"],
  emerald: ["#65AA7B", "#1C3624", "101, 170, 123"],
  amethyst: ["#A985B9", "#37293E", "169, 133, 185"],
  topaz: ["#C78E56", "#3F2A16", "199, 142, 86"],
  pearl: ["#A79D90", "#342E26", "167, 157, 144"],
  garnet: ["#BC7173", "#412727", "188, 113, 115"],
  aquamarine: ["#56A7B0", "#103539", "86, 167, 176"],
  peridot: ["#94A860", "#2B3318", "148, 168, 96"],
  citrine: ["#BCA753", "#362F10", "188, 167, 83"],
  ruby: ["#D06D78", "#432528", "208, 109, 120"],
  onyx: ["#7F7973", "#332E2A", "127, 121, 115"],
  "rose-quartz": ["#C78693", "#40272C", "199, 134, 147"],
} as const;

function declarations(block: string): Record<string, string> {
  return Object.fromEntries([...block.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map((match) => [match[1] ?? "", match[2] ?? ""]));
}

function section(source: string, opener: string): string {
  const start = source.indexOf(opener);
  expect(start, opener).toBeGreaterThanOrEqual(0);
  return source.slice(start + opener.length, source.indexOf("\n  }", start));
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? sourceFiles(path) : [path];
  });
}

describe("design tokens", () => {
  it("writes the stylesheet from the source and declares each name once in :root", () => {
    expect(css).toBe(tokenCss());
    const root = declarations(css.slice(0, css.indexOf(':root[data-theme="dark"]')));
    expect(Object.keys(root).sort()).toEqual([...cssTokenNames].sort());
    expect(cssTokens["--teal"]).toBe("#0F5C50");
    expect(gemIds).toHaveLength(12);
  });

  it("keeps the root on the light scheme and sets dark only under data-theme", () => {
    expect(css.startsWith(":root {\n  color-scheme: light;\n")).toBe(true);
    expect(css).toContain(':root[data-theme="dark"] {\n  color-scheme: dark;\n}');
    expect(css).not.toContain("prefers-color-scheme");
    expect(css).not.toContain("color-scheme: light dark");
  });

  it("gives every colour token a light and a dark value", () => {
    expect(Object.keys(themes.dark)).toEqual(Object.keys(themes.light));
    for (const [name, value] of Object.entries(themes.light)) {
      expect(value, name).not.toBe("");
      expect(themes.dark[name], name).not.toBe("");
    }
    expect(Object.keys(themes.light)).toHaveLength(17 + gemIds.length * 3);
  });

  it("carries the planned dark values", () => {
    for (const [name, value] of Object.entries(darkNeutrals)) expect(themes.dark[name], name).toBe(value);
    const dropped = new Set(["--gem-garnet-light", "--gem-rose-quartz"]);
    for (const [id, [mid, light, glow]] of Object.entries(darkGems)) {
      const gem = gems[id as keyof typeof gems];
      expect(dropped.has(`--gem-${id}`) ? gem.dark.mid : themes.dark[`--gem-${id}`], id).toBe(mid);
      expect(dropped.has(`--gem-${id}-light`) ? gem.dark.light : themes.dark[`--gem-${id}-light`], id).toBe(light);
      expect(themes.dark[`--gem-${id}-glow`], id).toBe(`rgba(${glow}, 0.26)`);
    }
  });

  it("writes the light-dark form and the hex fallback to the same pairs", () => {
    const root = declarations(css.slice(0, css.indexOf(':root[data-theme="dark"]')));
    const support = css.slice(css.indexOf("@supports not (color: light-dark(white, black))"));
    const fallbackLight = declarations(section(support, "  :root {"));
    const fallbackDark = declarations(section(support, '  :root[data-theme="dark"] {'));
    for (const [name, light] of Object.entries(themes.light)) {
      expect(root[name], name).toBe(`light-dark(${light}, ${themes.dark[name]})`);
      expect(fallbackLight[name], name).toBe(light);
      expect(fallbackDark[name], name).toBe(themes.dark[name]);
    }
    expect(Object.keys(fallbackLight)).toEqual(Object.keys(themes.light));
    expect(Object.keys(fallbackDark)).toEqual(Object.keys(themes.dark));
  });

  it("keeps the light values of every earlier colour token", () => {
    expect(cssTokens["--paper"]).toBe("#F3EDE4");
    expect(cssTokens["--card"]).toBe("#FFF9F0");
    expect(cssTokens["--ink"]).toBe("#1F1B16");
    expect(cssTokens["--line-ui"]).toBe("#5E8782");
    expect(themes.light["--gem-ruby"]).toBe("#9A3A48");
    expect(themes.light["--gem-citrine-glow"]).toBe("rgba(143, 122, 24, 0.32)");
    expect(cssTokens["--shadow-soft"]).toBe("0 10px 30px var(--shadow-tone-soft), inset 0 1px 0 var(--shadow-highlight)");
    expect(themes.light["--shadow-tone-soft"]).toBe("rgba(74, 58, 34, 0.07)");
    expect(themes.light["--shadow-tone-1"]).toBe("rgba(74, 58, 34, 0.06)");
    expect(themes.light["--shadow-highlight"]).toBe("#ffffff");
  });

  it("has no user path that turns dark on", () => {
    const files = [...sourceFiles(webSrc), resolve(webSrc, "../index.html")].filter(
      (file) => /\.(tsx?|css|html)$/.test(file) && !/\.test\./.test(file) && !file.endsWith("tokens.css"),
    );
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) expect(readFileSync(file, "utf8"), file).not.toMatch(/data-theme|dataset\.theme|color-scheme|colorScheme/);
  });
});
