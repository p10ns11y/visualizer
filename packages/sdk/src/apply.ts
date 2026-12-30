import { parse } from "@adaptate/core/result";
import { z } from "zod";
import { gapById, isAppType, isQuestionId, questionChoice, type QuestionId } from "./catalog";
import { canonical, exportHandoff, skeletonHtml, type HandoffExtras } from "./handoff";
import { commitBoard, sendBoard, type MachineEvent } from "./machine";
import { openIds } from "./phase";
import { predictionsOf, unknownsOf, type Prediction } from "./predict";
import { emptySnapshot, type Actor, type SheetItem, type Snapshot } from "./types";

const TEXT_LIMIT = 4000;
const FILE_LIMIT = 10;

const PromptSchema = z.object({ text: z.string() });
const PickSchema = z.object({ appType: z.string() });
const AnswerSchema = z.object({ id: z.string(), choice: z.string() });
const FileSchema = z.object({
  name: z.string().min(1),
  type: z.string(),
  size: z.number().nonnegative(),
});

export type ApplyResult = { state: Snapshot; error?: string };

function log(state: Snapshot, event: string): Snapshot {
  const seq = state.seq + 1;
  return { ...state, seq, log: [...state.log, { event, seq }] };
}

function kept(previous: Snapshot, next: Snapshot): Snapshot {
  return commitBoard(previous, next);
}

function move(state: Snapshot, event: MachineEvent): Snapshot {
  const stepped = sendBoard(state, event);
  if (!stepped.taken) return stepped.state;
  return kept(stepped.state, log(stepped.state, event.type));
}

export function applyMachineEvent(state: Snapshot, event: MachineEvent): Snapshot {
  return move(state, event);
}

function acceptedFile(file: { name: string; type: string }): boolean {
  const name = file.name.toLowerCase();
  if (name.endsWith(".md") || name.endsWith(".json") || name.endsWith(".pdf")) return true;
  return file.type.startsWith("text/") || file.type.startsWith("image/") || file.type.startsWith("audio/");
}

function clearTypeGaps(state: Snapshot): Snapshot {
  return {
    ...state,
    decisions: state.decisions.filter((decision) => decision.card !== "auth"),
    suggestions: Object.fromEntries(Object.entries(state.suggestions).filter(([card]) => card !== "auth")),
  };
}

export function applyPrompt(state: Snapshot, text: string): ApplyResult {
  const parsed = parse(PromptSchema, { text });
  if (!parsed.ok) return { state, error: "That text could not be read." };
  const next = parsed.value.text.slice(0, TEXT_LIMIT);
  return { state: kept(state, { ...state, text: next }) };
}

export function applyAttach(state: Snapshot, file: { name: string; type: string; size: number }): ApplyResult {
  const parsed = parse(FileSchema, file);
  if (!parsed.ok) return { state, error: "That file could not be read." };
  if (!acceptedFile(parsed.value)) return { state, error: "Use a text, image, audio, PDF, Markdown, or JSON file." };
  if (state.attachments.length >= FILE_LIMIT) return { state, error: "Ten files is the limit." };
  return {
    state: kept(state, {
      ...state,
      attachments: [...state.attachments, { ...parsed.value, lost: false }],
    }),
  };
}

export function applyPick(state: Snapshot, appType: string, by: Actor): ApplyResult {
  const parsed = parse(PickSchema, { appType });
  if (!parsed.ok || !isAppType(parsed.value.appType)) return { state, error: "Pick one of the six types." };
  if (by === "agent") {
    return {
      state: kept(state, {
        ...state,
        suggestions: { ...state.suggestions, type: { choice: parsed.value.appType, by: "agent" } },
      }),
    };
  }
  const changed = state.type !== undefined && state.type !== parsed.value.appType;
  const base = changed ? clearTypeGaps(state) : state;
  const seeded = changed && base.items.some((item) => item.id.startsWith("ex-"));
  const suggestions = seeded ? {} : { ...base.suggestions };
  delete suggestions.type;
  const items = changed ? base.items.filter((item) => item.sheet !== "app" && !item.id.startsWith("ex-")) : base.items;
  const next = {
    ...base,
    type: parsed.value.appType,
    items,
    suggestions,
    answers: seeded ? {} : base.answers,
    words: seeded ? {} : base.words,
    activeSheet: base.activeSheet || "app",
    predicted: changed || seeded ? undefined : base.predicted,
  };
  if (changed) delete next.exampleKey;
  return applyPredicted(kept(state, next));
}

