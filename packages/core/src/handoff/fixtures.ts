import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { emptyDesign, type Design } from "../ask/gaps.js";
import type { Answers } from "../ask/questions.js";
import { emptyTools, type ToolChoices } from "../tools/presets.js";
import {
  HandoffDecisionSchema,
  HandoffSchema,
  handoffExtensions,
  handoffJson,
  hashedBodyFrom,
  type HandoffDecision,
  type HandoffInput,
} from "./export.js";

const here = dirname(fileURLToPath(import.meta.url));
export const fixtureDir = join(here, "fixtures");
export const evidenceDir = join(here, "../../../../docs/evidence/ci-guards");

export type HandoffFixture = {
  id: string;
  answers: Answers;
  words?: {
    readonly what?: string;
    readonly who?: string;
    readonly hold?: string;
    readonly reach?: string;
  };
  decisions?: readonly HandoffDecision[];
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
    raw.decisions = raw.decisions.map((item) => HandoffDecisionSchema.parse(item));
  }
  return raw;
}

export function fixtureInput(fixture: HandoffFixture): HandoffInput {
  return {
    answers: fixture.answers,
    design: fixture.design ?? emptyDesign,
    tools: fixture.tools ?? emptyTools,
    modelId: fixture.modelId,
  };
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

export { handoffExtensions, HandoffSchema };
