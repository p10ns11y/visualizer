import { parse } from "@adaptate/core/result";
import { z } from "zod";
import { validateArchifyLiteSpec, type ArchifyLiteSpec } from "./archify-lite";
import { APP_TYPES } from "./catalog";
import { FolderSourceSchema } from "./folder-source";
import { commitBoard, viewPersisted } from "./machine";
import { emptySnapshot, type Snapshot } from "./types";

// One picture stays under ~2 MB once encoded; the whole board must fit in browser storage.
const BoardFileSchema = z.object({
  mimeType: z.string().regex(/^image\/(png|jpeg|gif|webp|svg\+xml)$/),
  dataURL: z.string().startsWith("data:image/").max(2_800_000),
});

export const SnapshotSchema = z.object({
  version: z.literal(1),
  files: z.record(z.string(), BoardFileSchema).default({}),
  text: z.string().max(4000),
  attachments: z.array(z.object({ name: z.string(), type: z.string(), size: z.number(), lost: z.boolean() })).max(10),
  type: z.enum(APP_TYPES).optional(),
  answers: z.object({
    who: z.object({ choice: z.string(), by: z.enum(["human", "agent", "predicted"]) }).optional(),
    hold: z.object({ choice: z.string(), by: z.enum(["human", "agent", "predicted"]) }).optional(),
    reach: z.object({ choice: z.string(), by: z.enum(["human", "agent", "predicted"]) }).optional(),
  }),
  words: z.object({
    who: z.string().optional(),
    hold: z.string().optional(),
    reach: z.string().optional(),
  }),
  decisions: z.array(
    z.object({
      card: z.string(),
      choice: z.string(),
      note: z.string().optional(),
      by: z.enum(["human", "agent", "predicted"]),
      seq: z.number(),
    }),
  ),
  suggestions: z.record(z.string(), z.object({ choice: z.string(), by: z.literal("agent") })),
  items: z.array(
    z.object({
      id: z.string(),
      sheet: z.string(),
      kind: z.enum(["note", "text", "shape", "arrow", "stroke", "frame", "image"]),
      shape: z.enum(["rectangle", "diamond", "ellipse"]).optional(),
      text: z.string().optional(),
      frame: z.string().optional(),
      file: z.string().optional(),
      x: z.number(),
      y: z.number(),
      w: z.number().optional(),
      h: z.number().optional(),
    }),
  ),
  activeSheet: z.string(),
  freehand: z.array(z.object({ id: z.string(), title: z.string() })),
  model: z.string(),
  flow: z.enum(["composing", "reviewing", "handedOff"]),
  assist: z.enum(["idle", "asking", "options"]),
  acp: z.enum(["idle", "connecting", "sending", "sent", "failed"]),
  log: z.array(z.object({ event: z.string(), seq: z.number() })),
  seq: z.number(),
  revision: z.number().default(0),
  exampleKey: z
    .string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/)
    .refine((value) => !value.includes(".."))
    .optional(),
  diagramSpecs: z.record(z.string(), z.unknown()).optional(),
  dataModels: z.unknown().optional(),
  folder: FolderSourceSchema.optional().catch(undefined),
  predicted: z.array(z.string()).optional(),
});

export function diagramSpecsOf(raw: unknown): Record<string, ArchifyLiteSpec> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, ArchifyLiteSpec> = {};
  for (const [sheet, spec] of Object.entries(raw as Record<string, unknown>)) {
    if (validateArchifyLiteSpec(spec).ok) out[sheet] = spec as ArchifyLiteSpec;
  }
  return out;
}

const UNSAFE_MODEL_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function isPlainModel(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function admitModelValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(admitModelValue);
  if (!isPlainModel(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (UNSAFE_MODEL_KEYS.has(key)) continue;
    out[key] = admitModelValue(entry);
  }
  return out;
}

export function dataModelOf(raw: unknown): Record<string, unknown> | undefined {
  if (!isPlainModel(raw)) return undefined;
  return admitModelValue(raw) as Record<string, unknown>;
}

export function dataModelsOf(raw: unknown): Record<string, Record<string, unknown>> {
  if (!isPlainModel(raw)) return {};
  const out: Record<string, Record<string, unknown>> = {};
  for (const [surfaceId, model] of Object.entries(raw)) {
    if (!surfaceId || UNSAFE_MODEL_KEYS.has(surfaceId)) continue;
    const admitted = dataModelOf(model);
    if (admitted) out[surfaceId] = admitted;
  }
  return out;
}

export const SESSION_KEY = "visualizer:state:v1";

export function restoreSession(raw: unknown): Snapshot | undefined {
  const parsed = parse(SnapshotSchema, raw);
  if (parsed.ok) {
    const value = parsed.value;
    const snapshot: Snapshot = {
      ...emptySnapshot(),
      ...value,
      attachments: value.attachments.map((file) => ({ ...file, lost: true })),
      diagramSpecs: diagramSpecsOf(value.diagramSpecs),
      dataModels: dataModelsOf(value.dataModels),
    };
    return commitBoard(snapshot, snapshot);
  }
  return viewPersisted(raw);
}