function dropPredicted(state: Snapshot, card: string): string[] | undefined {
  if (!state.predicted?.includes(card)) return state.predicted;
  const next = state.predicted.filter((id) => id !== card);
  return next.length ? next : undefined;
}

export function applyPredicted(state: Snapshot): ApplyResult {
  const pending = predictionsOf(state);
  let next = state;
  for (const prediction of pending) {
    if (next.suggestions[prediction.card]) continue;
    if (prediction.card === "who" || prediction.card === "hold" || prediction.card === "reach") {
      const answered = applyAnswer(next, prediction.card, prediction.choice, "human");
      if (answered.error) return answered;
      next = answered.state;
    } else {
      const decided = applyDecide(next, prediction.card, prediction.choice, "human");
      if (decided.error) return decided;
      next = decided.state;
    }
  }
  const predicted = [
    ...new Set([
      ...(state.predicted ?? []),
      ...pending.filter((item) => !state.suggestions[item.card]).map((item) => item.card),
    ]),
  ];
  return { state: predicted.length ? { ...next, predicted } : next };
}

export function applyPredictedHandoff(state: Snapshot): ApplyResult & {
  predicted: Prediction[];
  unknowns: { id: string; reason: string }[];
  blocking: boolean;
} {
  const unknowns = unknownsOf(state);
  if (unknowns.length) {
    return { state, error: unknowns[0]?.reason, predicted: [], unknowns, blocking: true };
  }
  const filled = applyPredicted(state);
  if (filled.error) {
    return { ...filled, predicted: predictionsOf(state), unknowns: [], blocking: true };
  }
  let next = filled.state;
  if (next.flow === "composing") {
    const reviewed = applyFlow(next, "REVIEW");
    if (reviewed.error || reviewed.state === next) {
      return {
        state: next,
        error: "Pick a type before review.",
        predicted: predictionsOf(state),
        unknowns: openIds(next).map((id) => ({ id, reason: `${id} is still open.` })),
        blocking: true,
      };
    }
    next = reviewed.state;
  }
  if (next.flow === "reviewing") {
    const handed = applyFlow(next, "HANDOFF");
    if (handed.error || handed.state === next) {
      return {
        state: next,
        error: "Review first, then hand off.",
        predicted: predictionsOf(state),
        unknowns: [],
        blocking: true,
      };
    }
    next = handed.state;
  }
  return { state: next, predicted: predictionsOf(state), unknowns: [], blocking: false };
}

export function applyUnpick(state: Snapshot): ApplyResult {
  let next = state;
  if (next.flow !== "composing") next = move(next, { type: "EDIT" });
  if (next.assist !== "idle") next = move(next, { type: "DISMISS" });
  const base = clearTypeGaps(next);
  const suggestions = { ...base.suggestions };
  delete suggestions.type;
  const cleared = {
    ...base,
    type: undefined,
    items: base.items.filter((item) => item.sheet !== "app" && !item.id.startsWith("ex-")),
    suggestions,
    activeSheet: "app",
    predicted: undefined,
  };
  delete cleared.exampleKey;
  return {
    state: kept(next, cleared),
  };
}

