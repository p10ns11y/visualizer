import type { ArchifyEdge, ArchifyLiteSpec, ArchifyNode, ArchifyRole } from "./archify-lite";
import type { AppType } from "./catalog";
import {
  FOLDER_LIBRARY_MAX,
  FOLDER_LIBRARY_NAME_MAX,
  type FolderInspection,
  type FolderSource,
  type PreviewScript,
} from "./folder-source";
import { restoreSession } from "./session";
import { emptySnapshot, type Snapshot } from "./types";

// Open folder (#203): pure inference over a runner folder inspection.

export type DesignLibrary = { id: string; label: string; packages: readonly string[] };

/** Design-system libraries the Design choice screen lists, matched against package.json dependencies. */
export const DESIGN_LIBRARIES: readonly DesignLibrary[] = [
  { id: "ui-sdk", label: "ui-sdk", packages: ["@ui-sdk/react", "@ui-sdk/core"] },
  { id: "shadcn", label: "shadcn/ui", packages: ["class-variance-authority", "@radix-ui/react-slot"] },
  { id: "mui", label: "Material UI", packages: ["@mui/material"] },
  { id: "chakra", label: "Chakra UI", packages: ["@chakra-ui/react"] },
  { id: "mantine", label: "Mantine", packages: ["@mantine/core"] },
  { id: "antd", label: "Ant Design", packages: ["antd"] },
  { id: "tailwind", label: "Tailwind CSS", packages: ["tailwindcss", "@tailwindcss/vite"] },
  { id: "bootstrap", label: "Bootstrap", packages: ["bootstrap", "react-bootstrap"] },
];

/** Libraries whose packages appear in the dependency list, as display labels, in catalog order. */
export function detectLibraries(dependencies: readonly string[]): string[] {
  const deps = new Set(dependencies);
  return DESIGN_LIBRARIES.filter((lib) => lib.packages.some((name) => deps.has(name))).map((lib) => lib.label);
}

/** Add a library name typed by the person: trimmed, bounded, de-duplicated case-insensitively. */
export function addLibrary(libraries: readonly string[], raw: string): string[] {
  const name = raw.replace(/\s+/g, " ").trim().slice(0, FOLDER_LIBRARY_NAME_MAX);
  if (!name) return [...libraries];
  if (libraries.some((lib) => lib.toLowerCase() === name.toLowerCase())) return [...libraries];
  if (libraries.length >= FOLDER_LIBRARY_MAX) return [...libraries];
  return [...libraries, name];
}

/** Pick the explicit Preview script: `dev` first, then `start`. Never anything else. */
export function pickPreviewScript(scripts: unknown): PreviewScript | null {
  if (!scripts || typeof scripts !== "object" || Array.isArray(scripts)) return null;
  const table = scripts as Record<string, unknown>;
  for (const name of ["dev", "start"] as const) {
    const value = table[name];
    if (typeof value === "string" && value.trim().length > 0) return name;
  }
  return null;
}

const FIGMA_URL = /^https:\/\/(?:www\.)?figma\.com\/(?:file|design|proto|board)\/[A-Za-z0-9]{6,}(?:[/?#][^\s]*)?$/;

export function isFigmaUrl(value: unknown): value is string {
  return typeof value === "string" && value.length <= 400 && FIGMA_URL.test(value.trim());
}

const LOOPBACK_URL = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):(\d{2,5})(?:\/[^\s]*)?$/;

/** A dev-server URL Visualizer may frame: http on loopback with a port, nothing else. */
export function isLoopbackPreviewUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = LOOPBACK_URL.exec(value);
  if (!match) return false;
  const port = Number(match[1]);
  return port >= 1 && port <= 65_535;
}

