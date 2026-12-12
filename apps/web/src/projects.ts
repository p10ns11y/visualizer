import { restoreSession, type Snapshot } from "@p10ns11y/sdk";

export const PROJECTS_KEY = "visualizer:projects:v1";
export const CURRENT_KEY = "visualizer:current:v1";
const LIMIT = 40;

export type Project = { id: string; title: string; type: string; done: boolean; updatedAt: number; snapshot: Snapshot };

// A board is worth keeping once it has a type; until then it is only a prompt.
export function keeps(snapshot: Snapshot): boolean {
  return snapshot.type !== undefined;
}

export function titleOf(snapshot: Snapshot, fallback: string): string {
  const words = snapshot.text.trim().replace(/\s+/g, " ");
  if (!words) return fallback;
  return words.length > 48 ? `${words.slice(0, 47)}…` : words;
}

export function loadProjects(storage: Pick<Storage, "getItem">): Project[] {
  try {
    const raw = JSON.parse(storage.getItem(PROJECTS_KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((entry: Partial<Project>) => {
      const snapshot = restoreSession(entry?.snapshot);
      if (!snapshot || typeof entry.id !== "string" || !keeps(snapshot)) return [];
      return [{ id: entry.id, title: String(entry.title ?? ""), type: snapshot.type as string, done: snapshot.flow === "handedOff", updatedAt: Number(entry.updatedAt) || 0, snapshot }];
    });
  } catch {
    return [];
  }
}

// Newest first, one entry per id, at most LIMIT kept.
export function upsertProject(list: Project[], id: string, snapshot: Snapshot, title: string, now: number): Project[] {
  const entry: Project = { id, title, type: snapshot.type as string, done: snapshot.flow === "handedOff", updatedAt: now, snapshot };
  return [entry, ...list.filter((project) => project.id !== id)].slice(0, LIMIT);
}

export function removeProject(list: Project[], id: string): Project[] {
  return list.filter((project) => project.id !== id);
}

export function saveProjects(storage: Pick<Storage, "setItem">, list: Project[]): boolean {
  try {
    storage.setItem(PROJECTS_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function ago(then: number, now: number): string {
  const minutes = Math.floor((now - then) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}
