import { describe, expect, it } from "vitest";
import { flowModes, flowStages } from "../flow/schema.js";
import { viewFor, viewMap } from "./map.js";

describe("view map", () => {
  it("has one spec for every mode and stage", () => {
    expect(Object.keys(viewMap).sort()).toEqual([...flowModes].sort());
    for (const mode of flowModes) {
      expect(Object.keys(viewMap[mode]).sort()).toEqual([...flowStages].sort());
      for (const stage of flowStages) {
        const spec = viewFor(mode, stage);
        expect(spec).toEqual(viewMap[mode][stage]);
        expect(spec.mode).toBe(mode);
        expect(spec.stage).toBe(stage);
        expect(spec.nodes[0]).toEqual({ kind: "stage-mark" });
        const body =
          stage === "asking"
            ? "ask"
            : stage === "editing"
              ? "edit"
              : stage === "choosingTools"
                ? "tools"
                : "button";
        expect(spec.nodes[1]?.kind).toBe(body);
      }
    }
  });

  it("gives asking, editing, and tools their own regions", () => {
    expect(viewFor("simple", "asking").nodes[1]).toEqual({ kind: "ask" });
    expect(viewFor("simple", "editing").nodes[1]).toEqual({ kind: "edit" });
    expect(viewFor("simple", "choosingTools").nodes[1]).toEqual({ kind: "tools" });
    const labels = flowStages.flatMap((stage) => {
      const node = viewFor("simple", stage).nodes[1];
      return node?.kind === "button" ? [node.label] : [];
    });
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels).toEqual(["Build", "Done"]);
    for (const stage of flowStages) {
      const simple = viewFor("simple", stage);
      const advanced = viewFor("advanced", stage);
      expect(simple.nodes.some((node) => node.kind === "collapsible")).toBe(false);
      expect(advanced.nodes.slice(0, simple.nodes.length)).toEqual([...simple.nodes]);
      expect(advanced.nodes.at(-1)).toEqual({ kind: "collapsible", label: "later" });
    }
  });
});
