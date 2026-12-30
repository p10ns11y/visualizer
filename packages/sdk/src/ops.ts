import { parse } from "@adaptate/core/result";
import { z } from "zod";
import {
  applyAddItem,
  applyAnswer,
  applyConfirm,
  applyDecide,
  applyFlow,
  applyPick,
  applyPrompt,
  type ApplyResult,
} from "./apply";
import { commitBoard } from "./machine";
import { APP_TYPES, QUESTION_IDS, TYPE_LABEL, QUESTIONS, gapById } from "./catalog";
import type { Actor, Snapshot } from "./types";

export const FIXED_SHEETS = ["app", "system", "connections"] as const;

export function sheetIds(state: Pick<Snapshot, "freehand">): string[] {
  return [...FIXED_SHEETS, ...state.freehand.map((sheet) => sheet.id)];
}

type OpSpec<S extends z.ZodType> = {
  summary: string;
  input: S;
  needsConfirm: boolean;
  apply: (state: Snapshot, input: z.infer<S>, by: Actor) => ApplyResult;
  said: (input: z.infer<S>, by: Actor) => string;
};

function op<S extends z.ZodType>(spec: OpSpec<S>): OpSpec<S> {
  return spec;
}

function flow(state: Snapshot, event: "REVIEW" | "EDIT" | "HANDOFF" | "RESET", refusal: string): ApplyResult {
  const next = applyFlow(state, event);
  return next.state === state ? { state, error: refusal } : next;
}

export const OPS = {
  prompt: op({
    summary: "Set the idea in the person's words.",
    input: z.object({ text: z.string().min(1).max(4000) }),
    needsConfirm: false,
    apply: (state, { text }) => applyPrompt(state, text),
    said: () => "Idea noted.",
  }),
  pick: op({
    summary: "Pick what kind of thing is being made.",
    input: z.object({ appType: z.enum(APP_TYPES) }),
    needsConfirm: false,
    apply: (state, { appType }, by) => applyPick(state, appType, by),
    said: ({ appType }, by) =>
      by === "agent" ? `Suggested ${TYPE_LABEL[appType]}.` : `${TYPE_LABEL[appType]} picked.`,
  }),
  answer: op({
    summary: "Answer one of the questions: who, hold, or reach.",
    input: z.object({ id: z.enum(QUESTION_IDS), choice: z.string().min(1) }),
    needsConfirm: false,
    apply: (state, { id, choice }, by) => applyAnswer(state, id, choice, by),
    said: ({ id, choice }, by) => {
      const label = QUESTIONS[id].options.find((option) => option.value === choice)?.label ?? choice;
      return by === "agent" ? `Suggested ${QUESTIONS[id].prompt} ${label}.` : `${QUESTIONS[id].prompt} ${label}.`;
    },
  }),
  decide: op({
    summary: "Settle an open gap card, such as auth.",
    input: z.object({ card: z.string().min(1), choice: z.string().min(1) }),
    needsConfirm: false,
    apply: (state, { card, choice }, by) => applyDecide(state, card, choice, by),
    said: ({ card, choice }, by) => {
      const gap = gapById(card);
      const label = gap?.options.find((option) => option.value === choice)?.label ?? choice;
      return by === "agent" ? `Suggested ${gap?.prompt ?? card} ${label}.` : `${gap?.prompt ?? card} ${label}.`;
    },
  }),
  confirm: op({
    summary: "Confirm a pending agent suggestion.",
    input: z.object({ card: z.string().min(1) }),
    needsConfirm: true,
    apply: (state, { card }) => applyConfirm(state, card),
    said: ({ card }) => `Confirmed ${card}.`,
  }),
  sheet_add: op({
    summary: "Add a note to an existing sheet.",
    input: z.object({
      sheet: z.string().min(1).default("app"),
      text: z.string().min(1).max(500),
      x: z.number().finite().default(0),
      y: z.number().finite().default(0),
    }),
    needsConfirm: false,
    apply: (state, { sheet, text, x, y }) =>
      sheetIds(state).includes(sheet)
        ? applyAddItem(state, sheet, { kind: "note", text, at: { x, y } })
        : { state, error: `Unknown sheet: ${sheet}` },
    said: ({ sheet, text }) => `Note added to ${SHEET_NAME[sheet] ?? "this sheet"}: ${text}.`,
  }),
  items_label: op({
    summary: "Relabel canvas items, such as the ones selected with a pen.",
    input: z.object({ ids: z.array(z.string().min(1)).min(1), text: z.string().min(1).max(200) }),
    needsConfirm: false,
    apply: (state, { ids, text }) => {
      const wanted = new Set(ids);
      if (!state.items.some((item) => wanted.has(item.id))) return { state, error: "Nothing selected." };
      return {
        state: commitBoard(state, {
          ...state,
          items: state.items.map((item) => (wanted.has(item.id) ? { ...item, text } : item)),
        }),
      };
    },
    said: ({ text }) => `Labelled ${text}.`,
  }),
  items_delete: op({
    summary: "Delete canvas items.",
    input: z.object({ ids: z.array(z.string().min(1)).min(1) }),
    needsConfirm: true,
    apply: (state, { ids }) => {
      const wanted = new Set(ids);
      const items = state.items.filter((item) => !wanted.has(item.id));
      return items.length === state.items.length
        ? { state, error: "Nothing selected." }
        : { state: commitBoard(state, { ...state, items }) };
    },
    said: ({ ids }) => (ids.length === 1 ? "Deleted one item." : `Deleted ${ids.length} items.`),
  }),
  review: op({
    summary: "Move to review.",
    input: z.object({}),
    needsConfirm: false,
    apply: (state) => flow(state, "REVIEW", "Pick a type before review."),
    said: () => "Reviewing.",
  }),
  edit: op({
    summary: "Go back to editing.",
    input: z.object({}),
    needsConfirm: false,
    apply: (state) => flow(state, "EDIT", "Already editing."),
    said: () => "Back to editing.",
  }),
  hand_off: op({
    summary: "Hand off the reviewed spec.",
    input: z.object({}),
    needsConfirm: true,
    apply: (state) => flow(state, "HANDOFF", "Review first, then hand off."),
    said: () => "Handed off.",
  }),
  reset: op({
    summary: "Start a handed-off board over.",
    input: z.object({}),
    needsConfirm: true,
    apply: (state) => flow(state, "RESET", "Only a handed-off board can start over."),
    said: () => "Started over.",
  }),
} as const;

