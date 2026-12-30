import {
  admitHandoffBundle,
  admitHandoffChange,
  restoreSession,
  type HandoffBundle,
  type HandoffChangeRecord,
  type Snapshot,
} from "@p10ns11y/sdk";
import { shouldRefuseProjectWrite } from "@/lib/boardPersistence";
import type { Project } from "@/lib/storage";

export type WorkspacePayload = {
  currentId: string | null;
  snapshot: Snapshot | null;
  updatedAt: number;
  projects: Project[];
};

export type StoreActorLike = {
  getSnapshot: () => { value: unknown };
  send: (event: { type: "SAVE" } | { type: "SAVED" } | { type: "SAVE_FAILED" }) => void;
};

const TIMEOUT_MS = 1_200;

let allowNetwork = import.meta.env.MODE !== "test";

export function setWorkspaceStoreNetworkForTests(enabled: boolean): void {
  allowNetwork = enabled;
}

export function workspaceNetworkEnabled(): boolean {
  return allowNetwork;
}

async function request(path: string, init?: RequestInit): Promise<Response | undefined> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(path, { ...init, signal: controller.signal });
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

function asProject(raw: unknown): Project | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const row = raw as Partial<Project>;
  const snapshot = restoreSession(row.snapshot);
  if (!snapshot?.type || typeof row.id !== "string") return undefined;
  return {
    id: row.id,
    title: String(row.title ?? ""),
    type: snapshot.type,
    done: snapshot.flow === "handedOff",
    updatedAt: Number(row.updatedAt) || 0,
    snapshot,
  };
}

export async function loadWorkspace(): Promise<WorkspacePayload | undefined> {
  if (!allowNetwork) return undefined;
  const reply = await request("/runner/workspace");
  if (!reply?.ok) return undefined;
  try {
    const body = (await reply.json()) as {
      currentId?: unknown;
      snapshot?: unknown;
      updatedAt?: unknown;
      projects?: unknown;
    };
    const snapshot = body.snapshot == null ? null : (restoreSession(body.snapshot) ?? null);
    const projects = Array.isArray(body.projects) ? body.projects.flatMap((row) => asProject(row) ?? []) : [];
    return {
      currentId: typeof body.currentId === "string" ? body.currentId : null,
      snapshot,
      updatedAt: Number(body.updatedAt) || 0,
      projects,
    };
  } catch {
    return undefined;
  }
}

export async function saveWorkspaceSession(currentId: string | null, snapshot: Snapshot): Promise<boolean> {
  if (!allowNetwork) return false;
  const reply = await request("/runner/workspace/session", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ currentId, snapshot: snapshot.type ? snapshot : null }),
  });
  return Boolean(reply?.ok);
}

export async function saveWorkspaceProject(project: Project): Promise<boolean> {
  if (!allowNetwork) return false;
  const reply = await request("/runner/workspace/project", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(project),
  });
  return Boolean(reply?.ok);
}

export async function saveWorkspaceProjectIfCurrent(
  project: Project,
  knownUpdatedAt: number,
  forgotten: ReadonlySet<string>,
): Promise<{ ok: boolean; adopted?: Project; skipped?: boolean }> {
  if (forgotten.has(project.id)) return { ok: true, skipped: true };
  const disk = await loadWorkspace();
  const current = disk?.projects.find((row) => row.id === project.id);
  if (
    shouldRefuseProjectWrite({
      id: project.id,
      forgotten,
      diskUpdatedAt: current?.updatedAt,
      knownUpdatedAt,
    })
  ) {
    return current ? { ok: true, adopted: current, skipped: true } : { ok: true, skipped: true };
  }
  return { ok: await saveWorkspaceProject(project) };
}

export async function forgetWorkspaceProject(id: string): Promise<boolean> {
  if (!allowNetwork) return false;
  const reply = await request("/runner/workspace/forget", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id }),
  });
  return Boolean(reply?.ok);
}

export function projectNeedsDiskWrite(existing: Project | undefined, snapshot: Snapshot): boolean {
  return !existing || existing.snapshot !== snapshot;
}

