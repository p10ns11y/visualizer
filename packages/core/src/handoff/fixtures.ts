import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { emptyDesign, type Design } from "../ask/gaps.js";
import { answerQuestion, answersOf, questionIds, type Answers, type Choices } from "../ask/questions.js";
import type { Decisions } from "../decide/records.js";
import { normalizeText } from "./export.js";
import { setWords } from "../ask/words.js";
import { emptyTools, type ToolChoices } from "../tools/presets.js";
import { z } from "zod";
import { HandoffSchema, handoffJson, hashedBodyFrom, type DecisionInput, type HandoffInput } from "./export.js";

const FixtureDecisionSchema = z
  .object({
    card: z.string().min(1),
    choice: z.string().min(1),
    note: z.string().optional(),
    by: z.string().optional(),
    seq: z.number().int().positive().optional(),
  })
  .strict();

const here = dirname(fileURLToPath(import.meta.url));
export const fixtureDir = join(here, "fixtures");
export const evidenceDir = join(here, "../../../../docs/evidence/ci-guards");

export type HandoffFixture = {
  id: string;
  answers: Choices;
  words?: {
    readonly what?: string;
    readonly who?: string;
    readonly hold?: string;
    readonly reach?: string;
  };
  decisions?: readonly DecisionInput[];
  subset?: boolean;
  design?: Design;
  tools?: ToolChoices;
  modelId?: string;
};

export type TextFixturePair = {
  id: string;
  left: HandoffFixture;
  right: HandoffFixture;
};

export type OrderFixturePair = {
  id: string;
  left: HandoffFixture;
  right: HandoffFixture;
};

export function loadFixture(name: string): HandoffFixture {
  const raw = JSON.parse(readFileSync(join(fixtureDir, name), "utf8")) as HandoffFixture;
  if (raw.decisions) {
    raw.decisions = raw.decisions.map((item) => FixtureDecisionSchema.parse(item));
  }
  return raw;
}

function withWords(answers: Answers, words: HandoffFixture["words"]): Answers {
  let next = answers;
  for (const id of questionIds) {
    const text = words?.[id];
    if (text === undefined || normalizeText(text) === "") continue;
    next = setWords(answerQuestion(next, id, "own"), id, text, "human");
  }
  return next;
}

export function fixtureInput(fixture: HandoffFixture): HandoffInput {
  if (fixture.subset === true) {
    return {
      answers: answersOf(fixture.answers),
      design: fixture.design ?? emptyDesign,
      tools: fixture.tools ?? emptyTools,
      modelId: fixture.modelId,
    };
  }
  return {
    answers: withWords(answersOf(fixture.answers), fixture.words),
    decisions: fixture.decisions,
    design: fixture.design ?? emptyDesign,
    tools: fixture.tools ?? emptyTools,
    modelId: fixture.modelId,
  };
}

export function fixtureDecisions(fixture: HandoffFixture): Decisions {
  const out: { [card: string]: Decisions[string] } = {};
  let counter = 0;
  for (const item of fixture.decisions ?? []) {
    counter += 1;
    const seq = item.seq ?? counter;
    const note = normalizeText(item.note ?? "");
    out[item.card] =
      note === ""
        ? { card: item.card, choice: item.choice, by: "human", seq }
        : { card: item.card, choice: item.choice, note, by: "human", seq };
  }
  return out;
}

export function buildFixtureHandoff(fixture: HandoffFixture): string {
  const json = handoffJson(fixtureInput(fixture));
  return hashedBodyFrom(json);
}

export function buildFixtureTwice(fixture: HandoffFixture): { once: string; twice: string } {
  const left = structuredClone(fixture);
  const right = structuredClone(fixture);
  return {
    once: buildFixtureHandoff(left),
    twice: buildFixtureHandoff(right),
  };
}

export function readGoldenSha(id: string): string {
  return readFileSync(join(evidenceDir, `${id}.sha256`), "utf8").trim();
}

export function readGoldenJson(id: string): string {
  return readFileSync(join(evidenceDir, `${id}.json`), "utf8");
}

export { HandoffSchema };