export type OpName = keyof typeof OPS;
export type OpInput<N extends OpName> = z.infer<(typeof OPS)[N]["input"]>;
export type OpCall = { [N in OpName]: { name: N; input: OpInput<N> } }[OpName];

export const OP_NAMES = Object.keys(OPS) as OpName[];

export function isOpName(name: string): name is OpName {
  return Object.hasOwn(OPS, name);
}

export type ParsedOp = { ok: true; call: OpCall } | { ok: false; error: string };

export function parseOp(name: string, raw: unknown): ParsedOp {
  if (!isOpName(name)) return { ok: false, error: `Unknown op: ${name}` };
  const parsed = parse(OPS[name].input as never, raw ?? {});
  if (!parsed.ok) return { ok: false, error: `Invalid input for ${name}` };
  return { ok: true, call: { name, input: parsed.value } as OpCall };
}

export function applyOp(state: Snapshot, call: OpCall, by: Actor = "human"): ApplyResult {
  const spec = OPS[call.name] as OpSpec<z.ZodType>;
  return spec.apply(state, call.input, by);
}

export function needsConfirm(call: OpCall): boolean {
  return OPS[call.name].needsConfirm;
}

const SHEET_NAME: Record<string, string> = { app: "App", system: "System", connections: "Connections" };

export function saidOf(call: OpCall, by: Actor = "human"): string {
  return (OPS[call.name] as OpSpec<z.ZodType>).said(call.input, by);
}

export function opSchemas(): { name: OpName; description: string; inputSchema: unknown }[] {
  return OP_NAMES.map((name) => ({
    name,
    description: OPS[name].summary,
    inputSchema: z.toJSONSchema(OPS[name].input, { io: "input" }),
  }));
}
