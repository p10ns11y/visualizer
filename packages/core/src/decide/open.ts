import { decisionLabel, listedGaps, type Design } from "../ask/gaps.js";
import type { Answers } from "../ask/questions.js";
import { routingCardsVisible } from "./visible.js";
import { routingCards } from "./cards.js";
import { isConfirmed, type Decisions } from "./records.js";

export type OpenDecision = {
  readonly id: string;
  readonly label: string;
};

const routingLabels: Readonly<Record<string, string>> = {
  "bot-design-owner": "Bot design owner",
  "build-ask-path": "Build ask path",
  "company-audit-record-writer": "Company audit record writer",
  "creative-room-lead": "Creative room lead",
  "cross-domain-poster": "Cross-domain poster",
  "plsi-outbound-approval": "PLSI outbound approval",
  "x-topic-tracking": "X topic tracking",
};

function labelFor(id: string): string {
  const known = routingLabels[id];
  if (known !== undefined) return known;
  const text = id.replaceAll("-", " ");
  return text.length === 0 ? text : `${text[0]?.toUpperCase() ?? ""}${text.slice(1)}`;
}

export function openDecisionList(input: {
  readonly answers: Answers;
  readonly decisions: Decisions;
  readonly design: Design;
}): readonly OpenDecision[] {
  const { answers, decisions, design } = input;
  const open: OpenDecision[] = [];
  for (const gap of listedGaps(answers, design)) {
    if (!gap.settled) {
      open.push({ id: gap.id, label: decisionLabel[gap.id] });
    }
  }
  if (routingCardsVisible(answers)) {
    for (const card of routingCards) {
      if (!isConfirmed(decisions, card.id)) {
        open.push({ id: card.id, label: labelFor(card.id) });
      }
    }
  }
  return open;
}

const routingIds: ReadonlySet<string> = new Set(routingCards.map((card) => card.id));
const namedInWarning = 3;

export function openDecisionWarning(open: readonly OpenDecision[]): string {
  if (open.length === 0) return "";
  const names = open.slice(0, namedInWarning).map((item) => item.label).join(", ");
  const rest = open.slice(namedInWarning);
  const more =
    rest.length === 0
      ? ""
      : rest.every((item) => routingIds.has(item.id))
        ? ` and ${rest.length} routing`
        : ` and ${rest.length} more`;
  return `${open.length} still open: ${names}${more} \u00b7 Decide below`;
}
