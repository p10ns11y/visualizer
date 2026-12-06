import { decisionIds, type Design } from "../ask/gaps.js";
import { type Answers, type HoldKind, type ReachKind, type WhatKind, type WhoKind } from "../ask/questions.js";
import { FlowStateSchema, type FlowState } from "../flow/schema.js";
import { toolPresets, type ToolChoices, type ToolId } from "../tools/presets.js";
import { createLocalStorage, type ValueStorage } from "@ui-sdk/core";
import { z } from "zod";

export const storedSessionKey = "visualizer:state:v1";
export const storedSessionVersion = 1;

export type StoredSession = {
  readonly version: typeof storedSessionVersion;
  readonly flow: FlowState;
  readonly answers: Answers;
  readonly design: Design;
  readonly tools: ToolChoices;
  readonly modelId: string;
};

export type SessionStorage = Pick<ValueStorage, "get" | "set" | "remove"> & {
  available?: () => boolean;
};

export function createVersionedSessionStorage(): SessionStorage {
  return createLocalStorage(storedSessionKey);
}

const whatValues = ["website", "webApp", "saas", "game", "three", "mobile"] as const satisfies readonly WhatKind[];
const whoValues = ["justMe", "users"] as const satisfies readonly WhoKind[];
const holdValues = ["nothing", "files", "records"] as const satisfies readonly HoldKind[];
const reachValues = ["page", "install"] as const satisfies readonly ReachKind[];
const toolIds = toolPresets.map((tool) => tool.id) as [ToolId, ...ToolId[]];

const AnswersSchema = z.object({
  what: z.enum(whatValues).optional(),
  who: z.enum(whoValues).optional(),
  hold: z.enum(holdValues).optional(),
  reach: z.enum(reachValues).optional(),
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

export const StoredSessionSchema = z.object({
  version: z.literal(storedSessionVersion),
  flow: FlowStateSchema,
  answers: AnswersSchema,
  design: DesignSchema,
  tools: ToolChoicesSchema,
  modelId: z.string(),
});

function isBlank(value: string | undefined): boolean {
  return value === undefined || value === "";
}

export function isFreshSession(session: Omit<StoredSession, "version">): boolean {
  const { flow, answers, design, tools, modelId } = session;
  if (flow.stage !== "asking" || flow.motion !== "live" || flow.mode !== "simple") return false;
  if (answers.what !== undefined || answers.who !== undefined || answers.hold !== undefined || answers.reach !== undefined) {
    return false;
  }
  if (design.settled.length > 0) return false;
  if (!isBlank(design.selected) || !isBlank(design.reading)) return false;
  if (Object.keys(design.places ?? {}).length > 0) return false;
  if ((design.pages ?? []).length > 0) return false;
  if (tools.picked.length > 0) return false;
  if (modelId !== "") return false;
  return true;
}

export function parseStoredSession(raw: string): StoredSession | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = StoredSessionSchema.safeParse(parsed);
    if (!result.success) return null;
    return result.data;
  } catch {
    return null;
  }
}

export function serializeStoredSession(session: Omit<StoredSession, "version">): string {
  const payload: StoredSession = { version: storedSessionVersion, ...session };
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

export function writeStoredSession(storage: SessionStorage, session: Omit<StoredSession, "version">): void {
  try {
    if (isFreshSession(session)) {
      storage.remove();
      return;
    }
    storage.set(serializeStoredSession(session));
  } catch {
    return;
  }
}

export function clearStoredSession(storage: SessionStorage): void {
  try {
    storage.remove();
  } catch {
    return;
  }
}
