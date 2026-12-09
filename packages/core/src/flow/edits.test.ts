import { emptyStart } from "../start/schema.js";
import { defaultTemplate } from "../ask/templates.js";
import { answersOf } from "../ask/questions.js";
import { describe, expect, it } from "vitest";
import { emptyDesign } from "../ask/gaps.js";
import { emptyTools } from "../tools/presets.js";
import { createEditStack, type EditInputs } from "./edits.js";
import { trailFor } from "./stack.js";

function inputs(what?: string): EditInputs {
  return {
    answers: what === undefined ? {} : answersOf({ what }),
    decisions: {},
    design: emptyDesign,
    tools: emptyTools,
    modelId: "",
    template: defaultTemplate,
    start: emptyStart,
    steps: trailFor("asking"),
  };
}

describe("edit stack", () => {
  it("starts with nothing to undo", () => {
    const edits = createEditStack(inputs());
    expect(edits.canUndo()).toBe(false);
    expect(edits.undo()).toBeUndefined();
  });

  it("undoes one change at a time and returns the earlier inputs", () => {
    const edits = createEditStack(inputs());
    edits.record(inputs("website"));
    edits.record(inputs("game"));
    expect(edits.undo()?.answers).toEqual(answersOf({ what: "website" }));
    expect(edits.undo()?.answers).toEqual({});
    expect(edits.canUndo()).toBe(false);
  });

  it("keeps snapshots apart from the objects it was given", () => {
    const edits = createEditStack(inputs());
    const next = { ...inputs("website"), answers: answersOf({ what: "website" }) };
    edits.record(next);
    (next.answers as { what: { choice: string } }).what.choice = "game";
    const back = edits.undo();
    expect(back?.answers).toEqual({});
    expect(next.answers.what?.choice).toBe("game");
  });

  it("starts over on reset", () => {
    const edits = createEditStack(inputs());
    edits.record(inputs("website"));
    edits.reset(inputs("website"));
    expect(edits.canUndo()).toBe(false);
  });
});
