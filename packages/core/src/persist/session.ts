import { decisionIds, type Design } from "../ask/gaps.js";
import { type Answers, type QuestionId } from "../ask/questions.js";
import { hasAnswers, isAnswered } from "../ask/words.js";
import { eventLogLimit, FlowStateSchema, type FlowState } from "../flow/schema.js";
import { StepTrailSchema, type StepTrail } from "../flow/stack.js";
import { toolPresets, type ToolChoices, type ToolId } from "../tools/presets.js";
import { createSessionStorage, type ValueStorage } from "@ui-sdk/core";
import { z } from "zod";

export const storedSessionKey = "visualizer:state:v1";
const storedSessionVersion = 1;

export type StoredSession = {
  readonly version: typeof storedSessionVersion;
  readonly flow: FlowState;
  readonly answers: Answers;
  readonly design: Design;
  readonly tools: ToolChoices;
  readonly modelId: string;
  readonly steps?: StepTrail;
};

export type SessionStorage = Pick<ValueStorage, "get" | "set" | "remove"> & {
  available?: () => boolean;
};

export function createVersionedSessionStorage(): SessionStorage {
  const store = createSessionStorage(storedSessionKey);
  return { get: store.get, set: store.set, remove: store.remove, available: store.available };
}

const toolIds = toolPresets.map((tool) => tool.id) as [ToolId, ...ToolId[]];

function decisionSchema<Id extends QuestionId>(card: Id) {
  return z
    .object({
      card: z.literal(card),
      choice: z.string().min(1),
      note: z.string().min(1).optional(),
      by: z.enum(["human", "agent"]),
      seq: z.number().int().positive(),
    })
    .strict()
    .optional();
}

const AnswersSchema = z.object({
  what: decisionSchema("what"),
  who: decisionSchema("who"),
  hold: decisionSchema("hold"),
  reach: decisionSchema("reach"),
});

const DesignSchema = z.object({
  settled: z.array(z.enum(decisionIds)),
  selected: z.string().optional(),
  places: z.record(z.string(), z.object({ x: z.number().finite(), y: z.number().finite() })).optional(),
  pages: z.array(z.object({ id: z.string().min(1), title: z.string() })).optional(),
  reading: z.string().optional(),
});

const ToolChoicesSchema = z.object({
  picked: z.array(z.enum(toolIds)),
});

function capEventLog(flow: FlowState): FlowState {
  if (flow.eventLog.length <= eventLogLimit) return flow;
  return { ...flow, eventLog: flow.eventLog.slice(flow.eventLog.length - eventLogLimit) };
}

const StoredFlowSchema = FlowStateSchema.transform(capEventLog);

function restoreIssue(session: Pick<StoredSession, "flow" | "answers">): string | null {
  const { flow, answers } = session;
  const last = flow.eventLog.at(-1);
  const reached = new Set(["asking", ...flow.eventLog.map((entry) => entry.toStage)]);
  if (last === undefined) {
    if (flow.stage !== "asking" || flow.stateVersion !== 0) return "stage without a step";
  } else if (last.toStage === flow.stage) {
    if (flow.eventLog.length !== Math.min(flow.stateVersion, eventLogLimit)) return "log does not match version";
    if (last.toMotion !== flow.motion || last.toMode !== flow.mode) return "log does not end at the stage";
  } else {
    if (!reached.has(flow.stage)) return "log does not end at the stage";
    if (flow.stateVersion < last.stateVersion) return "log does not match version";
    if (flow.eventLog.length !== eventLogLimit && last.stateVersion !== flow.eventLog.length) return "log does not match version";
  }
  if ((flow.stage === "building" || flow.stage === "done") && !isAnswered(answers, "what")) {
    return "stage without answers";
  }
  return null;
}

const StoredSessionSchema = z
  .object({
    version: z.literal(storedSessionVersion),
    flow: StoredFlowSchema,
    answers: AnswersSchema,
    design: DesignSchema,
    tools: ToolChoicesSchema,
    modelId: z.string(),
    steps: StepTrailSchema.optional().catch(undefined),
  })
  .superRefine((session, context) => {
    const issue = restoreIssue(session);
    if (issue !== null) context.addIssue({ code: "custom", message: issue });
  });

function isBlank(value: string | undefined): boolean {
  return value === undefined || value === "";
}

export function isFreshSession(session: Omit<StoredSession, "version">): boolean {
  const { flow, answers, design, tools, modelId } = session;
  if (flow.stage !== "asking" || flow.motion !== "live" || flow.mode !== "simple") return false;
  if (hasAnswers(answers)) return false;
  if (design.settled.length > 0) return false;
  if (!isBlank(design.selected) || !isBlank(design.reading)) return false;
  if (Object.keys(design.places ?? {}).length > 0) return false;
  if ((design.pages ?? []).length > 0) return false;
  if (tools.picked.length > 0) return false;
  if (modelId !== "") return false;
  return true;
}

function parseStoredSession(raw: string): StoredSession | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = StoredSessionSchema.safeParse(parsed);
    if (!result.success) return null;
    return result.data;
  } catch {
    return null;
  }
}

function serializeStoredSession(session: Omit<StoredSession, "version">): string {
  const payload: StoredSession = { version: storedSessionVersion, ...session, flow: capEventLog(session.flow) };
  return JSON.stringify(payload);
}

export function readStoredSession(storage: SessionStorage): StoredSession | null {
  let raw: string | null;
  try {
    raw = storage.get();
  } catch {
    return null;
  }
  if (raw === null) return null;
  const session = parseStoredSession(raw);
  if (session === null) {
    try {
      storage.remove();
    } catch {
      return null;
    }
    return null;
  }
  return session;
}

export function writeStoredSession(storage: SessionStorage, session: Omit<StoredSession, "version">): boolean {
  try {
    if (isFreshSession(session)) {
      storage.remove();
      return true;
    }
    return storage.set(serializeStoredSession(session));
  } catch {
    return false;
  }
}

