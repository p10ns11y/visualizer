import { decisionIds, type Design } from "../ask/gaps.js";
import { type Answers } from "../ask/questions.js";
import { FlowStateSchema, type FlowState } from "../flow/schema.js";
import { toolPresets, type ToolChoices, type ToolId } from "../tools/presets.js";
import { createSessionStorage, type ValueStorage } from "@ui-sdk/core";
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
  // get / set / remove only. Do not call subscribe. sessionStorage survives
  // a reload in this tab and is dropped when the tab closes, so a second
  // tab starts empty and cannot overwrite this one.
  const store = createSessionStorage(storedSessionKey);
  return { get: store.get, set: store.set, remove: store.remove, available: store.available };
}

const toolIds = toolPresets.map((tool) => tool.id) as [ToolId, ...ToolId[]];

const AnswersSchema = z.object({
  what: z.string().optional(),
  who: z.string().optional(),
  hold: z.string().optional(),
  reach: z.string().optional(),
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
    // set() returns false on quota or a blocked write; it does not throw.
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
