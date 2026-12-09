import { setup } from "xstate";
import { z } from "zod";
import { emptyContext, type Context } from "../flow/context.js";
import { answerPatch, contextEventSchemas, wordsPatch } from "../flow/session.js";
import { startPhase, startPhases, type StartPhase } from "./phase.js";
import { typeText } from "./schema.js";

const { ANSWER, WORDS, DESIGN, TEXT_CHANGED, CLEAR, RESTORE } = contextEventSchemas;

/** The model of the start screen. It lives beside `flowMachine`, never inside it, and Liturgy does not read it. */
export const startMachine = setup({
  schemas: {
    context: z.custom<Context>(),
    events: { ANSWER, WORDS, DESIGN, TEXT_CHANGED, CLEAR, RESTORE },
  },
}).createMachine({
  id: "start",
  context: emptyContext,
  initial: "empty",
  on: {
    ANSWER: ({ context, event }) => into(context, answerPatch(context, event)),
    WORDS: ({ context, event }) => into(context, wordsPatch(context, event)),
    DESIGN: ({ context, event }) => into(context, { design: event.design }),
    TEXT_CHANGED: ({ context, event }) => into(context, { start: typeText(context.start, event.text) }),
    CLEAR: () => into(emptyContext, emptyContext),
    RESTORE: ({ event }) => into(event.context, event.context),
  },
  states: Object.fromEntries(startPhases.map((phase) => [phase, {}])) as Record<StartPhase, object>,
});

function into(from: Context, patch: Partial<Context>) {
  const next = { ...from, ...patch };
  return { target: `#start.${startPhase(next)}`, context: patch };
}