export function applyAnswer(state: Snapshot, id: string, choice: string, by: Actor): ApplyResult {
  const parsed = parse(AnswerSchema, { id, choice });
  if (!parsed.ok || !isQuestionId(parsed.value.id) || !questionChoice(parsed.value.id, parsed.value.choice)) {
    return { state, error: "That answer is not one of the choices." };
  }
  if (parsed.value.choice === "words" && !(state.words[parsed.value.id] ?? "").trim()) {
    return { state, error: "Write the answer in your words." };
  }
  if (by === "agent") {
    return {
      state: kept(state, {
        ...state,
        suggestions: { ...state.suggestions, [parsed.value.id]: { choice: parsed.value.choice, by: "agent" } },
      }),
    };
  }
  const suggestions = { ...state.suggestions };
  delete suggestions[parsed.value.id];
  return {
    state: kept(state, {
      ...state,
      suggestions,
      answers: { ...state.answers, [parsed.value.id]: { choice: parsed.value.choice, by } },
      predicted: dropPredicted(state, parsed.value.id),
    }),
  };
}

export function applyWords(state: Snapshot, id: string, text: string): ApplyResult {
  if (!isQuestionId(id)) return { state, error: "That question is not in the set." };
  const note = text.slice(0, TEXT_LIMIT);
  const words = { ...state.words, [id]: note };
  let answers = state.answers;
  if (answers[id]?.choice === "words" && !note.trim()) {
    answers = { ...answers };
    delete answers[id];
  }
  return { state: kept(state, { ...state, words, answers }) };
}

export function applyDecide(state: Snapshot, card: string, choice: string, by: Actor): ApplyResult {
  const gap = gapById(card);
  if (!gap?.options.some((option) => option.value === choice)) {
    return { state, error: "That decision is not one of the choices." };
  }
  if (by === "agent") {
    return { state: kept(state, { ...state, suggestions: { ...state.suggestions, [card]: { choice, by: "agent" } } }) };
  }
  const suggestions = { ...state.suggestions };
  delete suggestions[card];
  const decisions = state.decisions.filter((decision) => decision.card !== card);
  const seq = state.seq + 1;
  return {
    state: kept(state, {
      ...state,
      seq,
      suggestions,
      decisions: [...decisions, { card, choice, by, seq }],
      predicted: dropPredicted(state, card),
    }),
  };
}

export function applyAsk(state: Snapshot, card: string): ApplyResult {
  const gap = gapById(card);
  if (!gap) return { state, error: "There is nothing to ask about." };
  const first = gap.options[0];
  if (!first) return { state, error: "There is nothing to ask about." };
  if (!openIds(state).includes(card)) return { state, error: "That card is already settled." };
  let next = move(state, { type: "ASK_HELP" });
  next = kept(next, {
    ...next,
    suggestions: { ...next.suggestions, [card]: { choice: first.value, by: "agent" } },
  });
  next = move(next, { type: "OPTIONS" });
  return { state: next };
}

export function applyConfirm(state: Snapshot, card: string): ApplyResult {
  const suggestion = state.suggestions[card];
  if (!suggestion) return { state, error: "Nothing is waiting to confirm." };
  let next = state;
  if (card === "type") {
    const picked = applyPick(state, suggestion.choice, "human");
    if (picked.error) return { state, error: picked.error };
    next = picked.state;
  } else if (isQuestionId(card)) {
    const answered = applyAnswer(state, card, suggestion.choice, "human");
    if (answered.error) return { state, error: answered.error };
    next = answered.state;
  } else {
    const decided = applyDecide(state, card, suggestion.choice, "human");
    if (decided.error) return { state, error: decided.error };
    next = decided.state;
  }
  return { state: move(next, { type: "DECIDE" }) };
}

export function applyDismiss(state: Snapshot, card?: string): ApplyResult {
  const suggestions = { ...state.suggestions };
  if (card) delete suggestions[card];
  else for (const key of Object.keys(suggestions)) delete suggestions[key];
  return { state: move(kept(state, { ...state, suggestions }), { type: "DISMISS" }) };
}

export function applyAddItem(
  state: Snapshot,
  sheet: string,
  item: { kind: SheetItem["kind"]; text?: string; at: { x: number; y: number } },
): ApplyResult {
  const seq = state.seq + 1;
  const next: SheetItem = {
    id: `item-${seq}`,
    sheet,
    kind: item.kind,
    x: item.at.x,
    y: item.at.y,
    ...(item.text ? { text: item.text } : {}),
  };
  return { state: kept(state, { ...state, seq, items: [...state.items, next] }) };
}