let inflightWrites = 0;
let writeFailed = false;
let minSavingMs = import.meta.env.MODE === "test" ? 0 : 300;

export function resetStoreWriteQueueForTests(): void {
  inflightWrites = 0;
  writeFailed = false;
}

export function setMinSavingMsForTests(ms: number): void {
  minSavingMs = ms;
}

export async function runSessionWrite(write: () => Promise<boolean>): Promise<boolean> {
  return write();
}

export async function runStoreWrite(actor: StoreActorLike, write: () => Promise<boolean>): Promise<boolean> {
  const phase = actor.getSnapshot().value;
  if (phase === "offline" || phase === "loading") return false;
  inflightWrites += 1;
  actor.send({ type: "SAVE" });
  const started = Date.now();
  const ok = await write();
  const remain = minSavingMs - (Date.now() - started);
  if (remain > 0) await new Promise((resolve) => setTimeout(resolve, remain));
  if (!ok) writeFailed = true;
  inflightWrites -= 1;
  if (actor.getSnapshot().value === "offline") return ok;
  if (inflightWrites === 0) {
    actor.send({ type: writeFailed ? "SAVE_FAILED" : "SAVED" });
    writeFailed = false;
  }
  return ok;
}

// VIS-10: the staged-handoff slot. "Start in agent" writes the bundle here; the Local agent panel reads it,
// delivers it in full once, then sends change records. It survives a reload so the drawer finds it again.

export const STAGED_HANDOFF_KEY = "visualizer.stagedHandoff.v1";
const STAGED_CHANGE_LIMIT = 20;

export type StagedHandoff = {
  phase: "staged" | "detached" | "delivered";
  bundle: HandoffBundle;
  delivered?: HandoffBundle;
  revision: number;
  changes: HandoffChangeRecord[];
};

/** Admits a stored slot only when every bundle and change record in it is intact. */
export function admitStagedHandoff(raw: unknown): StagedHandoff | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Partial<Record<keyof StagedHandoff, unknown>>;
  const bundle = admitHandoffBundle(row.bundle);
  const delivered = row.delivered === undefined ? undefined : admitHandoffBundle(row.delivered);
  const phase = row.phase;
  if (!bundle || (phase !== "staged" && phase !== "detached" && phase !== "delivered")) return null;
  if (phase === "delivered" && !delivered) return null;
  const revision = Number(row.revision);
  const changes = Array.isArray(row.changes) ? row.changes.flatMap((c) => admitHandoffChange(c) ?? []) : [];
  return {
    phase,
    bundle,
    ...(delivered ? { delivered } : {}),
    revision: Number.isInteger(revision) && revision >= 0 ? revision : 0,
    changes: changes.slice(-STAGED_CHANGE_LIMIT),
  };
}

let staged: StagedHandoff | null | undefined;
const stagedListeners = new Set<() => void>();

export function readStagedHandoff(): StagedHandoff | null {
  if (staged !== undefined) return staged;
  try {
    const text = globalThis.localStorage?.getItem(STAGED_HANDOFF_KEY);
    staged = text ? admitStagedHandoff(JSON.parse(text) as unknown) : null;
  } catch {
    staged = null;
  }
  return staged;
}

export function writeStagedHandoff(next: StagedHandoff | null): void {
  staged = next ? { ...next, changes: next.changes.slice(-STAGED_CHANGE_LIMIT) } : null;
  try {
    if (staged) globalThis.localStorage?.setItem(STAGED_HANDOFF_KEY, JSON.stringify(staged));
    else globalThis.localStorage?.removeItem(STAGED_HANDOFF_KEY);
  } catch {
    // A full or blocked storage keeps the slot in memory for this tab.
  }
  for (const listener of stagedListeners) listener();
}

export function subscribeStagedHandoff(listener: () => void): () => void {
  stagedListeners.add(listener);
  return () => stagedListeners.delete(listener);
}

export function forgetStagedHandoffForTests(): void {
  staged = undefined;
  stagedListeners.clear();
}
