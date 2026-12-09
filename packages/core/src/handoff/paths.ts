import { defaultTemplate } from "../ask/templates.js";
import { emptyDesign } from "../ask/gaps.js";
import { applyFlowEvent, createFlow, flowAtStage } from "../flow/apply.js";
import { createEditStack, type EditInputs } from "../flow/edits.js";
import { createStepStack, trailFor } from "../flow/stack.js";
import type { FlowState } from "../flow/schema.js";
import { emptyTools } from "../tools/presets.js";
import { emptyStart } from "../start/schema.js";
import { readStoredSession, writeStoredSession, type SessionStorage } from "../persist/session.js";
import { type HandoffFixture, buildFixtureHandoff, fixtureDecisions, fixtureInput } from "./fixtures.js";
import { handoffInputOf } from "../flow/context.js";
import { handoffJson } from "./export.js";

function flowToDone(): FlowState {
  let flow = createFlow();
  for (let step = 0; step < 4; step += 1) {
    const next = applyFlowEvent(flow, flow.stateVersion, { type: "START" });
    if (!next.ok) throw new Error("could not advance to done");
    flow = next.state;
  }
  return flow;
}

function memoryStorage(): SessionStorage {
  let value: string | null = null;
  return {
    get: () => value,
    set: (next) => {
      value = next;
      return true;
    },
    remove: () => {
      value = null;
      return true;
    },
  };
}

export function backAndReenterThenExport(fixture: HandoffFixture): string {
  const input = fixtureInput(fixture);
  let flow = flowToDone();
  const stack = createStepStack(trailFor(flow.stage));
  const asking = stack.goTo("asking");
  if (asking !== "asking") throw new Error("back-and-reenter: could not go back to asking");
  flow = flowAtStage(flow, asking);
  const answers = { ...input.answers };
  const decisions = structuredClone(fixtureDecisions(fixture));
  const design = structuredClone(input.design);
  const tools = structuredClone(input.tools);
  const modelId = input.modelId ?? "";
  const done = stack.goTo("done");
  if (done !== "done") throw new Error("back-and-reenter: could not re-enter done");
  flow = flowAtStage(flow, done);
  if (flow.stage !== "done") throw new Error("back-and-reenter: flow is not at done");
  return handoffJson(handoffInputOf({ answers, decisions, design, tools, modelId, template: defaultTemplate }));
}

export async function reloadThenExport(fixture: HandoffFixture): Promise<string> {
  const storage = memoryStorage();
  const flow = flowToDone();
  const input = fixtureInput(fixture);
  const steps = trailFor(flow.stage);
  writeStoredSession(storage, {
    flow,
    answers: input.answers,
    decisions: fixtureDecisions(fixture),
    design: input.design,
    tools: input.tools,
    modelId: input.modelId ?? "",
    template: defaultTemplate,
    start: emptyStart,
    steps,
  });
  const loaded = readStoredSession(storage);
  if (loaded === null) {
    throw new Error("reload path: session did not restore");
  }
  return handoffJson(handoffInputOf(loaded));
}

export function undoThenExport(fixture: HandoffFixture): string {
  const input = fixtureInput(fixture);
  const flow = flowToDone();
  const stack = createStepStack(trailFor(flow.stage));
  const filled: EditInputs = {
    answers: structuredClone(input.answers),
    decisions: structuredClone(fixtureDecisions(fixture)),
    design: structuredClone(input.design),
    tools: structuredClone(input.tools),
    modelId: input.modelId ?? "",
    template: defaultTemplate,
    start: emptyStart,
    steps: stack.trail(),
  };
  const snapshot = structuredClone({ flow, ...filled });
  const edits = createEditStack(filled);
  edits.record({
    answers: {},
    decisions: {},
    design: emptyDesign,
    tools: emptyTools,
    modelId: "",
    template: defaultTemplate,
    start: emptyStart,
    steps: trailFor("asking"),
  });
  const undone = edits.undo();
  if (undone === undefined) throw new Error("undo path: edit stack did not restore");
  const restoredStack = createStepStack(trailFor(snapshot.flow.stage, snapshot.steps));
  if (restoredStack.trail().at !== undone.steps.at || restoredStack.trail().line.join() !== undone.steps.line.join()) {
    throw new Error("undo path: step trail did not restore");
  }
  return handoffJson(handoffInputOf(undone));
}

export { buildFixtureHandoff, memoryStorage };
