import { cssTokens } from "@visualizer/core";
import { describe, expect, it } from "vitest";

import { declaration, contrast, near } from "./css-rule-helper.js";

const styles = "./styles.css";
const controls = [".wire input", ".model-line input", '.model-line [data-slot="input"]', '[data-slot="note-field"] textarea'];

describe("field edge contrast", () => {
  const edge = cssTokens["--line-ui"];

  it("meets 3:1 on the card, paper and inset behind a field", () => {
    near(contrast(edge, cssTokens["--card"]), 3.81);
    near(contrast(edge, cssTokens["--paper"]), 3.43);
    near(contrast(edge, cssTokens["--inset"]), 3.52);
    for (const surface of ["--card", "--paper", "--inset"] as const) {
      expect(contrast(edge, cssTokens[surface]), surface).toBeGreaterThanOrEqual(3);
    }
  });

  it("draws every input and textarea edge with the control line", () => {
    for (const selector of controls) {
      expect(declaration(styles, selector, "border"), selector).toBe("1px solid var(--line-ui)");
    }
  });
});
