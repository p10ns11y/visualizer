import { SESSION_KEY, emptySnapshot, restoreSession, type Snapshot } from "@p10ns11y/sdk";

export type ThemeChoice = "system" | "light" | "dark";
export const [THEME_KEY, PROJECTS_KEY, CURRENT_KEY, SESSION_REV_KEY] = [
  "visualizer:theme",
  "visualizer:projects:v1",
  "visualizer:current:v1",
  "visualizer:session-rev:v1",
] as const;
const FRAMES = new Set(
  "Header Hero Section Navigation Content SaaS Metrics Table Game Three.js Mobile Website services storage deployment".split(
    " ",
  ),
);

export type Project = { id: string; title: string; type: string; done: boolean; updatedAt: number; snapshot: Snapshot };

export function loadTheme(): ThemeChoice {
  const v = localStorage.getItem(THEME_KEY);
  return v === "light" || v === "dark" || v === "system" ? v : "system";
}

export const resolvedAppearance = (): "light" | "dark" => {
  const f = document.documentElement.dataset.theme;
  if (f === "dark" || f === "light") return f;
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
};

export function applyTheme(theme: ThemeChoice) {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  document.documentElement.classList.toggle("dark", resolvedAppearance() === "dark");
}

const dropLeaked = (s: Snapshot): Snapshot => ({
  ...s,
  items: s.items.filter(
    (i) =>
      i.sheet !== "app" ||
      (!i.id.startsWith("tpl-") &&
        !(i.kind === "text" && !i.id.startsWith("ex-") && i.text !== undefined && FRAMES.has(i.text))),
  ),
});

export function loadSession(): Snapshot {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return emptySnapshot();
    const restored = restoreSession(JSON.parse(raw) as unknown);
    if (restored) return dropLeaked(restored);
  } catch {
    /* corrupt session */
  }
  sessionStorage.removeItem(SESSION_KEY);
  return emptySnapshot();
}

export function loadCurrentId(): string | undefined {
  try {
    return sessionStorage.getItem(CURRENT_KEY) ?? localStorage.getItem(CURRENT_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function saveCurrentId(id: string | undefined): void {
  try {
    if (id) {
      sessionStorage.setItem(CURRENT_KEY, id);
      localStorage.setItem(CURRENT_KEY, id);
    } else {
      sessionStorage.removeItem(CURRENT_KEY);
      localStorage.removeItem(CURRENT_KEY);
    }
  } catch {
    /* private mode */
  }
}

export function loadSessionRev(): number {
  try {
    return Number(sessionStorage.getItem(SESSION_REV_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function saveSessionRev(updatedAt: number): void {
  try {
    if (updatedAt > 0) sessionStorage.setItem(SESSION_REV_KEY, String(updatedAt));
    else sessionStorage.removeItem(SESSION_REV_KEY);
  } catch {
    /* private mode */
  }
}

export function loadBootState(): {
  state: Snapshot;
  projectId: string | undefined;
  projects: Project[];
  updatedAt: number;
} {
  const projects = loadProjects(localStorage);
  const projectId = loadCurrentId();
  const session = loadSession();
  const current = projectId ? projects.find((project) => project.id === projectId) : undefined;
  if (session.type) {
    const sessionRev = loadSessionRev();
    if (current && sessionRev > 0 && current.updatedAt > sessionRev) {
      return { state: current.snapshot, projectId, projects, updatedAt: current.updatedAt };
    }
    return { state: session, projectId, projects, updatedAt: sessionRev };
  }
  return {
    state: current?.snapshot ?? session,
    projectId: current ? projectId : undefined,
    projects,
    updatedAt: current?.updatedAt ?? 0,
  };
}

export const keeps = (s: Snapshot) => s.type !== undefined;
export function titleOf(s: Snapshot, fallback: string): string {
  const w = s.text.trim().replace(/\s+/g, " ");
  return !w ? fallback : w.length > 48 ? `${w.slice(0, 47)}…` : w;
}

export function loadProjects(storage: Pick<Storage, "getItem">): Project[] {
  try {
    const raw = JSON.parse(storage.getItem(PROJECTS_KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((e: Partial<Project>) => {
      const snapshot = restoreSession(e?.snapshot);
      return !snapshot || typeof e.id !== "string" || !keeps(snapshot)
        ? []
        : [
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

export const upsertProject = (
  list: Project[],
  id: string,
  snapshot: Snapshot,
  title: string,
  updatedAt: number,
): Project[] =>
  [
    { id, title, type: snapshot.type as string, done: snapshot.flow === "handedOff", updatedAt, snapshot },
    ...list.filter((p) => p.id !== id),
  ].slice(0, 40);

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
