import type { Surface } from "@p10ns11y/sdk";

export type DraftRecord = {
  surface: Surface;
  receivedAt: number;
  source: string;
};

type Listener = () => void;

const drafts = new Map<string, DraftRecord>();
const mounted = new Set<string>();
const discarded = new Set<string>();
const listeners = new Set<Listener>();
let snapshot: DraftRecord[] = [];
let canvasOwnerId: string | null = null;

function emit() {
  snapshot = [...drafts.values()];
  for (const listener of listeners) listener();
}

export function subscribeDrafts(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function listDrafts(): DraftRecord[] {
  return snapshot;
}

export function canvasDraftOwner(): string | null {
  return canvasOwnerId;
}

export function setCanvasDraftOwner(surfaceId: string | null): void {
  if (canvasOwnerId === surfaceId) return;
  canvasOwnerId = surfaceId;
  for (const listener of listeners) listener();
}

export function isMountedSurface(surfaceId: string): boolean {
  return mounted.has(surfaceId);
}

export function proposeDraft(surface: Surface, source = "agent"): void {
  if (mounted.has(surface.surfaceId) || discarded.has(surface.surfaceId)) return;
  drafts.set(surface.surfaceId, { surface, receivedAt: Date.now(), source });
  emit();
}

export function mountDraft(surfaceId: string): Surface | undefined {
  const draft = drafts.get(surfaceId);
  if (!draft) return undefined;
  drafts.delete(surfaceId);
  mounted.add(surfaceId);
  emit();
  return draft.surface;
}

export function discardDraft(surfaceId: string): boolean {
  const had = drafts.delete(surfaceId);
  discarded.add(surfaceId);
  if (had) emit();
  return had;
}

export function resetDraftsForTests(): void {
  drafts.clear();
  mounted.clear();
  discarded.clear();
  canvasOwnerId = null;
  emit();
}

export const BUILTIN_SURFACE_IDS: ReadonlySet<string> = new Set(["workflow", "decisions", "preview", "session"]);

export function isDraftCandidate(surfaceId: string): boolean {
  return surfaceId.length > 0 && !BUILTIN_SURFACE_IDS.has(surfaceId);
}