export function applySetItems(state: Snapshot, sheet: string, items: SheetItem[]): ApplyResult {
  const keptItems = state.items.filter((item) => item.sheet !== sheet);
  return { state: kept(state, { ...state, items: [...keptItems, ...items.map((item) => ({ ...item, sheet }))] }) };
}

export function applyFlow(state: Snapshot, event: "REVIEW" | "EDIT" | "HANDOFF" | "RESET"): ApplyResult {
  return { state: move(state, { type: event }) };
}

export function applyModel(state: Snapshot, model: string): ApplyResult {
  const trimmed = model.trim();
  return { state: kept(state, { ...state, model: trimmed || "unset" }) };
}

export function applySheet(state: Snapshot, sheet: string): ApplyResult {
  return { state: kept(state, { ...state, activeSheet: sheet }) };
}

export function applyAddSheet(state: Snapshot): ApplyResult {
  const maxN = state.freehand.reduce((max, s) => {
    const m = /^freehand-(\d+)$/.exec(s.id);
    return m ? Math.max(max, Number(m[1])) : max;
  }, 0);
  const n = maxN + 1;
  const id = `freehand-${n}`;
  const title = n === 1 ? "Freehand" : `Freehand ${n}`;
  return { state: kept(state, { ...state, freehand: [...state.freehand, { id, title }], activeSheet: id }) };
}

export function applyRemoveSheet(state: Snapshot, sheetId: string): ApplyResult {
  if (!state.freehand.some((s) => s.id === sheetId)) return { state };
  const freehand = state.freehand.filter((s) => s.id !== sheetId);
  const items = state.items.filter((i) => i.sheet !== sheetId);
  const activeSheet = state.activeSheet === sheetId ? "app" : state.activeSheet;
  return { state: kept(state, { ...state, freehand, items, activeSheet }) };
}

export function handoffOf(
  state: Snapshot,
  extras?: HandoffExtras,
): {
  handoff: ReturnType<typeof exportHandoff>;
  open: string[];
  json: string;
  skeleton: string;
} {
  const open = openIds(state);
  const handoff = exportHandoff(state, open, extras);
  return { handoff, open, json: canonical(handoff), skeleton: skeletonHtml(state, open) };
}

export function createVisualizer() {
  let state = emptySnapshot();
  const api = {
    prompt(text: string) {
      state = applyPrompt(state, text).state;
      return api;
    },
    pick(appType: string) {
      state = applyPick(state, appType, "human").state;
      return api;
    },
    answer(id: QuestionId, choice: string) {
      state = applyAnswer(state, id, choice, "human").state;
      return api;
    },
    decide(card: string, choice: string) {
      state = applyDecide(state, card, choice, "human").state;
      return api;
    },
    canvas: {
      sheet(id: string) {
        return {
          add(item: { kind: SheetItem["kind"]; text?: string; at: { x: number; y: number } }) {
            state = applyAddItem(state, id, item).state;
          },
        };
      },
    },
    handoff() {
      const result = handoffOf(state);
      return { handoff: result.handoff, open: result.open };
    },
    getState(): Snapshot {
      return state;
    },
  };
  return api;
}

export function runPrompt(input: {
  text: string;
  pick?: string;
  answers: [string, string][];
  decisions: [string, string][];
}): { code: number; stdout: string } {
  const visualizer = createVisualizer();
  visualizer.prompt(input.text);
  if (input.pick) visualizer.pick(input.pick);
  for (const [id, choice] of input.answers) {
    if (isQuestionId(id)) visualizer.answer(id, choice);
  }
  for (const [card, choice] of input.decisions) visualizer.decide(card, choice);
  const { handoff, open } = visualizer.handoff();
  if (open.length > 0) return { code: 2, stdout: `${canonical({ open })}\n` };
  return { code: 0, stdout: `${canonical(handoff)}\n` };
}
