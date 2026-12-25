import {
  admitAction,
  validateDataModelUpdate,
  validateSurface,
  validateSurfacePatch,
  type DataModelUpdate,
  type Surface,
  type SurfacePatch,
} from "@p10ns11y/sdk";

export type PreviewBridgeMessage =
  | { kind: "surface"; surface: Surface }
  | { kind: "patch"; patch: SurfacePatch }
  | { kind: "data"; update: DataModelUpdate }
  | { kind: "action"; surfaceId: string; name: string; context: Record<string, unknown> };

const encoder = new TextEncoder();

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export function previewMessageAllowed(event: MessageEvent, frame: Window | null | undefined): boolean {
  return Boolean(frame) && event.source === frame && event.origin === "null";
}

export async function admitPreviewMessage(data: unknown): Promise<PreviewBridgeMessage | undefined> {
  const row = asRecord(data);
  if (!row || typeof row.type !== "string") return undefined;
  if (row.type === "A2UI_SURFACE") {
    const res = validateSurface(row);
    return res.ok ? { kind: "surface", surface: res.surface } : undefined;
  }
  if (row.type === "A2UI_SURFACE_PATCH") {
    const res = validateSurfacePatch(row);
    return res.ok ? { kind: "patch", patch: res.patch } : undefined;
  }
  if (row.type === "A2UI_DATA_MODEL_UPDATE") {
    const res = validateDataModelUpdate(row);
    return res.ok ? { kind: "data", update: res.update } : undefined;
  }
  if (row.type === "A2UI_ACTION" || (typeof row.surfaceId === "string" && row.action)) {
    const bytes = encoder.encode(JSON.stringify({ surfaceId: row.surfaceId, action: row.action }));
    const admitted = await admitAction(bytes);
    if (!admitted.ok) return undefined;
    return {
      kind: "action",
      surfaceId: admitted.body.surfaceId,
      name: admitted.body.action.event.name,
      context: admitted.body.action.event.context ?? {},
    };
  }
  return undefined;
}
