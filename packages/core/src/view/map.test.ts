import { describe, expect, it } from "vitest";
import { flowModes, flowStages } from "../flow/schema.js";
import { flowGraphPairs, missingViewCoverage, viewFor, viewMap } from "./map.js";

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
                : stage === "building"
                  ? "button"
                  : "handoff";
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
    expect(labels).toEqual(["Build"]);
    expect(viewFor("simple", "done").nodes[1]).toEqual({ kind: "handoff" });
    for (const stage of flowStages) {
      const simple = viewFor("simple", stage);
      const advanced = viewFor("advanced", stage);
      expect(simple.nodes.some((node) => node.kind === "collapsible")).toBe(false);
      expect(advanced.nodes.slice(0, simple.nodes.length)).toEqual([...simple.nodes]);
      expect(advanced.nodes.at(-1)).toEqual({ kind: "collapsible", label: "later" });
    }
  });

  it("fails when a flow-graph pair has no view", () => {
    const pairs = flowGraphPairs();
    expect(pairs.map((pair) => `${pair.mode}/${pair.stage}`).sort()).toEqual(
      flowModes.flatMap((mode) => flowStages.map((stage) => `${mode}/${stage}`)).sort(),
    );
    expect(missingViewCoverage(pairs, viewMap)).toEqual([]);
    const simple = {
      asking: viewMap.simple.asking,
      editing: viewMap.simple.editing,
      choosingTools: viewMap.simple.choosingTools,
      building: viewMap.simple.building,
    };
    expect(missingViewCoverage(pairs, { ...viewMap, simple })).toEqual(["simple/done"]);
  });
});
