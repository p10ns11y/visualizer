import { restoreSession, type Snapshot } from "@p10ns11y/sdk";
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

export function resetStoreWriteQueueForTests(): void {
  inflightWrites = 0;
  writeFailed = false;
}

export async function runStoreWrite(actor: StoreActorLike, write: () => Promise<boolean>): Promise<boolean> {
  const phase = actor.getSnapshot().value;
  if (phase === "offline" || phase === "loading") return false;
  inflightWrites += 1;
  actor.send({ type: "SAVE" });
  const ok = await write();
  if (!ok) writeFailed = true;
  inflightWrites -= 1;
  if (actor.getSnapshot().value === "offline") return ok;
  if (inflightWrites === 0) {
    actor.send({ type: writeFailed ? "SAVE_FAILED" : "SAVED" });
    writeFailed = false;
  }
  return ok;
}