const FRONTENDS: readonly [string, string][] = [
  ["next", "Next.js"],
  ["nuxt", "Nuxt"],
  ["@remix-run/react", "Remix"],
  ["astro", "Astro"],
  ["@angular/core", "Angular"],
  ["svelte", "Svelte"],
  ["solid-js", "Solid"],
  ["vue", "Vue"],
  ["react", "React"],
];
const MOBILE = ["react-native", "expo", "@capacitor/core"];
const GAME = ["phaser", "pixi.js", "kaboom", "excalibur"];
const THREE = ["three", "@react-three/fiber", "babylonjs", "@babylonjs/core"];
const SERVERS: readonly [string, string][] = [
  ["@nestjs/core", "NestJS"],
  ["fastify", "Fastify"],
  ["express", "Express"],
  ["hono", "Hono"],
  ["koa", "Koa"],
];
const DATABASES: readonly [string, string][] = [
  ["@prisma/client", "Prisma"],
  ["prisma", "Prisma"],
  ["drizzle-orm", "Drizzle"],
  ["mongoose", "MongoDB"],
  ["pg", "Postgres"],
  ["mysql2", "MySQL"],
  ["better-sqlite3", "SQLite"],
  ["sqlite3", "SQLite"],
  ["ioredis", "Redis"],
  ["redis", "Redis"],
];
const EXTERNALS: readonly [string, string][] = [
  ["stripe", "Stripe"],
  ["@supabase/supabase-js", "Supabase"],
  ["firebase", "Firebase"],
  ["@anthropic-ai/sdk", "Model API"],
  ["openai", "Model API"],
  ["@auth/core", "Auth"],
  ["next-auth", "Auth"],
];
const SERVER_DIRS = new Set(["server", "api", "backend", "functions"]);
const UI_DIRS = new Set(["src", "app", "pages", "components", "public", "web", "frontend"]);

function firstHit(deps: Set<string>, table: readonly [string, string][]): string | undefined {
  return table.find(([name]) => deps.has(name))?.[1];
}

