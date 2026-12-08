import { emptyDesign, type Design } from "../ask/gaps.js";
import { defaultTemplate, type TemplateChoice } from "../ask/templates.js";
import { questionIds, type Answers } from "../ask/questions.js";
import { hasAnswers } from "../ask/words.js";
import { gapCards, routingCards } from "../decide/cards.js";
import { routingCardsVisible } from "../decide/visible.js";
import { confirmedDecisions, emptyDecisions, hasDecisions, type Decisions } from "../decide/records.js";
import type { HandoffInput } from "../handoff/export.js";
import type { ToolChoices } from "../tools/presets.js";
import { emptyTools } from "../tools/presets.js";

/**
 * @internal Context preservation: the settled inputs that Back, Undo, Clear
 * and a reload must keep or restore together. One definition shared by the
 * edit stack, the stored session and the handoff. Workspace-private, not
 * published.
 */
export type Context = {
  readonly answers: Answers;
  readonly decisions: Decisions;
  readonly design: Design;
  readonly tools: ToolChoices;
  readonly modelId: string;
  readonly template: TemplateChoice;
};

export const emptyContext: Context = {
  answers: {},
  decisions: emptyDecisions,
  design: emptyDesign,
  tools: emptyTools,
  modelId: "",
  template: defaultTemplate,
};

function isBlank(value: string | undefined): boolean {
  return value === undefined || value === "";
}

export function isEmptyContext(context: Context): boolean {
  const { answers, decisions, design, tools, modelId, template } = context;
  if (hasAnswers(answers) || hasDecisions(decisions)) return false;
  if (design.settled.length > 0) return false;
  if (!isBlank(design.selected) || !isBlank(design.reading)) return false;
  if (Object.keys(design.places ?? {}).length > 0) return false;
  if ((design.pages ?? []).length > 0) return false;
  if (tools.picked.length > 0) return false;
  if (modelId !== "") return false;
  return template.id === defaultTemplate.id && template.use === defaultTemplate.use;
}

/** True when `next` changes something `prior` already held, so Undo has a value to bring back. */
export function changedContext(prior: Context, next: Context): boolean {
  for (const id of questionIds) {
    const held = prior.answers[id];
    if (held !== undefined && (held.choice !== next.answers[id]?.choice || held.note !== next.answers[id]?.note)) return true;
  }
  for (const [card, held] of Object.entries(prior.decisions)) {
    const after = next.decisions[card];
    if (held.choice !== after?.choice || held.note !== after?.note) return true;
  }
  if (prior.design.settled.length > 0 && JSON.stringify(prior.design) !== JSON.stringify(next.design)) return true;
  if (prior.tools.picked.length > 0 && JSON.stringify(prior.tools) !== JSON.stringify(next.tools)) return true;
  if (prior.modelId !== "" && prior.modelId !== next.modelId) return true;
  return false;
}

const gapCardIds: ReadonlySet<string> = new Set(Object.keys(gapCards));
const routingCardIds: ReadonlySet<string> = new Set(routingCards.map((card) => card.id));

/** Open spec question (a): when the 7 routing cards show. Defined in `decide/visible`. */
export { routingCardsVisible };

/**
 * Open spec question (b): which records count in the hashed handoff. The
 * session keeps every record, so a card that returns, or an Undo, restores its
 * choice. Only the handoff filter below drops a record whose card is off
 * screen (a gap card that is not settled, routing cards while What is not
 * "In my words"). This is the single pruning point.
 */
export function liveDecisions(context: Pick<Context, "answers" | "decisions" | "design">): Decisions {
  const { answers, decisions, design } = context;
  const live: { [card: string]: Decisions[string] } = {};
  for (const [card, record] of Object.entries(decisions)) {
    const onScreen =
      (gapCardIds.has(card) && design.settled.some((id) => id === card)) ||
      (routingCardIds.has(card) && routingCardsVisible(answers));
    if (onScreen) live[card] = record;
  }
  return Object.keys(live).length === Object.keys(decisions).length ? decisions : live;
}

/** The handoff input for a context: only live, human-confirmed decisions are exported. */
export function handoffInputOf(context: Context): HandoffInput {
  return {
    answers: context.answers,
    decisions: confirmedDecisions(liveDecisions(context)),
    design: context.design,
    tools: context.tools,
    modelId: context.modelId,
    template: context.template,
  };
}

/**
 * The `data-choice` token of the control to focus after Undo brings an earlier
 * value back, or null when no answered control changed. Questions use the
 * choice value; a decision card uses `card:choice`.
 */
export function restoredFocus(current: Context, before: Context): string | null {
  const question = questionIds.find(
    (id) => current.answers[id]?.choice !== before.answers[id]?.choice && before.answers[id] !== undefined,
  );
  if (question !== undefined) return before.answers[question]?.choice ?? null;
  for (const [card, held] of Object.entries(before.decisions)) {
    if (current.decisions[card]?.choice !== held.choice) return `${card}:${held.choice}`;
  }
  return null;
}
