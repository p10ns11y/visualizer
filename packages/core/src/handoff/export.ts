import { z } from "zod";
import { decisionIds, type Design, type DesignPage, type Place } from "../ask/gaps.js";
import { questionIds, type Answers, type QuestionId } from "../ask/questions.js";
import { designForTemplate } from "../edit/design.js";
import { choicesFrom, toolPresets, type ToolChoices, type ToolId } from "../tools/presets.js";

export const unsetModelTag = "unset";

const ZERO_WIDTH = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

export function normalizeText(value: string): string {
  return value
    .normalize("NFC")
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n")
    .replace(ZERO_WIDTH, "")
    .trim();
}

const toolIds = toolPresets.map((tool) => tool.id) as [ToolId, ...ToolId[]];

export const HandoffDecisionSchema = z
  .object({
    card: z.string().min(1),
    choice: z.string().min(1),
    note: z.string().min(1).optional(),
  })
  .strict();

export type HandoffDecision = z.infer<typeof HandoffDecisionSchema>;

const HandoffAnswersSchema = z
  .object({
    what: z.string().min(1).optional(),
    who: z.string().min(1).optional(),
    hold: z.string().min(1).optional(),
    reach: z.string().min(1).optional(),
  })
  .strict();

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

export const HandoffSchema = z
  .object({
    model: z.string().min(1),
    answers: HandoffAnswersSchema,
    design: HandoffDesignSchema,
    tools: z.array(z.enum(toolIds)),
  })
  .strict();

export type Handoff = z.infer<typeof HandoffSchema>;

export const handoffExtensions = {
  decisions: "decisions" in HandoffSchema.shape,
  words: "words" in HandoffAnswersSchema.shape || "text" in HandoffAnswersSchema.shape,
} as const;

export type HandoffEnvelope = {
  handoff: Handoff;
  exportedAt?: string;
};

export type HandoffInput = {
  answers: Answers;
  design: Design;
  tools: ToolChoices;
  modelId?: string;
};

function modelTag(modelId: string | undefined): string {
  const id = modelId?.trim() ?? "";
  if (id === "") return unsetModelTag;
  return id;
}

function answersFor(answers: Answers): Answers {
  const next: { -readonly [Key in keyof Answers]?: Answers[Key] } = {};
  const ids: readonly QuestionId[] = questionIds;
  for (const id of ids) {
    const value = answers[id];
    if (value !== undefined && value !== "") next[id] = value;
  }
  return next;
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

export function buildHandoff(input: HandoffInput): Handoff {
  const current = designForTemplate(input.design, input.answers.what);
  const body = {
    model: modelTag(input.modelId),
    answers: answersFor(input.answers),
    design: {
      settled: settledFor(current.settled),
      selected: current.selected ?? "",
      places: placesFor(current.places),
      pages: pagesFor(current.pages),
      reading: current.reading ?? "",
    },
    tools: [...choicesFrom(input.tools.picked).picked],
  };
  return HandoffSchema.parse(body);
}

export function handoffJson(input: HandoffInput): string {
  return JSON.stringify(buildHandoff(input), null, 2);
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
