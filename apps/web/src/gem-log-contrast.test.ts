import { cssTokens } from "@visualizer/core";
import { describe, expect, it } from "vitest";

import { declaration, token, contrast, near, lengthPx } from "./css-rule-helper.js";

const BROWSER_DEFAULT_PX = 16;
const rootPx = lengthPx(cssTokens["--size-ui"], BROWSER_DEFAULT_PX);

const styles = "./styles.css";

describe("log actor contrast", () => {
  const card = cssTokens["--card"];
  const ink = cssTokens["--ink"];

  it("sets the label in ink, never a gem mid", () => {
    expect(declaration(styles, ".log-actor", "color")).toBe("var(--ink)");
    expect(declaration(styles, '.log li[data-actor="agent"] .log-actor', "color")).toBeUndefined();
    const size = declaration(styles, ".log-actor", "font-size");
    expect(size).toBe("var(--size-log-actor)");
    expect(lengthPx(cssTokens["--size-log-actor"], rootPx)).toBeGreaterThanOrEqual(12);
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
