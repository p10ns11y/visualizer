import { z } from "zod";
import { decisionIds, type Design, type DesignPage, type Place } from "../ask/gaps.js";
import { defaultTemplate, TemplateChoiceSchema, type TemplateChoice } from "../ask/templates.js";
import { ownChoice, questionIds, type Answers, type Choices, type QuestionId } from "../ask/questions.js";
import { hasChoice } from "../decide/cards.js";
import { openDecisionList } from "../decide/open.js";
import { type Decisions } from "../decide/records.js";
import { boilerplate, BoilerplateSchema } from "../edit/boilerplate.js";
import { designForTemplate } from "../edit/design.js";
import { choicesFrom, toolPresets, type ToolChoices, type ToolId } from "../tools/presets.js";

import { skeletonHtml } from "./skeleton.js";

export const unsetModelTag = "unset";

/** The one cleanup instruction. The app makes no model call; the receiving model follows this. */
export const trimInstruction =
  "Keep only the parts that the answers and the settled decisions need. Before you add a dependency, check its current version.";

const ZERO_WIDTH = /[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g;

export function normalizeText(value: string): string {
  return value
    .replace(ZERO_WIDTH, "")
    .normalize("NFC")
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n")
    .trim();
}

const toolIds = toolPresets.map((tool) => tool.id) as [ToolId, ...ToolId[]];

export const HandoffDecisionSchema = z
  .object({
    card: z.string().min(1),
    choice: z.string().min(1),
    note: z.string().min(1).optional(),
  })
  .strict()
  .refine((item) => hasChoice(item.card, item.choice), { message: "unknown decision card or choice" });

export type HandoffDecision = z.infer<typeof HandoffDecisionSchema>;

const HandoffAnswersSchema = z
  .object({
    what: z.string().min(1).optional(),
    who: z.string().min(1).optional(),
    hold: z.string().min(1).optional(),
    reach: z.string().min(1).optional(),
  })
  .strict();

const HandoffWordsSchema = HandoffAnswersSchema;

const HandoffPlaceSchema = z
  .object({
    x: z.number().finite(),
    y: z.number().finite(),
  })
  .strict();

const HandoffPageSchema = z
  .object({
    id: z.string().min(1),
    title: z.string(),
  })
  .strict();

const HandoffDesignSchema = z
  .object({
    settled: z.array(z.enum(decisionIds)),
    selected: z.string(),
    places: z.record(z.string(), HandoffPlaceSchema),
    pages: z.array(HandoffPageSchema),
    reading: z.string(),
  })
  .strict();

const HandoffTemplateSchema = TemplateChoiceSchema.extend({
  instruction: z.string().min(1).optional(),
  boilerplate: BoilerplateSchema,
}).strict();

export const HandoffSchema = z
  .object({
    model: z.string().min(1),
    answers: HandoffAnswersSchema,
    words: HandoffWordsSchema.optional(),
    decisions: z.array(HandoffDecisionSchema).optional(),
    open: z.array(
      z
        .object({
          id: z.string().min(1),
          label: z.string().min(1),
        })
        .strict(),
    ),
    design: HandoffDesignSchema,
    template: HandoffTemplateSchema,
    tools: z.array(z.enum(toolIds)),
  })
  .strict();

export type Handoff = z.infer<typeof HandoffSchema>;

export type HandoffEnvelope = {
  handoff: Handoff;
  exportedAt?: string;
};

export type DecisionInput = {
  readonly card: string;
  readonly choice: string;
  readonly note?: string;
  readonly by?: string;
  readonly seq?: number;
};

export type HandoffInput = {
  answers: Answers;
  decisions?: readonly DecisionInput[];
  design: Design;
  tools: ToolChoices;
  modelId?: string;
  template?: TemplateChoice;
};

function modelTag(modelId: string | undefined): string {
  const id = modelId?.trim() ?? "";
  if (id === "") return unsetModelTag;
  return id;
}

export function exportWords(answers: Answers): { [Id in QuestionId]?: string } {
  const out: { [Id in QuestionId]?: string } = {};
  for (const id of questionIds) {
    const held = answers[id];
    if (held?.choice !== ownChoice) continue;
    const text = normalizeText(held.note ?? "");
    if (text !== "") out[id] = text;
  }
  return out;
}

function answersFor(answers: Answers, words: { [Id in QuestionId]?: string }): Choices {
  const next: { -readonly [Key in QuestionId]?: string } = {};
  for (const id of questionIds) {
    const value = answers[id]?.choice;
    if (value === undefined || value === "") continue;
    if (value === ownChoice && words[id] === undefined) continue;
    next[id] = value;
  }
  return next;
}

function decisionsFor(
  decisions: readonly DecisionInput[] | undefined,
): Array<{ card: string; choice: string; note?: string }> {
  const items = [...(decisions ?? [])];
  if (items.length > 0 && items.every((item) => item.seq !== undefined)) {
    items.sort((left, right) => (left.seq ?? 0) - (right.seq ?? 0));
  }
  const latest = new Map<string, { card: string; choice: string; note?: string }>();
  for (const item of items) {
    const card = item.card.trim();
    const choice = item.choice.trim();
    if (card === "" || choice === "") continue;
    const note = normalizeText(item.note ?? "");
    latest.set(card, note === "" ? { card, choice } : { card, choice, note });
  }
  return [...latest.values()].sort((left, right) => (left.card < right.card ? -1 : left.card > right.card ? 1 : 0));
}

function placesFor(places: Readonly<Record<string, Place>> | undefined): Record<string, Place> {
  const next: Record<string, Place> = {};
  for (const id of Object.keys(places ?? {}).sort()) {
    const place = places?.[id];
    if (place) next[id] = { x: place.x, y: place.y };
  }
  return next;
}

function byId<T extends { id: string }>(left: T, right: T): number {
  if (left.id < right.id) return -1;
  if (left.id > right.id) return 1;
  return 0;
}

function pagesFor(pages: readonly DesignPage[] | undefined): DesignPage[] {
  return [...(pages ?? [])]
    .map((page) => ({ id: page.id, title: page.title }))
    .sort(byId);
}

function settledFor(settled: Design["settled"]): Array<(typeof decisionIds)[number]> {
  return [...settled].sort();
}


function recordsForOpen(decisions: readonly DecisionInput[] | undefined): Decisions {
  const out: { [card: string]: Decisions[string] } = {};
  let seq = 0;
  for (const item of decisions ?? []) {
    seq += 1;
    const by = item.by === "agent" ? "agent" : "human";
    const note = normalizeText(item.note ?? "");
    out[item.card] =
      note === ""
        ? { card: item.card, choice: item.choice, by, seq: item.seq ?? seq }
        : { card: item.card, choice: item.choice, note, by, seq: item.seq ?? seq };
  }
  return out;
}

function templateEntry(choice: TemplateChoice) {
  return {
    id: choice.id,
    use: choice.use,
    ...(choice.use === "trim" ? { instruction: trimInstruction } : {}),
    boilerplate,
  };
}

export function buildHandoff(input: HandoffInput): Handoff {
  const current = designForTemplate(input.design, input.answers.what?.choice);
  const words = exportWords(input.answers);
  const decisions = decisionsFor(input.decisions);
  const open = openDecisionList({
    answers: input.answers,
    decisions: recordsForOpen(input.decisions),
    design: current,
  });
  const body = {
    model: modelTag(input.modelId),
    answers: answersFor(input.answers, words),
    ...(Object.keys(words).length > 0 ? { words } : {}),
    ...(decisions.length > 0 ? { decisions } : {}),
    open,
    design: {
      settled: settledFor(current.settled),
      selected: current.selected ?? "",
      places: placesFor(current.places),
      pages: pagesFor(current.pages),
      reading: current.reading ?? "",
    },
    template: templateEntry(input.template ?? defaultTemplate),
    tools: [...choicesFrom(input.tools.picked).picked],
  };
  return HandoffSchema.parse(body);
}

export function handoffJson(input: HandoffInput): string {
  return JSON.stringify(buildHandoff(input), null, 2);
}

/** The handoff JSON and its one extra file, both built from the same boilerplate data. */
export function handoffFiles(input: HandoffInput): { json: string; skeleton: string } {
  const handoff = buildHandoff(input);
  return { json: JSON.stringify(handoff, null, 2), skeleton: skeletonHtml(handoff.template.boilerplate) };
}

export function wrapEnvelope(handoff: Handoff, envelope?: { exportedAt?: string }): HandoffEnvelope {
  if (envelope?.exportedAt === undefined) return { handoff };
  return { handoff, exportedAt: envelope.exportedAt };
}

export function hashedBodyFrom(value: unknown): string {
  if (typeof value === "string") {
    const parsed: unknown = JSON.parse(value);
    return hashedBodyFrom(parsed);
  }
  if (value !== null && typeof value === "object" && "handoff" in value) {
    const envelope = value as { handoff: unknown };
    return JSON.stringify(HandoffSchema.parse(envelope.handoff), null, 2);
  }
  return JSON.stringify(HandoffSchema.parse(value), null, 2);
}
