import { SESSION_KEY, emptySnapshot, restoreSession, type Snapshot } from "@p10ns11y/sdk";

export type ThemeChoice = "system" | "light" | "dark";
export const THEME_KEY = "visualizer:theme";
export const PROJECTS_KEY = "visualizer:projects:v1";
export const CURRENT_KEY = "visualizer:current:v1";
const LIMIT = 40;
const FRAME_LABELS = new Set(
  "Header Hero Section Navigation Content SaaS Metrics Table Game Three.js Mobile Website services storage deployment".split(
    " ",
  ),
);

export type Project = { id: string; title: string; type: string; done: boolean; updatedAt: number; snapshot: Snapshot };

export function loadTheme(): ThemeChoice {
  const stored = localStorage.getItem(THEME_KEY);
  return stored === "light" || stored === "dark" || stored === "system" ? stored : "system";
}

export function resolvedAppearance(): "light" | "dark" {
  const forced = document.documentElement.dataset.theme;
  if (forced === "dark" || forced === "light") return forced;
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function applyTheme(theme: ThemeChoice) {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  document.documentElement.classList.toggle("dark", resolvedAppearance() === "dark");
}

function dropLeakedFrames(state: Snapshot): Snapshot {
  return {
    ...state,
    items: state.items.filter(
      (i) =>
        i.sheet !== "app" ||
        (!i.id.startsWith("tpl-") &&
          !(i.kind === "text" && !i.id.startsWith("ex-") && i.text !== undefined && FRAME_LABELS.has(i.text))),
    ),
  };
}

export function loadSession(): Snapshot {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return emptySnapshot();
    const restored = restoreSession(JSON.parse(raw) as unknown);
    if (restored) return dropLeakedFrames(restored);
  } catch {
    // ignore corrupt session storage
  }
  sessionStorage.removeItem(SESSION_KEY);
  return emptySnapshot();
}

export const keeps = (snapshot: Snapshot) => snapshot.type !== undefined;

export function titleOf(snapshot: Snapshot, fallback: string): string {
  const words = snapshot.text.trim().replace(/\s+/g, " ");
  if (!words) return fallback;
  return words.length > 48 ? `${words.slice(0, 47)}…` : words;
}

export function loadProjects(storage: Pick<Storage, "getItem">): Project[] {
  try {
    const raw = JSON.parse(storage.getItem(PROJECTS_KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((e: Partial<Project>) => {
      const snapshot = restoreSession(e?.snapshot);
      if (!snapshot || typeof e.id !== "string" || !keeps(snapshot)) return [];
      return [
        {
          id: e.id,
          title: String(e.title ?? ""),
          type: snapshot.type as string,
          done: snapshot.flow === "handedOff",
          updatedAt: Number(e.updatedAt) || 0,
          snapshot,
        },
      ];
    });
  } catch {
    return [];
  }
}

export function upsertProject(list: Project[], id: string, snapshot: Snapshot, title: string, now: number): Project[] {
  const entry: Project = {
    id,
    title,
    type: snapshot.type as string,
    done: snapshot.flow === "handedOff",
    updatedAt: now,
    snapshot,
  };
  return [entry, ...list.filter((p) => p.id !== id)].slice(0, LIMIT);
}

export const removeProject = (list: Project[], id: string) => list.filter((p) => p.id !== id);

export function saveProjects(storage: Pick<Storage, "setItem">, list: Project[]): boolean {
  try {
    storage.setItem(PROJECTS_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function ago(then: number, now: number): string {
  const m = Math.floor((now - then) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}
