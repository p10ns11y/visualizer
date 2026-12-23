import { parse } from "@adaptate/core/result";
import {
  validateDataModelUpdate,
  validateSurface,
  validateSurfacePatch,
  type DataModelUpdate,
  type Surface,
  type SurfacePatch,
} from "@p10ns11y/sdk";
import { z } from "zod";

export const APPROVAL_KINDS = ["read", "edit", "write", "command"] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

export const VERDICTS = ["allow", "reject", "ask"] as const;
export type Verdict = (typeof VERDICTS)[number];
export const LANES = ["rule", "si", "human"] as const;
export type Lane = (typeof LANES)[number];
export type Decision = { verdict: Verdict; lane: Lane; reason: string };

const id = z.string().min(1);

export const approvalRequestSchema = z.strictObject({
  type: z.literal("APPROVAL_REQUEST"),
  requestId: id,
  kind: z.enum(APPROVAL_KINDS),
  title: z.string().min(1),
  detail: z.string().default(""),
  acpKind: z.string().min(1).optional(),
});

export type ApprovalRequest = z.output<typeof approvalRequestSchema>;

const Wire = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("RUN_STARTED"), runId: id }),
  z.strictObject({ type: z.literal("TEXT_MESSAGE_START"), messageId: id }),
  z.strictObject({ type: z.literal("TEXT_MESSAGE_CONTENT"), messageId: id, delta: z.string() }),
  z.strictObject({ type: z.literal("TEXT_MESSAGE_END"), messageId: id }),
  z.strictObject({
    type: z.literal("TOOL_CALL_START"),
    toolCallId: id,
    title: z.string().min(1),
    kind: z.enum(APPROVAL_KINDS),
  }),
  z.strictObject({
    type: z.literal("TOOL_CALL_END"),
    toolCallId: id,
    status: z.enum(["done", "failed"]),
    title: z.string().min(1).optional(),
  }),
  approvalRequestSchema,
  z.strictObject({
    type: z.literal("APPROVAL_RESOLVED"),
    requestId: id,
    outcome: z.enum(["allowed", "declined", "cancelled"]),
  }),
  z.strictObject({
    type: z.literal("RUN_FINISHED"),
    runId: id,
    reason: z.enum(["done", "stopped", "exited", "failed"]),
  }),
  z.strictObject({ type: z.literal("RUN_ERROR"), message: z.string().min(1) }),
  z.strictObject({
    type: z.literal("PLAN_UPDATE"),
    entries: z
      .array(
        z.strictObject({
          content: z.string().min(1),
          status: z.enum(["pending", "in_progress", "completed", "failed", "cancelled"]),
          priority: z.enum(["high", "medium", "low"]).optional(),
        }),
      )
      .min(1),
  }),
  z.strictObject({ type: z.literal("ACP_DEBUG"), message: z.string().min(1) }),
  z.strictObject({
    type: z.literal("A2UI_SURFACE"),
    surfaceId: id,
    rootId: id,
    nodes: z.array(z.unknown()).min(1),
    dataModel: z.record(z.string(), z.unknown()).optional(),
  }),
  z.strictObject({
    type: z.literal("A2UI_SURFACE_PATCH"),
    surfaceId: id,
    rootId: id.optional(),
    nodes: z.array(z.unknown()).min(1).optional(),
    removeNodeIds: z.array(id).min(1).optional(),
    dataModel: z.record(z.string(), z.unknown()).optional(),
  }),
  z.strictObject({
    type: z.literal("A2UI_DATA_MODEL_UPDATE"),
    surfaceId: id,
    path: id.optional(),
    value: z.unknown().optional(),
    values: z.record(z.string(), z.unknown()).optional(),
    ops: z.array(z.unknown()).min(1).optional(),
  }),
]);

type WireEvent = z.output<typeof Wire>;
type Decided = { decision?: Decision };

export type AgUiEvent =
  | Exclude<
      WireEvent,
      {
        type:
          | "A2UI_SURFACE"
          | "A2UI_SURFACE_PATCH"
          | "A2UI_DATA_MODEL_UPDATE"
          | "APPROVAL_REQUEST"
          | "APPROVAL_RESOLVED";
      }
    >
  | (Extract<WireEvent, { type: "APPROVAL_REQUEST" }> & Decided)
  | (Extract<WireEvent, { type: "APPROVAL_RESOLVED" }> & Decided)
  | { type: "A2UI_SURFACE"; surface: Surface }
  | { type: "A2UI_SURFACE_PATCH"; patch: SurfacePatch }
  | { type: "A2UI_DATA_MODEL_UPDATE"; update: DataModelUpdate };

export type EventResult = { ok: true; event: AgUiEvent } | { ok: false; reason: string };

export function parseEvent(raw: unknown): EventResult {
  const wire = parse(Wire as never, raw);
  if (!wire.ok) return { ok: false, reason: "event does not match the AG-UI schema" };
  const event = wire.value as WireEvent;
  if (event.type === "A2UI_SURFACE") {
    const surface = validateSurface(raw);
    return surface.ok
      ? { ok: true, event: { type: "A2UI_SURFACE", surface: surface.surface } }
      : { ok: false, reason: surface.detail };
  }
  if (event.type === "A2UI_SURFACE_PATCH") {
    const patch = validateSurfacePatch(raw);
    return patch.ok
      ? { ok: true, event: { type: "A2UI_SURFACE_PATCH", patch: patch.patch } }
      : { ok: false, reason: patch.detail };
  }
  if (event.type === "A2UI_DATA_MODEL_UPDATE") {
    const update = validateDataModelUpdate(raw);
    return update.ok
      ? { ok: true, event: { type: "A2UI_DATA_MODEL_UPDATE", update: update.update } }
      : { ok: false, reason: update.detail };
  }
  return { ok: true, event };
}
