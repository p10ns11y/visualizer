import { answersOf } from "./ask/questions.js";
import { describe, expect, it } from "vitest";
import { emptyDesign, openGaps } from "./ask/gaps.js";
import { templateFor } from "./ask/templates.js";
import { homePlace, placeStep } from "./edit/elements.js";
import { nudgeElement } from "./edit/design.js";
import { handoffJson } from "./handoff/export.js";
import { emptyTools, toggleTool } from "./tools/presets.js";
import { applyFlowEvent, createFlow } from "./flow/apply.js";
import { flowModes, flowStages, logLine } from "./flow/schema.js";
import { shellScreen, shellScreenDocument } from "./shell.js";
import { viewFor } from "./view/map.js";

describe("flow screen", () => {
  it("CF-01 shows the stage and the event log", () => {
    expect(shellScreen).toEqual({
      screens: ["flow"],
      scroll: false,
      shows: ["stage", "view", "log"],
    });
    for (const mode of flowModes) {
      for (const stage of flowStages) {
        expect(viewFor(mode, stage).stage).toBe(stage);
      }
    }
    expect(viewFor("simple", "asking").nodes.some((node) => node.kind === "collapsible")).toBe(false);
    expect(viewFor("advanced", "asking").nodes.at(-1)).toEqual({ kind: "collapsible", label: "later" });
    expect(shellScreen.screens).toHaveLength(1);
    expect(shellScreenDocument).toEqual(expect.any(Object));
    const start = createFlow();
    expect(start.stage).toBe("asking");
    expect(start.mode).toBe("simple");
    expect(start.eventLog).toEqual([]);
    const stepped = applyFlowEvent(start, start.stateVersion, { type: "START" });
    expect(stepped.ok).toBe(true);
    if (!stepped.ok) return;
    expect(stepped.state.stage).toBe("editing");
    expect(stepped.state.eventLog).toHaveLength(1);
    expect(logLine(stepped.state.eventLog[0]!)).toBe("START asking to editing");
  });

  it("CF-02 recomputes gap cards from answers and leaves the event log alone", () => {
    const start = createFlow();
    expect(start.eventLog).toEqual([]);
    expect(viewFor("simple", "asking").nodes[1]).toEqual({ kind: "ask" });
    expect(templateFor("website").title).toBe("Harbour notes");
    expect(openGaps(answersOf({ what: "website" }), emptyDesign).map((gap) => gap.id)).toEqual(["hosting"]);
    const next = openGaps(answersOf({ what: "website", who: "users" }), emptyDesign).map((gap) => gap.id);
    expect(next).toEqual(["auth", "hosting"]);
    expect(start.eventLog).toEqual([]);
  });

  it("CF-03 moves one element, recomputes gaps, and reaches building with no tool choice", () => {
    const start = createFlow();
    expect(viewFor("simple", "editing").nodes[1]).toEqual({ kind: "edit" });
    expect(viewFor("simple", "choosingTools").nodes[1]).toEqual({ kind: "tools" });
    const moved = nudgeElement(emptyDesign, "website-2", placeStep, 0, homePlace(2));
    expect(openGaps(answersOf({ what: "website" }), emptyDesign).map((gap) => gap.id)).toEqual(["hosting"]);
    expect(openGaps(answersOf({ what: "website" }), moved).map((gap) => gap.id)).toEqual(["hosting", "layout"]);
    expect(emptyTools.picked).toEqual([]);
    expect(start.eventLog).toEqual([]);
    const editing = applyFlowEvent(start, start.stateVersion, { type: "START" });
    expect(editing.ok).toBe(true);
    if (!editing.ok) return;
    expect(editing.state.stage).toBe("editing");
    const choosing = applyFlowEvent(editing.state, editing.state.stateVersion, { type: "START" });
    expect(choosing.ok).toBe(true);
    if (!choosing.ok) return;
    expect(choosing.state.stage).toBe("choosingTools");
    const building = applyFlowEvent(choosing.state, choosing.state.stateVersion, { type: "START" });
    expect(building.ok).toBe(true);
    if (!building.ok) return;
    expect(building.state.stage).toBe("building");
    expect(building.state.eventLog.map((entry) => entry.type)).toEqual(["START", "START", "START"]);
  });

  it("CF-04 reaches done and exports the answers, the design, and the tools", () => {
    expect(viewFor("simple", "done").nodes[1]).toEqual({ kind: "handoff" });
    expect(viewFor("advanced", "done").nodes[1]).toEqual({ kind: "handoff" });
    const start = createFlow();
    const editing = applyFlowEvent(start, start.stateVersion, { type: "START" });
    expect(editing.ok).toBe(true);
    if (!editing.ok) return;
    const choosing = applyFlowEvent(editing.state, editing.state.stateVersion, { type: "START" });
    expect(choosing.ok).toBe(true);
    if (!choosing.ok) return;
    const building = applyFlowEvent(choosing.state, choosing.state.stateVersion, { type: "START" });
    expect(building.ok).toBe(true);
    if (!building.ok) return;
    const done = applyFlowEvent(building.state, building.state.stateVersion, { type: "START" });
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(done.state.stage).toBe("done");
    const moved = nudgeElement(emptyDesign, "website-2", placeStep, 0, homePlace(2));
    const unset = JSON.parse(
      handoffJson({
        answers: answersOf({ what: "website" }),
        design: moved,
        tools: emptyTools,
      }),
    );
    expect(unset.model).toBe("unset");
    expect(unset.answers.what).toBe("website");
    expect(unset.design.places["website-2"]).toBeDefined();
    expect(unset.tools).toEqual([]);
    const chosen = JSON.parse(
      handoffJson({
        answers: answersOf({ what: "website" }),
        design: moved,
        tools: toggleTool(emptyTools, "react"),
        modelId: "local",
      }),
    );
    expect(chosen.model).toBe("local");
    expect(chosen.tools).toEqual(["react"]);
    expect(done.state.eventLog.map((entry) => entry.type)).toEqual(["START", "START", "START", "START"]);
  });
});
