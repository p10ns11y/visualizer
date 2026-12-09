import { setup, transition } from "xstate";
import { z } from "zod";
import { emptyDesign, type Design } from "../ask/gaps.js";
import { answerQuestion, ownChoice, questionIds } from "../ask/questions.js";
import { setWords } from "../ask/words.js";
import { confirmDecision, decide, noteDecision } from "../decide/records.js";
import { defaultTemplate, TemplateChoiceSchema } from "../ask/templates.js";
import { designAfterWhat } from "../edit/design.js";
import { attach, detach, typeText, type Start } from "../start/schema.js";
import { emptyTools, type ToolChoices } from "../tools/presets.js";
import { applyFlowEvent, createFlow, flowAtStage, storedValue } from "./apply.js";
import { emptyContext, type Context } from "./context.js";
import { flowEventSchemas, modeStates, stageStates } from "./machine.js";
import { FlowActorSchema, FlowStageSchema, type FlowActor, type FlowEvent, type FlowStage, type FlowState } from "./schema.js";

const hand = FlowActorSchema;

/** Context events: typed in the session machine's event union, never written to `flow.eventLog`. */
export const contextEventSchemas = {
  ANSWER: z.object({ id: z.enum(questionIds), value: z.string(), by: hand }),
  WORDS: z.object({ id: z.enum(questionIds), text: z.string(), by: hand }),
  DECIDE: z.object({ card: z.string(), choice: z.string(), by: hand }),
  NOTE: z.object({ card: z.string(), text: z.string(), by: hand }),
  CONFIRM: z.object({ card: z.string() }),
  DESIGN: z.object({ design: z.custom<Design>() }),
  TOOLS: z.object({ tools: z.custom<ToolChoices>() }),
  MODEL: z.object({ modelId: z.string() }),
  TEMPLATE: TemplateChoiceSchema,
  TEXT_CHANGED: z.object({ text: z.string(), by: hand }),
  ATTACH: z.object({ name: z.string(), mime: z.string(), size: z.number(), by: hand }),
  DETACH: z.object({ name: z.string(), by: hand }),
  CLEAR: z.object({}),
  RESTORE: z.object({ context: z.custom<Context>() }),
};

export const contextEventTypes = Object.keys(contextEventSchemas) as (keyof typeof contextEventSchemas)[];

type Payload<T> = {} extends T ? unknown : T;

export type ContextEvent = {
  [K in keyof typeof contextEventSchemas]: { type: K } & Payload<z.infer<(typeof contextEventSchemas)[K]>>;
}[keyof typeof contextEventSchemas];

/** A jump to a reached step: changes the stage, not the context, and is not logged. */
export type StepEvent = { type: "STEP"; stage: FlowStage };
/** Put a whole saved session back (Undo of Clear). */
export type ReturnEvent = { type: "RETURN"; flow: FlowState; context: Context };

export type SessionEvent = FlowEvent | ContextEvent | StepEvent | ReturnEvent;

export type SessionState = {
  readonly flow: FlowState;
  readonly context: Context;
};

type AnswerEvent = z.infer<typeof contextEventSchemas.ANSWER>;

/** The context patch for an answer. A new What starts a new design. */
export function answerPatch(context: Pick<Context, "answers" | "design" | "start">, event: AnswerEvent): Partial<Context> {
  const answers = carryStartText(answerQuestion(context.answers, event.id, event.value, event.by), context.start, event);
  if (answers === context.answers) return {};
  const what = answers.what?.choice;
  if (event.id !== "what" || what === context.answers.what?.choice || answers.what === undefined) return { answers };
  return { answers, design: designAfterWhat(context.design, what) };
}

type WordsEvent = z.infer<typeof contextEventSchemas.WORDS>;

export function wordsPatch(context: Pick<Context, "answers" | "start">, event: WordsEvent): Partial<Context> {
  if (event.id === "what" && context.answers.what === undefined) return { start: typeText(context.start, event.text) };
  return { answers: setWords(context.answers, event.id, event.text, event.by) };
}

function carryStartText(answers: Context["answers"], start: Start, event: AnswerEvent) {
  if (event.id !== "what" || event.value !== ownChoice || answers.what?.note || start.draft === "") return answers;
  return setWords(answers, "what", start.draft, event.by);
}

