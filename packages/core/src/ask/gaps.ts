import { designForTemplate } from "../edit/design.js";
import {
  knownAnswer,
  questions,
  type Answers,
  type HoldKind,
  type QuestionId,
  type ReachKind,
  type WhatKind,
  type WhoKind,
} from "./questions.js";

export const decisionIds = [
  "dataSource",
  "auth",
  "hosting",
  "distribution",
  "layout",
  "route",
] as const;
export type DecisionId = (typeof decisionIds)[number];

export const decisionLabel = {
  dataSource: "Data source",
  auth: "Auth",
  hosting: "Hosting",
  distribution: "Distribution",
  layout: "Layout",
  route: "Route",
} as const satisfies Record<DecisionId, string>;

export type Gap = {
  id: DecisionId;
  label: string;
};

export type Place = {
  readonly x: number;
  readonly y: number;
};

export type DesignPage = {
  readonly id: string;
  readonly title: string;
};

export type Design = {
  readonly settled: readonly DecisionId[];
  readonly selected?: string;
  readonly places?: Readonly<Record<string, Place>>;
  readonly pages?: readonly DesignPage[];
  readonly reading?: string;
};

export const emptyDesign: Design = {
  settled: [],
  selected: "",
  places: {},
  pages: [],
  reading: "",
};

export const gapRules = {
  what: {
    website: ["hosting"],
    webApp: ["dataSource", "hosting"],
    saas: ["dataSource", "auth", "hosting"],
    game: ["hosting"],
    three: ["hosting"],
    mobile: ["distribution"],
  },
  who: {
    justMe: [],
    users: ["auth"],
  },
  hold: {
    nothing: [],
    files: ["dataSource"],
    records: ["dataSource", "auth"],
  },
  reach: {
    page: ["hosting"],
    install: ["distribution"],
  },
} as const satisfies {
  what: Record<WhatKind, readonly DecisionId[]>;
  who: Record<WhoKind, readonly DecisionId[]>;
  hold: Record<HoldKind, readonly DecisionId[]>;
  reach: Record<ReachKind, readonly DecisionId[]>;
};

function decisionsFor(answers: Answers, id: QuestionId): readonly DecisionId[] {
  switch (id) {
    case "what": {
      const what = knownAnswer("what", answers.what?.choice);
      return what === undefined ? [] : gapRules.what[what];
    }
    case "who": {
      const who = knownAnswer("who", answers.who?.choice);
      return who === undefined ? [] : gapRules.who[who];
    }
    case "hold": {
      const hold = knownAnswer("hold", answers.hold?.choice);
      return hold === undefined ? [] : gapRules.hold[hold];
    }
    case "reach": {
      const reach = knownAnswer("reach", answers.reach?.choice);
      return reach === undefined ? [] : gapRules.reach[reach];
    }
    default: {
      const unreachable: never = id;
      return unreachable;
    }
  }
}

function isDecisionId(id: string): id is DecisionId {
  return (decisionIds as readonly string[]).includes(id);
}

export function settleDecision(design: Design, id: string): Design {
  if (!isDecisionId(id) || design.settled.includes(id)) return design;
  return { ...design, settled: [...design.settled, id] };
}

function designDecisions(design: Design): readonly DecisionId[] {
  const extra: DecisionId[] = [];
  if (design.places !== undefined && Object.keys(design.places).length > 0) extra.push("layout");
  if (design.pages !== undefined && design.pages.length > 0) extra.push("route");
  return extra;
}

function requiredDecisions(answers: Answers, design: Design): Set<DecisionId> {
  const current = designForTemplate(design, answers.what?.choice);
  const required = new Set<DecisionId>();
  for (const question of questions) {
    for (const decision of decisionsFor(answers, question.id)) required.add(decision);
  }
  for (const decision of designDecisions(current)) required.add(decision);
  return required;
}

export type ListedGap = Gap & { settled: boolean };

export function listedGaps(answers: Answers, design: Design): ListedGap[] {
  const required = requiredDecisions(answers, design);
  const settled = new Set(design.settled);
  return decisionIds
    .filter((id) => required.has(id))
    .map((id) => ({ id, label: decisionLabel[id], settled: settled.has(id) }));
}

export function openGaps(answers: Answers, design: Design): Gap[] {
  return listedGaps(answers, design)
    .filter((gap) => !gap.settled)
    .map(({ id, label }) => ({ id, label }));
}

export function gapReason(id: DecisionId, answers: Answers): string {
  switch (id) {
    case "dataSource":
      return "Where the rows come from is still open.";
    case "auth":
      return answers.who?.choice === "users" ? "Users — sign-in is still open." : "Sign-in is still open.";
    case "hosting":
      return "Where this page is served is still open.";
    case "distribution":
      return "How people install it is still open.";
    case "layout":
      return "Where the pieces sit is still open.";
    case "route":
      return "Which page opens is still open.";
    default: {
      const unreachable: never = id;
      return unreachable;
    }
  }
}

export function encodeGaps(gaps: readonly Gap[]): string {
  return gaps.map((gap) => gap.id).join(",");
}
