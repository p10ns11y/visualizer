import { decisionLabel, listedGaps, type Design } from "../ask/gaps.js";
import type { Answers } from "../ask/questions.js";
import type { Decisions } from "./records.js";

export type OpenDecision = {
  readonly id: string;
  readonly label: string;
};

export function openDecisionList(input: {
  readonly answers: Answers;
  readonly decisions: Decisions;
  readonly design: Design;
}): readonly OpenDecision[] {
  const { answers, design } = input;
  const open: OpenDecision[] = [];
  for (const gap of listedGaps(answers, design)) {
    if (!gap.settled) {
      open.push({ id: gap.id, label: decisionLabel[gap.id] });
    }
  }
  return open;
}

const namedInWarning = 3;

export function openDecisionWarning(open: readonly OpenDecision[]): string {
  if (open.length === 0) return "";
  const names = open.slice(0, namedInWarning).map((item) => item.label).join(", ");
  const rest = open.slice(namedInWarning);
  const more = rest.length === 0 ? "" : ` and ${rest.length} more`;
  return `${open.length} still open: ${names}${more} \u00b7 Decide below`;
}
