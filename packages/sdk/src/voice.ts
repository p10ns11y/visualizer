import { APP_TYPES, GAP_RULES, QUESTION_IDS, QUESTIONS, TYPE_LABEL, matchedType, type AppType } from "./catalog";
import { applyOp, needsConfirm, parseOp, saidOf, type OpCall } from "./ops";
import type { Snapshot } from "./types";

export type Heard =
  | { kind: "op"; call: OpCall }
  | { kind: "undo" }
  | { kind: "yes" }
  | { kind: "no" }
  | { kind: "unknown"; text: string };

export type VoiceState = { pending?: OpCall; targetIds?: string[] };

export function targetIdsOf(call: OpCall | undefined): string[] {
  if (!call) return [];
  if (call.name !== "items_delete" && call.name !== "items_label") return [];
  const ids = (call.input as { ids?: unknown }).ids;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
}

export function pendingTargetsPresent(voice: VoiceState, state: Snapshot): boolean {
  const ids = voice.targetIds ?? targetIdsOf(voice.pending);
  if (!ids.length) return true;
  return ids.every((id) => state.items.some((item) => item.id === id));
}

export type VoiceTurn = { voice: VoiceState; state: Snapshot; say: string; undo: boolean; changed: boolean };

function normal(text: string): string {
  return text
    .replace(/[.!?,]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function typeFrom(said: string): AppType | undefined {
  const words = said.toLowerCase();
  const exact = APP_TYPES.find((type) => TYPE_LABEL[type].toLowerCase() === words);
  return exact ?? matchedType(words);
}

const ANSWER_LABELS = QUESTION_IDS.flatMap((id) =>
  QUESTIONS[id].options.map((option) => ({ id, value: option.value, label: option.label.toLowerCase() })),
);

const GAP_LABELS = GAP_RULES.flatMap((gap) =>
  gap.options.map((option) => ({ card: gap.id, value: option.value, label: option.label.toLowerCase() })),
);

function call(name: string, input: unknown): Heard {
  const parsed = parseOp(name, input);
  return parsed.ok ? { kind: "op", call: parsed.call } : { kind: "unknown", text: name };
}

type Rule = { pattern: RegExp; read: (match: RegExpMatchArray, ctx: Context) => Heard | undefined };

type Context = { state: Snapshot; selection: string[] };

const RULES: Rule[] = [
  { pattern: /^(?:yes|yes please|confirm|do it)$/i, read: () => ({ kind: "yes" }) },
  { pattern: /^(?:no|cancel|stop|never mind)$/i, read: () => ({ kind: "no" }) },
  { pattern: /^undo(?: that)?$/i, read: () => ({ kind: "undo" }) },
  { pattern: /^(?:review|let's review|review it)$/i, read: () => call("review", {}) },
  { pattern: /^(?:edit|keep editing|back to editing)$/i, read: () => call("edit", {}) },
  { pattern: /^(?:hand ?off|hand it off|send it)$/i, read: () => call("hand_off", {}) },
  { pattern: /^(?:start over|reset)$/i, read: () => call("reset", {}) },
  {
    pattern: /^(?:the idea is|idea|describe|i want|i'm making|make me) (.+)$/i,
    read: ([, text]) => call("prompt", { text }),
  },
  {
    pattern: /^(?:pick|choose|make it|it's|it is)(?: an?)? (.+)$/i,
    read: ([, words = ""]) => {
      const appType = typeFrom(words);
      return appType ? call("pick", { appType }) : undefined;
    },
  },
  {
    pattern: /^(?:add (?:a )?note|note)(?: to (app|system|connections))? (.+)$/i,
    read: ([, sheet, text], { state }) => call("sheet_add", { sheet: sheet ?? state.activeSheet, text }),
  },
  {
    pattern: /^(?:label|call|name) (?:this|these|it) (.+)$/i,
    read: ([, text], { selection }) => (selection.length ? call("items_label", { ids: selection, text }) : undefined),
  },
  {
    pattern: /^make (?:this|these|it) (?:an? )?(.+)$/i,
    read: ([, words = ""], { selection }) =>
      selection.length
        ? call("items_label", { ids: selection, text: words.replace(/^./, (c) => c.toUpperCase()) })
        : undefined,
  },
  {
    pattern: /^(?:delete|remove) (?:this|these|it)$/i,
    read: (_, { selection }) => (selection.length ? call("items_delete", { ids: selection }) : undefined),
  },
  {
    pattern: /^(?:answer |for |it's for )?(.+)$/i,
    read: ([, said = ""]) => {
      const words = said.toLowerCase();
      const answer = ANSWER_LABELS.find((row) => row.label === words || row.value === words);
      if (answer) return call("answer", { id: answer.id, choice: answer.value });
      const gap = GAP_LABELS.find((row) => row.label === words);
      return gap ? call("decide", { card: gap.card, choice: gap.value }) : undefined;
    },
  },
];

export function hearCommand(text: string, ctx: Context): Heard {
  const said = normal(text);
  for (const rule of RULES) {
    const match = said.match(rule.pattern);
    if (!match) continue;
    const heard = rule.read(match, ctx);
    if (heard) return heard;
  }
  return { kind: "unknown", text: said };
}

const ASK: Partial<Record<OpCall["name"], string>> = {
  hand_off: "Hand off now? Say yes to confirm.",
  reset: "Start over? Say yes to confirm.",
  items_delete: "Delete the selection? Say yes to confirm.",
  confirm: "Confirm this suggestion? Say yes to confirm.",
};

export function confirmLine(call: OpCall): string {
  return ASK[call.name] ?? "Say yes to confirm.";
}

function run(state: Snapshot, op: OpCall): VoiceTurn {
  const result = applyOp(state, op, "human");
  if (result.error) return { voice: {}, state, say: result.error, undo: false, changed: false };
  return { voice: {}, state: result.state, say: saidOf(op, "human"), undo: false, changed: result.state !== state };
}

export function hear(voice: VoiceState, state: Snapshot, text: string, selection: string[] = []): VoiceTurn {
  const live = voice.pending && !pendingTargetsPresent(voice, state) ? {} : voice;
  const heard = hearCommand(text, { state, selection });
  switch (heard.kind) {
    case "yes":
      return live.pending
        ? run(state, live.pending)
        : { voice: live, state, say: "Nothing to confirm.", undo: false, changed: false };
    case "no":
      return { voice: {}, state, say: live.pending ? "Cancelled." : "Okay.", undo: false, changed: false };
    case "undo":
      return { voice: {}, state, say: "Undone.", undo: true, changed: false };
    case "unknown":
      return { voice: live, state, say: `I didn't catch a command in "${heard.text}".`, undo: false, changed: false };
    case "op":
      return needsConfirm(heard.call)
        ? {
            voice: { pending: heard.call, targetIds: targetIdsOf(heard.call) },
            state,
            say: confirmLine(heard.call),
            undo: false,
            changed: false,
          }
        : run(state, heard.call);
    default: {
      const exhaustive: never = heard;
      return exhaustive;
    }
  }
}
