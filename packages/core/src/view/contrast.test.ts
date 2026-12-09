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
    const danger = cssTokens["--danger"];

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
    near(contrast(danger, card), 6.27);
    expect(contrast(ink, tintStrong)).toBeGreaterThan(4.5);
    expect(contrast(muted, tintStrong)).toBeGreaterThan(4.5);
    expect(contrast(danger, card)).toBeGreaterThan(4.5);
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
      const mid = dark(`--gem-${id}`);
      const wash = dark(`--gem-${id}-light`);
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

