import { describe, expect, it } from "vitest";
import { cssTokens, gemIds, gems, themes } from "./tokens.js";

const white = "#FFFFFF";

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
  const lighter = Math.max(left, right);
  const darker = Math.min(left, right);
  return (lighter + 0.05) / (darker + 0.05);
}

function near(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThan(0.06);
}

describe("token contrast", () => {
  it("meets the paper and teal ratios", () => {
    const paper = cssTokens["--paper"];
    const card = cssTokens["--card"];
    const tint = cssTokens["--tint"];
    const tintStrong = cssTokens["--tint-strong"];
    const teal = cssTokens["--teal"];
    const tealHover = cssTokens["--teal-hover"];
    const line = cssTokens["--line-ui"];
    const tealLine = cssTokens["--teal-line"];
    const ink = cssTokens["--ink"];
    const muted = cssTokens["--muted"];
    const inset = cssTokens["--inset"];
    const disabled = cssTokens["--disabled"];

    near(contrast(white, teal), 7.87);
    near(contrast(teal, card), 7.52);
    near(contrast(teal, paper), 6.77);
    near(contrast(teal, tint), 6.61);
    near(contrast(teal, tintStrong), 5.87);
    near(contrast(white, tealHover), 10.16);
    expect(contrast(white, teal)).toBeGreaterThan(4.5);
    expect(contrast(teal, tintStrong)).toBeGreaterThan(4.5);

    near(contrast(line, card), 3.81);
    near(contrast(line, paper), 3.43);
    near(contrast(line, tint), 3.35);
    expect(contrast(line, tint)).toBeGreaterThan(3);

    expect(contrast(tealLine, card)).toBeLessThan(3);
    expect(contrast(tealLine, paper)).toBeLessThan(3);

    near(contrast(ink, paper), 14.71);
    near(contrast(ink, card), 16.35);
    near(contrast(ink, tint), 14.36);
    near(contrast(ink, tintStrong), 12.76);
    near(contrast(muted, paper), 6.13);
    near(contrast(muted, card), 6.82);
    near(contrast(muted, tint), 5.99);
    near(contrast(muted, inset), 6.29);
    near(contrast(muted, tintStrong), 5.32);
    near(contrast(disabled, card), 3.59);
    expect(contrast(ink, tintStrong)).toBeGreaterThan(4.5);
    expect(contrast(muted, tintStrong)).toBeGreaterThan(4.5);
  });

  it("meets the gem ratios and keeps citrine off type", () => {
    const paper = cssTokens["--paper"];
    const card = cssTokens["--card"];
    const ink = cssTokens["--ink"];
    const muted = cssTokens["--muted"];
    const onPaper: number[] = [];
    const onCard: number[] = [];
    const inkOnLight: number[] = [];
    const mutedOnLight: number[] = [];

    for (const id of gemIds) {
      const gem = gems[id];
      const paperRatio = contrast(gem.mid, paper);
      const cardRatio = contrast(gem.mid, card);
      const inkRatio = contrast(ink, gem.light);
      const mutedRatio = contrast(muted, gem.light);
      onPaper.push(paperRatio);
      onCard.push(cardRatio);
      inkOnLight.push(inkRatio);
      mutedOnLight.push(mutedRatio);
      expect(paperRatio, id).toBeGreaterThanOrEqual(3);
      expect(cardRatio, id).toBeGreaterThanOrEqual(3);
      expect(inkRatio, id).toBeGreaterThanOrEqual(4.5);
      expect(mutedRatio, id).toBeGreaterThanOrEqual(4.5);
    }

    const citrineOnPaper = contrast(gems.citrine.mid, paper);
    expect(Math.min(...onPaper)).toBe(citrineOnPaper);
    near(citrineOnPaper, 3.63);
    near(Math.min(...onPaper), 3.63);
    near(Math.max(...onPaper), 10.42);
    near(Math.min(...onCard), 4.04);
    near(Math.max(...onCard), 11.58);
    near(Math.min(...inkOnLight), 11.03);
    near(Math.max(...inkOnLight), 13.16);
    near(Math.min(...mutedOnLight), 4.6);
    near(Math.max(...mutedOnLight), 5.48);
  });
});