export function inferAppType(inspection: Pick<FolderInspection, "dependencies" | "topDirs">): AppType {
  const deps = new Set(inspection.dependencies);
  if (MOBILE.some((name) => deps.has(name))) return "mobile";
  if (THREE.some((name) => deps.has(name))) return "three";
  if (GAME.some((name) => deps.has(name))) return "game";
  const hasUi = Boolean(firstHit(deps, FRONTENDS));
  const hasServer = Boolean(firstHit(deps, SERVERS)) || inspection.topDirs.some((dir) => SERVER_DIRS.has(dir));
  const hasDb = Boolean(firstHit(deps, DATABASES));
  if (hasUi && hasServer && hasDb) return "saas";
  if (hasUi || hasServer) return "webApp";
  return "website";
}

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`;
}

/**
 * Infer a simplified Archify-Lite architecture from package.json dependencies and top-level folders.
 * Bounded by construction: at most 8 nodes from fixed labels, so it always fits ARCHIFY_LITE_MAX_BYTES.
 */
export function inferArchitecture(
  inspection: Pick<FolderInspection, "name" | "dependencies" | "topDirs">,
): ArchifyLiteSpec {
  const deps = new Set(inspection.dependencies);
  const dirs = new Set(inspection.topDirs);
  const nodes: ArchifyNode[] = [];
  const edges: ArchifyEdge[] = [];
  const pkg = { path: "package.json" };
  const add = (id: string, label: string, role: ArchifyRole, sublabel: string, cite = pkg) =>
    nodes.push({ id, label, role, sublabel, cite });
  const link = (from: string, to: string, label: string) => {
    if (!nodes.some((n) => n.id === from) || !nodes.some((n) => n.id === to)) return;
    edges.push({ id: `e-${from}-${to}`, from, to, label, kind: "normal" });
  };

  const ui = firstHit(deps, FRONTENDS);
  const uiDir = [...UI_DIRS].find((dir) => dirs.has(dir));
  const mobile = MOBILE.find((name) => deps.has(name));
  if (mobile) add("mobile", "Mobile app", "frontend", mobile);
  if (ui) add("ui", `${ui} UI`, "frontend", "Client");
  else if (uiDir && !mobile) add("ui", "Client", "frontend", `${uiDir}/`, { path: `${uiDir}/` });

  const server = firstHit(deps, SERVERS);
  const serverDir = [...SERVER_DIRS].find((dir) => dirs.has(dir));
  if (server) add("api", `${server} API`, "backend", "Server");
  else if (serverDir) add("api", "Server", "backend", `${serverDir}/`, { path: `${serverDir}/` });
  else if (deps.has("next")) add("api", "Route handlers", "backend", "Next.js");

  const db = firstHit(deps, DATABASES);
  if (db) add("db", db, "database", "Data");

  const seen = new Set<string>();
  for (const [name, label] of EXTERNALS) {
    if (!deps.has(name) || seen.has(label) || seen.size >= 3) continue;
    seen.add(label);
    add(`ext-${seen.size}`, label, "external", name);
  }

  if (nodes.length === 0) {
    add("code", clip(inspection.name, 32) || "Codebase", "backend", "No framework detected", { path: "." });
  }

  const client = nodes.some((n) => n.id === "ui") ? "ui" : "mobile";
  link("mobile", "api", "HTTP");
  link("ui", "api", "HTTP");
  link("api", "db", "Query");
  if (!nodes.some((n) => n.id === "api")) link(client, "db", "Query");
  const caller = nodes.some((n) => n.id === "api") ? "api" : client;
  for (const node of nodes) if (node.role === "external") link(caller, node.id, "Calls");

  const sorted = [...inspection.dependencies].sort().join(",");
  return {
    version: 1,
    id: `folder-${fnv1a(`${inspection.name}:${sorted}:${[...dirs].sort().join(",")}`)}`,
    title: clip(`${inspection.name} architecture`, 60),
    type: "architecture",
    preset: "editorial",
    nodes,
    edges,
  };
}

/** The board-facing folder record. Starts the Design choice only for a codebase without design files. */
export function folderSourceOf(inspection: FolderInspection, previous?: FolderSource): FolderSource {
  const detected = detectLibraries(inspection.dependencies);
  const libraries = (previous?.libraries ?? []).reduce(addLibrary, detected);
  const design =
    inspection.elyxFiles.length > 0
      ? "elyx"
      : previous && previous.design !== "elyx"
        ? previous.design
        : inspection.kind === "codebase"
          ? "pending"
          : "none";
  return {
    name: inspection.name,
    kind: inspection.kind,
    elyx: inspection.elyxFiles.length,
    preview: inspection.preview,
    detected,
    libraries,
    design,
    ...(previous?.library ? { library: previous.library } : {}),
    ...(previous?.figmaUrl ? { figmaUrl: previous.figmaUrl } : {}),
  };
}

/** Build the board for an opened folder: Visualizer metadata first, inference for everything else. */
export function snapshotFromFolder(inspection: FolderInspection): Snapshot {
  const saved = inspection.visualizer?.snapshot ? restoreSession(inspection.visualizer.snapshot) : undefined;
  const base = saved ?? emptySnapshot();
  const type = base.type ?? inferAppType(inspection);
  const system = base.diagramSpecs?.system ?? inferArchitecture(inspection);
  return {
    ...base,
    type,
    text: base.text || `Existing project: ${clip(inspection.name, 60)}`,
    activeSheet: "app",
    diagramSpecs: { ...base.diagramSpecs, system },
    folder: folderSourceOf(inspection),
  };
}

/** Calm next-step hints for an opened folder, shown instead of forcing a blank start flow. */
export function folderHints(source: FolderSource, visualizerHasBoard = true): string[] {
  const hints: string[] = [];
  if (source.kind === "empty")
    hints.push("This folder is empty. Describe the app in the dock, or add files and Rescan.");
  if (source.kind === "visualizer" && !visualizerHasBoard)
    hints.push("Visualizer metadata found without a saved board. Answer Questions to fill it in.");
  if (!source.preview)
    hints.push("No Preview yet. Add a dev or start script to package.json, then Rescan to start it here.");
  return hints;
}
