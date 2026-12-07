import { normalizeText } from "../handoff/export.js";
import type { DecisionInput } from "../handoff/export.js";
import type { Decision, Hand } from "../ask/questions.js";
import { hasChoice } from "./cards.js";

/**
 * @internal Decision records for the preset cards: the same
 * `{card, choice, note, by, seq}` shape as a question answer, one per card.
 * Workspace-private, not published.
 *
 * A human-confirmed record cannot be changed by an agent. An agent record is a
 * proposal: it stays out of the handoff until a human confirms it.
 */
export type DecisionRecord = Decision<string>;

export type Decisions = { readonly [card: string]: DecisionRecord };

export const emptyDecisions: Decisions = {};

export function nextDecisionSeq(decisions: Decisions): number {
  let top = 0;
  for (const record of Object.values(decisions)) top = Math.max(top, record.seq);
  return top + 1;
}

export function hasDecisions(decisions: Decisions): boolean {
  return Object.keys(decisions).length > 0;
}

function locked(held: DecisionRecord | undefined, by: Hand): boolean {
  return held !== undefined && held.by === "human" && by === "agent";
}

export function decide(decisions: Decisions, card: string, choice: string, by: Hand = "human"): Decisions {
  if (!hasChoice(card, choice)) return decisions;
  const held = decisions[card];
  if (locked(held, by)) return decisions;
  if (held?.choice === choice && held.by === by) return decisions;
  const seq = nextDecisionSeq(decisions);
  const next: DecisionRecord =
    held?.note === undefined ? { card, choice, by, seq } : { card, choice, note: held.note, by, seq };
  return { ...decisions, [card]: next };
}

export function noteDecision(decisions: Decisions, card: string, text: string, by: Hand = "human"): Decisions {
  const held = decisions[card];
  if (held === undefined || locked(held, by)) return decisions;
  const clean = normalizeText(text);
  if (clean === (held.note ?? "")) return decisions;
  const seq = nextDecisionSeq(decisions);
  const next: DecisionRecord =
    clean === "" ? { card, choice: held.choice, by: held.by, seq } : { card, choice: held.choice, note: clean, by: held.by, seq };
  return { ...decisions, [card]: next };
}

export function confirmDecision(decisions: Decisions, card: string): Decisions {
  const held = decisions[card];
  if (held === undefined || held.by === "human") return decisions;
  return { ...decisions, [card]: { ...held, by: "human", seq: nextDecisionSeq(decisions) } };
}

export function isConfirmed(decisions: Decisions, card: string): boolean {
  return decisions[card]?.by === "human";
}

export function confirmedDecisions(decisions: Decisions): DecisionInput[] {
  return Object.values(decisions)
    .filter((record) => record.by === "human")
    .sort((left, right) => left.seq - right.seq)
    .map((record) =>
      record.note === undefined
        ? { card: record.card, choice: record.choice }
        : { card: record.card, choice: record.choice, note: record.note },
    );
}