describe("dark token contrast", () => {
  const dark = (name: string): string => themes.dark[name] ?? "";
  const paper = dark("--paper");
  const card = dark("--card");
  const inset = dark("--inset");
  const ink = dark("--ink");
  const muted = dark("--muted");

  it("holds ink, muted and teal on the dark grounds", () => {
    near(contrast(ink, paper), 15.85);
    near(contrast(ink, card), 14.21);
    near(contrast(ink, dark("--tint-strong")), 10.79);
    near(contrast(muted, card), 8.04);
    near(contrast(ink, dark("--surface-raised")), 13.07);
    near(contrast(muted, dark("--surface-raised")), 7.4);
    near(contrast(dark("--teal"), dark("--surface-raised")), 5.56);
    near(contrast(dark("--teal"), paper), 6.75);
    near(contrast(dark("--teal"), card), 6.05);
    near(contrast(dark("--teal"), dark("--tint-strong")), 4.59);
    near(contrast(dark("--on-teal"), dark("--teal")), 6.7);
    near(contrast(dark("--on-teal"), dark("--teal-hover")), 8.38);
    for (const ground of [paper, card, inset]) expect(contrast(dark("--line-ui"), ground)).toBeGreaterThanOrEqual(3);
    near(contrast(dark("--line-ui"), paper), 5.13);
  });

  it("holds the gem rules in dark and keeps citrine off type", () => {
    for (const id of gemIds) {
      const mid = dark(`--gem-${id}`) || gems[id].dark.mid;
      const wash = dark(`--gem-${id}-light`) || gems[id].dark.light;
      expect(contrast(ink, wash), id).toBeGreaterThanOrEqual(4.5);
      expect(contrast(muted, wash), id).toBeGreaterThanOrEqual(4.5);
      expect(contrast(mid, paper), id).toBeGreaterThanOrEqual(3);
      expect(contrast(mid, card), id).toBeGreaterThanOrEqual(3);
      expect(contrast(mid, wash), id).toBeGreaterThanOrEqual(3);
    }
    near(contrast(dark("--gem-sapphire"), paper), 6);
    near(contrast(dark("--gem-garnet"), card), 4.57);
    near(contrast(dark("--gem-ruby"), card), 4.89);
    near(contrast(dark("--gem-onyx"), card), 3.89);
    near(contrast(ink, dark("--gem-citrine")), 2.03);
    expect(contrast(ink, dark("--gem-citrine"))).toBeLessThan(4.5);
    near(contrast(dark("--on-teal"), dark("--gem-citrine")), 7.8);
  });
});