export const sessionMachine = setup({
  schemas: {
    context: z.custom<Context>(),
    events: { ...flowEventSchemas, ...contextEventSchemas },
  },
}).createMachine({
  id: "flow",
  type: "parallel",
  context: emptyContext,
  on: {
    ANSWER: ({ context, event }) => ({ context: answerPatch(context, event) }),
    TEXT_CHANGED: ({ context, event }) => ({ context: { start: typeText(context.start, event.text) } }),
    ATTACH: ({ context, event }) => ({ context: { start: attach(context.start, event) } }),
    DETACH: ({ context, event }) => ({ context: { start: detach(context.start, event.name) } }),
    WORDS: ({ context, event }) => ({ context: wordsPatch(context, event) }),
    DECIDE: ({ context, event }) => ({ context: { decisions: decide(context.decisions, event.card, event.choice, event.by) } }),
    NOTE: ({ context, event }) => ({ context: { decisions: noteDecision(context.decisions, event.card, event.text, event.by) } }),
    CONFIRM: ({ context, event }) => ({ context: { decisions: confirmDecision(context.decisions, event.card) } }),
    DESIGN: ({ event }) => ({ context: { design: event.design } }),
    TOOLS: ({ event }) => ({ context: { tools: event.tools } }),
    MODEL: ({ event }) => ({ context: { modelId: event.modelId } }),
    TEMPLATE: ({ context, event }) => ({
      context: context.template.id === event.id && context.template.use === event.use ? {} : { template: { id: event.id, use: event.use } },
    }),
    CLEAR: () => ({ context: emptyContext }),
    RESTORE: ({ event }) => ({ context: event.context }),
  },
  states: {
    stage: stageStates(() => ({
      target: "#flow.stage.asking",
      context: { design: emptyDesign, tools: emptyTools, modelId: "", template: defaultTemplate },
    })),
    mode: modeStates,
  },
});

const flowTypes: ReadonlySet<string> = new Set(Object.keys(flowEventSchemas));

function isFlowEvent(event: SessionEvent): event is FlowEvent {
  return flowTypes.has(event.type);
}

function sameContext(a: Context, b: Context): boolean {
  return (
    a.answers === b.answers &&
    a.decisions === b.decisions &&
    a.design === b.design &&
    a.tools === b.tools &&
    a.modelId === b.modelId &&
    a.template === b.template &&
    a.start === b.start
  );
}

function machineContext(state: SessionState, event: FlowEvent | ContextEvent): Context {
  const snapshot = sessionMachine.resolveState({ value: storedValue(state.flow), context: state.context });
  const [next] = transition(sessionMachine, snapshot, event);
  const context = next.context;
  return sameContext(context, state.context) ? state.context : context;
}

export function createSession(stored?: Partial<SessionState> & Partial<Context>): SessionState {
  return {
    flow: stored?.flow ?? createFlow(),
    context: {
      answers: stored?.answers ?? emptyContext.answers,
      decisions: stored?.decisions ?? emptyContext.decisions,
      design: stored?.design ?? emptyContext.design,
      tools: stored?.tools ?? emptyContext.tools,
      modelId: stored?.modelId ?? emptyContext.modelId,
      template: stored?.template ?? emptyContext.template,
      start: stored?.start ?? emptyContext.start,
    },
  };
}

/**
 * The one way to change the session. A logged flow event goes through
 * `applyFlowEvent` (version check and log line) and the session machine
 * (Reset clears the design, the tool picks and the model id). A context event
 * only patches context. Returns the same object when nothing changed.
 */
export function applySession(state: SessionState, event: SessionEvent, actor: FlowActor = "human"): SessionState {
  switch (event.type) {
    case "STEP": {
      const flow = flowAtStage(state.flow, FlowStageSchema.parse(event.stage));
      return flow === state.flow ? state : { flow, context: state.context };
    }
    case "RETURN":
      return { flow: event.flow, context: event.context };
    case "CLEAR":
      return { flow: createFlow(), context: emptyContext };
    default:
      break;
  }
  if (isFlowEvent(event)) {
    const result = applyFlowEvent(state.flow, state.flow.stateVersion, event, actor);
    if (!result.ok || result.state === state.flow) return state;
    return { flow: result.state, context: machineContext(state, event) };
  }
  const context = machineContext(state, event);
  return context === state.context ? state : { flow: state.flow, context };
}
