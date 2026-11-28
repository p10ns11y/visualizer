import { describe, expect, it } from "vitest";
import { choicesFrom, emptyTools, encodeTools, toggleTool, toolPresets } from "./presets.js";

describe("tool presets", () => {
  it("records picks from the preset list and ignores anything else", () => {
    expect(toolPresets.map((tool) => tool.id)).toEqual(["typescript", "react", "vite"]);
    const picked = toggleTool(toggleTool(emptyTools, "react"), "typescript");
    expect(picked.picked).toEqual(["typescript", "react"]);
    expect(encodeTools(picked)).toBe("typescript,react");
    expect(toggleTool(picked, "react").picked).toEqual(["typescript"]);
    expect(toggleTool(picked, "python")).toBe(picked);
    expect(choicesFrom(["vite", "nope", "typescript"]).picked).toEqual(["typescript", "vite"]);
    expect(encodeTools(emptyTools)).toBe("");
  });
});