function over(fg: string, bg: string): string {
  const m = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(fg);
  if (!m) throw new Error(`not rgba: ${fg}`);
  const alpha = Number(m[4]);
  const mixed = [1, 2, 3].map((i, c) => Math.round(Number(m[i]) * alpha + Number.parseInt(bg.slice(1 + c * 2, 3 + c * 2), 16) * (1 - alpha)));
  return `#${mixed.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function exact(actual: number, expected: number, label: string) {
  expect(Math.abs(actual - expected), `${label}: ${actual.toFixed(3)} vs ${expected}`).toBeLessThan(0.0105);
}

type GemRow = readonly [id: (typeof gemIds)[number], inkOnWash: number, mutedOnWash: number, midOnPaper: number, midOnCard: number, midOnWash: number];

const lightGemTable: readonly GemRow[] = [
  ["sapphire", 11.44, 4.77, 6.39, 7.11, 4.97],
  ["emerald", 12.56, 5.24, 5.72, 6.36, 4.89],
  ["amethyst", 11.23, 4.68, 6.3, 7.01, 4.81],
  ["topaz", 12.17, 5.07, 4.94, 5.49, 4.09],
  ["pearl", 12.59, 5.24, 3.89, 4.32, 3.33],
  ["garnet", 11.13, 4.64, 8.24, 9.16, 6.23],
  ["aquamarine", 12.66, 5.28, 5.37, 5.97, 4.62],
  ["peridot", 12.97, 5.4, 4.7, 5.22, 4.14],
  ["citrine", 13.16, 5.48, 3.63, 4.04, 3.25],
  ["ruby", 11.03, 4.6, 5.87, 6.53, 4.4],
  ["onyx", 11.47, 4.78, 10.42, 11.58, 8.12],
  ["rose-quartz", 11.24, 4.69, 4.23, 4.7, 3.23],
];

const darkGemTable: readonly GemRow[] = [
  ["sapphire", 11.36, 6.43, 6.0, 5.38, 4.3],
  ["emerald", 11.14, 6.31, 6.74, 6.04, 4.74],
  ["amethyst", 11.53, 6.53, 5.99, 5.36, 4.35],
  ["topaz", 11.49, 6.51, 6.6, 5.91, 4.78],
  ["pearl", 11.41, 6.46, 6.99, 6.26, 5.03],
  ["garnet", 11.56, 6.55, 5.1, 4.57, 3.72],
  ["aquamarine", 11.23, 6.36, 6.7, 6.01, 4.75],
  ["peridot", 11.24, 6.36, 7.13, 6.39, 5.05],
  ["citrine", 11.37, 6.44, 7.8, 6.99, 5.6],
  ["ruby", 11.64, 6.59, 5.45, 4.89, 4.0],
  ["onyx", 11.41, 6.46, 4.34, 3.89, 3.12],
  ["rose-quartz", 11.56, 6.55, 6.44, 5.78, 4.7],
];

type Rows = readonly (readonly [label: string, fg: string, bg: string, expected: number, needs: number])[];

function holdRows(rows: Rows) {
  for (const [label, fg, bg, expected, needs] of rows) {
    const actual = contrast(fg, bg);
    exact(actual, expected, label);
    expect(actual, label).toBeGreaterThanOrEqual(needs);
  }
}

describe("plan 2.4 light tables", () => {
  const t = themes.light;
  const at = (name: string): string => t[name] ?? "";

  it("holds every gem row, every column", () => {
    for (const [id, inkOnWash, mutedOnWash, midOnPaper, midOnCard, midOnWash] of lightGemTable) {
      const mid = at(`--gem-${id}`) || gems[id].mid;
      const wash = at(`--gem-${id}-light`) || gems[id].light;
      holdRows([
        [`${id} ink on light`, at("--ink"), wash, inkOnWash, 4.5],
        [`${id} muted on light`, at("--muted"), wash, mutedOnWash, 4.5],
        [`${id} mid on paper`, mid, at("--paper"), midOnPaper, 3],
        [`${id} mid on card`, mid, at("--card"), midOnCard, 3],
        [`${id} mid on own light`, mid, wash, midOnWash, 3],
      ]);
    }
    expect(lightGemTable.map(([id]) => id).sort()).toEqual([...gemIds].sort());
  });

  it("holds the teal and neutral rows", () => {
    const grounds = ["--paper", "--card", "--inset", "--tint", "--tint-strong"] as const;
    const row = (name: string, fg: string, values: readonly number[], needs: number): Rows => grounds.map((g, i) => [`${name} on ${g}`, fg, at(g), values[i] ?? 0, needs] as const);
    holdRows(row("teal", at("--teal"), [6.77, 7.52, 6.94, 6.61, 5.87], 4.5));
    holdRows(row("ink", at("--ink"), [14.71, 16.35, 15.09, 14.36, 12.76], 4.5));
    holdRows(row("muted", at("--muted"), [6.13, 6.82, 6.29, 5.99, 5.32], 4.5));
    holdRows(row("edge-control", at("--line-ui"), [3.43, 3.81, 3.52, 3.35, 2.97], 0).map(([l, f, b, e]) => [l, f, b, e, l.includes("tint-strong") ? 2.9 : 3] as const));
    holdRows([
      ["white on teal", "#FFFFFF", at("--teal"), 7.87, 4.5],
      ["on-teal on teal", at("--on-teal"), at("--teal"), 7.52, 4.5],
      ["white on teal-hover", "#FFFFFF", at("--teal-hover"), 10.16, 4.5],
      ["ink on scrim over paper", at("--ink"), over(at("--scrim"), at("--paper")), 10.2, 4.5],
    ]);
  });

  it("keeps the edge-control miss on tint-strong a known miss", () => {
    expect(contrast(at("--line-ui"), at("--tint-strong"))).toBeLessThan(3);
  });

  it("holds the forbidden uses as numbers", () => {
    exact(contrast(at("--ink"), at("--gem-citrine")), 4.05, "ink on citrine mid");
    exact(contrast(at("--card"), at("--gem-citrine")), 4.04, "card on citrine mid");
    exact(contrast(at("--gem-ruby"), at("--card")), 6.53, "ruby mid as text on card");
    exact(contrast("#FFFFFF", at("--gem-ruby")), 6.83, "white on ruby mid");
  });
});

describe("plan 2.4b dark tables", () => {
  const t = themes.dark;
  const at = (name: string): string => t[name] ?? "";

  it("holds every gem row, every column", () => {
    for (const [id, inkOnWash, mutedOnWash, midOnPaper, midOnCard, midOnWash] of darkGemTable) {
      const mid = at(`--gem-${id}`) || gems[id].dark.mid;
      const wash = at(`--gem-${id}-light`) || gems[id].dark.light;
      holdRows([
        [`${id} ink on wash`, at("--ink"), wash, inkOnWash, 4.5],
        [`${id} muted on wash`, at("--muted"), wash, mutedOnWash, 4.5],
        [`${id} mid on paper`, mid, at("--paper"), midOnPaper, 3],
        [`${id} mid on card`, mid, at("--card"), midOnCard, 3],
        [`${id} mid on own wash`, mid, wash, midOnWash, 3],
      ]);
    }
    expect(darkGemTable.map(([id]) => id).sort()).toEqual([...gemIds].sort());
  });

  it("holds the dark teal and neutral rows", () => {
    const grounds = ["--paper", "--card", "--inset", "--tint", "--tint-strong", "--surface-raised"] as const;
    const row = (name: string, fg: string, values: readonly number[], needs: number): Rows => grounds.map((g, i) => [`${name} on ${g}`, fg, at(g), values[i] ?? 0, needs] as const);
    holdRows(row("teal", at("--teal"), [6.75, 6.05, 6.44, 5.15, 4.59, 5.56], 4.5));
    holdRows(row("ink", at("--ink"), [15.85, 14.21, 15.13, 12.1, 10.79, 13.07], 4.5));
    holdRows(row("muted", at("--muted"), [8.98, 8.04, 8.56, 6.85, 6.11, 7.4], 4.5));
    holdRows(row("edge-control", at("--line-ui"), [5.13, 4.6, 4.9, 3.92, 3.49, 4.23], 3));
    holdRows([
      ["on-teal on teal", at("--on-teal"), at("--teal"), 6.7, 4.5],
      ["on-teal on teal-hover", at("--on-teal"), at("--teal-hover"), 8.38, 4.5],
      ["ink over paper under the scrim", at("--ink"), over(at("--scrim"), at("--paper")), 16.82, 4.5],
    ]);
  });

  it("holds the glow row: mid at 26% on dark paper is decoration only", () => {
    const ratios = gemIds.map((id) => contrast(over(gems[id].dark.glow, at("--paper")), at("--paper")));
    expect(Math.min(...ratios)).toBeGreaterThanOrEqual(1.35);
    expect(Math.max(...ratios)).toBeLessThanOrEqual(1.63);
  });

  it("holds the two negative checks", () => {
    exact(contrast(at("--ink"), at("--gem-citrine")), 2.03, "ink on citrine mid");
    exact(contrast(at("--paper"), at("--gem-citrine")), 7.8, "dark ink on citrine mid");
  });
});
