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
  | { kind: "action"; surfaceId: string; name: string; context: Record<string, unknown> }
  | { kind: "route"; path: string; title?: string };

const encoder = new TextEncoder();
const MAX_ROUTE_LEN = 2048;
const MAX_TITLE_LEN = 120;

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export function previewMessageAllowed(event: MessageEvent, frame: Window | null | undefined): boolean {
  return Boolean(frame) && event.source === frame && event.origin === "null";
}

export function admitPreviewRoutePath(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_ROUTE_LEN || hasControlChars(trimmed)) return undefined;
  if (trimmed.toLowerCase() === "index") return undefined;
  if (trimmed.startsWith("//")) return undefined;
  if (trimmed.startsWith("#")) return trimmed;
  if (trimmed.startsWith("/")) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.href;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function stripThemeParam(address: string): string {
  const hashAt = address.indexOf("#");
  const hash = hashAt === -1 ? "" : address.slice(hashAt);
  const beforeHash = hashAt === -1 ? address : address.slice(0, hashAt);
  const queryAt = beforeHash.indexOf("?");
  if (queryAt === -1) return address;
  const base = beforeHash.slice(0, queryAt);
  const params = new URLSearchParams(beforeHash.slice(queryAt + 1));
  params.delete("theme");
  const rest = params.toString();
  return `${base}${rest ? `?${rest}` : ""}${hash}`;
}

export function resolvePreviewAddress(baseAddress: string, routePath: string): string {
  const cleanBase = stripThemeParam(baseAddress);
  if (routePath.startsWith("#")) {
    const hashAt = cleanBase.indexOf("#");
    const root = hashAt === -1 ? cleanBase : cleanBase.slice(0, hashAt);
    return `${root}${routePath}`;
  }
  return stripThemeParam(routePath);
}

export async function admitPreviewMessage(data: unknown): Promise<PreviewBridgeMessage | undefined> {
  const row = asRecord(data);
  if (!row || typeof row.type !== "string") return undefined;
  if (row.type === "PREVIEW_ROUTE") {
    const path = admitPreviewRoutePath(row.path ?? row.url);
    if (!path) return undefined;
    const rawTitle = typeof row.title === "string" ? row.title.trim() : "";
    const title = rawTitle && rawTitle.length <= MAX_TITLE_LEN && !hasControlChars(rawTitle) ? rawTitle : undefined;
    return title ? { kind: "route", path, title } : { kind: "route", path };
  }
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
