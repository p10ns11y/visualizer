import { cssTokens } from "@visualizer/core";
import { describe, expect, it } from "vitest";

type Tokens = Record<string, string>;
const tokens = cssTokens as Tokens;

import { declaration, contrast, near } from "../css-rule-helper.js";

function colour(value: string | undefined): string {
  const hex = /^#[0-9a-f]{6}$/i.test(value ?? "") ? value : tokens[/^var\((--[a-z0-9-]+)\)$/.exec(value ?? "")?.[1] ?? ""];
  if (hex === undefined) throw new Error(`not a colour: ${value}`);
  return hex;
}

const styles = "styles.css";
const motion = "motion.css";

describe("failing-spec queue: Sensory contrast", () => {
  it("C-LOG: .log-actor ink text is 16.35:1 on the card", () => {
    const label = colour(declaration(styles, ".log-actor", "color"));
    expect(declaration(styles, '.log li[data-actor="agent"] .log-actor', "color")).toBeUndefined();
    near(contrast(label, tokens["--card"] ?? ""), 16.35);
  });

  it("C-ERROR: [data-error] ink on ruby-light is 11.03:1", () => {
    const text = colour(declaration(motion, '[data-error="true"]', "color"));
    const wash = colour(declaration(motion, '[data-error="true"]', "background"));
    near(contrast(text, wash), 11.03);
  });

  it("C-EDGE: input and textarea edges use --line-ui at 3.81/3.43/3.52", () => {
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
