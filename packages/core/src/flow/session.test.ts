import { describe, expect, it } from "vitest";
import { machineToJSON } from "xstate";
import { settleDecision } from "../ask/gaps.js";
import { toggleTool } from "../tools/presets.js";
import { flowAtStage } from "./apply.js";
import { emptyContext } from "./context.js";
import { flowEventSchemas, flowMachine } from "./machine.js";
import { applySession, contextEventTypes, createSession, sessionMachine, type SessionEvent } from "./session.js";

function run(events: SessionEvent[], start = createSession()) {
  return events.reduce((state, event) => applySession(state, event), start);
}

describe("session machine", () => {
  it("keeps context events typed but out of the logged set", () => {
    const logged = Object.keys(flowEventSchemas);
    expect(contextEventTypes.filter((type) => logged.includes(type))).toEqual([]);
    const state = run([
      { type: "ANSWER", id: "what", value: "website", by: "human" },
      { type: "WORDS", id: "who", text: "my team", by: "human" },
      { type: "DECIDE", card: "hosting", choice: "static-host", by: "agent" },
      { type: "NOTE", card: "hosting", text: "cheap", by: "agent" },
      { type: "CONFIRM", card: "hosting" },
      { type: "MODEL", modelId: "local" },
    ]);
    expect(state.flow.eventLog).toEqual([]);
    expect(state.flow.stateVersion).toBe(0);
    expect(state.context.answers.what?.choice).toBe("website");
    expect(state.context.decisions.hosting?.by).toBe("human");
    expect(state.context.modelId).toBe("local");
  });

  it("sets the template choice through TEMPLATE, keeps it out of the log, and clears it on Reset", () => {
    const state = run([{ type: "TEMPLATE", id: "boilerplate", use: "trim" }]);
    expect(state.context.template).toEqual({ id: "boilerplate", use: "trim" });
    expect(state.flow.eventLog).toEqual([]);
    expect(applySession(state, { type: "TEMPLATE", id: "boilerplate", use: "trim" })).toBe(state);
    expect(createSession().context.template).toEqual({ id: "boilerplate", use: "as-is" });
    const started = { ...state, flow: flowAtStage(state.flow, "done") };
    expect(applySession(started, { type: "RESET" }).context.template.use).toBe("as-is");
  });

  it("returns the same state when an event changes nothing", () => {
    const state = run([{ type: "ANSWER", id: "what", value: "website", by: "human" }]);
    expect(applySession(state, { type: "MODEL", modelId: "" })).toBe(state);
    expect(applySession(state, { type: "CONFIRM", card: "hosting" })).toBe(state);
    expect(applySession(state, { type: "RESET" })).toBe(state);
  });

  it("logs flow events and clears design, tools and model on Reset", () => {
    const filled = run([
      { type: "ANSWER", id: "what", value: "website", by: "human" },
      { type: "DESIGN", design: settleDecision(createSession().context.design, "hosting") },
      { type: "TOOLS", tools: toggleTool(emptyContext.tools, "react") },
      { type: "MODEL", modelId: "local" },
    ]);
    const done = { ...filled, flow: flowAtStage(filled.flow, "done") };
    const reset = applySession(done, { type: "RESET" }, "agent");
    expect(reset.flow.stage).toBe("asking");
    expect(reset.flow.eventLog.at(-1)).toMatchObject({ type: "RESET", actor: "agent" });
    expect(reset.context).toEqual({ ...emptyContext, answers: filled.context.answers });
  });

  it("moves the design with the answer to what", () => {
    const state = run([
      { type: "ANSWER", id: "what", value: "website", by: "human" },
      { type: "DESIGN", design: settleDecision(createSession().context.design, "hosting") },
      { type: "ANSWER", id: "what", value: "game", by: "human" },
    ]);
    expect(state.context.design.settled).toEqual([]);
  });

  it("jumps steps without a log line and puts a cleared session back", () => {
    const start = run([{ type: "ANSWER", id: "what", value: "website", by: "human" }]);
    const ahead = { ...start, flow: flowAtStage(start.flow, "building") };
    const back = applySession(ahead, { type: "STEP", stage: "editing" });
    expect(back.flow.stage).toBe("editing");
    expect(back.flow.eventLog).toEqual(ahead.flow.eventLog);
    const cleared = applySession(back, { type: "CLEAR" });
    expect(cleared).toEqual(createSession());
    expect(applySession(cleared, { type: "RETURN", flow: back.flow, context: back.context })).toEqual(back);
  });

  it("shares the stage and mode graph with the formal machine", () => {
    type Graph = { states: { stage: { states: { done: { on: Record<string, unknown> } } } } };
    const formal = machineToJSON(flowMachine) as unknown as Graph;
    const session = machineToJSON(sessionMachine) as unknown as Graph;
    expect(Object.keys(session.states.stage.states.done.on)).toEqual(["RESET"]);
    session.states.stage.states.done.on = formal.states.stage.states.done.on;
    expect(JSON.stringify(session.states)).toBe(JSON.stringify(formal.states));
  });
});
