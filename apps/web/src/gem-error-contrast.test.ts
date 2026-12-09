import { cssTokens, gems } from "@visualizer/core";
import { describe, expect, it } from "vitest";

import { declaration, token, contrast, near } from "./css-rule-helper.js";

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
