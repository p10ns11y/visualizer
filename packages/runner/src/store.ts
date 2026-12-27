import { randomUUID } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { parse } from "@adaptate/core/result";
import { restoreSession, type Snapshot } from "@p10ns11y/sdk";
import { z } from "zod";
import { legacyDataDir, resolveDataDir } from "./history";
import { createSandboxBoundary, type SandboxBoundary } from "./sandboxBoundary";

export const STORE_VERSION = 1;
const PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const EXAMPLE_KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;

export type StoreProject = {
  id: string;
  title: string;
  type: string;
  done: boolean;
  updatedAt: number;
  snapshot: Snapshot;
};

export type StoreExample = {
  key: string;
  name: string;
  type: string;
  idea: string;
};

export type WorkspaceRecord = {
  version: number;
  root: string;
  currentId: string | null;
  snapshot: Snapshot | null;
  updatedAt: number;
  projects: StoreProject[];
  examples: StoreExample[];
};

export type StoreOptions = {
  dataDir?: string;
  env?: NodeJS.ProcessEnv;
  home?: string;
  platform?: NodeJS.Platform;
  examplesPath?: string;
  appsPath?: string;
};

const projectIdSchema = z.string().regex(PROJECT_ID);
export const projectWriteSchema = z.object({
  id: projectIdSchema,
  title: z.string(),
  updatedAt: z.number().finite(),
  snapshot: z.unknown(),
  type: z.string().optional(),
  done: z.boolean().optional(),
});
export const sessionWriteSchema = z.object({
  currentId: projectIdSchema.nullable().optional(),
  snapshot: z.unknown().nullable().optional(),
  updatedAt: z.number().finite().optional(),
});
export const forgetSchema = z.object({
  id: projectIdSchema,
});

export type ProjectWrite = z.output<typeof projectWriteSchema>;
export type SessionWrite = z.output<typeof sessionWriteSchema>;
export type ForgetWrite = z.output<typeof forgetSchema>;

function admit<T>(schema: z.ZodType<T>, raw: unknown): T | undefined {
  const parsed = parse(schema as never, raw);
  return parsed.ok ? (parsed.value as T) : undefined;
}

export function admitProjectWrite(raw: unknown): ProjectWrite | undefined {
  const admitted = admit(projectWriteSchema, raw);
  if (!admitted || !isProjectId(admitted.id)) return undefined;
  return admitted;
}

export function admitSessionWrite(raw: unknown): SessionWrite | undefined {
  const admitted = admit(sessionWriteSchema, raw);
  if (!admitted) return undefined;
  if (admitted.currentId != null && !isProjectId(admitted.currentId)) return undefined;
  return admitted;
}

export function admitForget(raw: unknown): ForgetWrite | undefined {
  const admitted = admit(forgetSchema, raw);
  if (!admitted || !isProjectId(admitted.id)) return undefined;
  return admitted;
}

export type SessionFile = {
  version: number;
  currentId: string | null;
  snapshot: unknown;
  updatedAt: number;
};

type ManifestFile = {
  version: number;
  initializedAt: string;
  examplesSeededAt?: string;
};

function storeRoot(options: StoreOptions = {}): string {
  return (
    options.dataDir ?? resolveDataDir(options.env ?? process.env, options.platform ?? process.platform, options.home)
  );
}

function containedIn(boundary: SandboxBoundary, ...parts: string[]): string | undefined {
  if (
    parts.some(
      (part) => !part || part.includes("\0") || part.includes("..") || part.includes("/") || part.includes("\\"),
    )
  ) {
    return undefined;
  }
  const checked = boundary.checkPath(parts.join("/"), { origin: "store.path" });
  return checked.ok ? checked.resolvedPath : undefined;
}

function containedPath(rootDir: string, ...parts: string[]): string | undefined {
  try {
    return containedIn(createSandboxBoundary(rootDir, { origin: "store.path" }), ...parts);
  } catch {
    return undefined;
  }
}

function examplesDir(options: StoreOptions = {}): string {
  return join(storeRoot(options), "examples");
}

function projectsDir(options: StoreOptions = {}): string {
  return join(storeRoot(options), "projects");
}

function atomicWrite(file: string, body: string): void {
  mkdirSync(dirname(file), { recursive: true });
  if (existsSync(file)) {
    try {
      if (readFileSync(file, "utf8") === body) return;
    } catch {
      /* rewrite when the current file cannot be read */
    }
  }
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  writeFileSync(tmp, body);
  renameSync(tmp, file);
}

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, "utf8")) as unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasDotSegment(value: string): boolean {
  return value.startsWith(".") || value.includes("..") || value.includes("/") || value.includes("\\");
}

export function isProjectId(value: unknown): value is string {
  return typeof value === "string" && PROJECT_ID.test(value) && !hasDotSegment(value);
}

function examplesFromCatalog(raw: unknown): StoreExample[] {
  if (!isRecord(raw) || !Array.isArray(raw.worked)) return [];
  return raw.worked.flatMap((row) => {
    if (!isRecord(row)) return [];
    const key = typeof row.key === "string" ? row.key : "";
    const name = typeof row.name === "string" ? row.name : "";
    const type = typeof row.type === "string" ? row.type : "";
    const idea = typeof row.idea === "string" ? row.idea : "";
    if (!isExampleKey(key) || !name || !type || !idea) return [];
    return [{ key, name, type, idea }];
  });
}

export function isExampleKey(value: unknown): value is string {
  return typeof value === "string" && EXAMPLE_KEY.test(value) && !hasDotSegment(value);
}

function seedExampleApps(root: string, examples: StoreExample[], appsPath: string | undefined): void {
  if (!appsPath) return;
  const sourceBoundary = createSandboxBoundary(appsPath, { origin: "store.seedExampleApps" });
  const destBoundary = createSandboxBoundary(join(root, "examples"), { origin: "store.seedExampleApps" });
  for (const example of examples) {
    if (!isExampleKey(example.key)) continue;
    const source = containedIn(sourceBoundary, example.key, "index.html");
    if (!source || !existsSync(source)) continue;
    const dest = containedIn(destBoundary, example.key, "index.html");
    if (!dest) continue;
    const html = readFileSync(source, "utf8");
    atomicWrite(dest, html.endsWith("\n") ? html : `${html}\n`);
  }
}

function seedExamples(root: string, examplesPath: string | undefined, appsPath: string | undefined): StoreExample[] {
  const destRoot = join(root, "examples");
  const catalogFile = containedPath(destRoot, "catalog.json");
  if (!catalogFile) return [];
  if (examplesPath && existsSync(examplesPath)) {
    const catalog = readFileSync(examplesPath, "utf8");
    atomicWrite(catalogFile, catalog.endsWith("\n") ? catalog : `${catalog}\n`);
    let parsed: unknown;
    try {
      parsed = JSON.parse(catalog) as unknown;
    } catch {
      return [];
    }
    const examples = examplesFromCatalog(parsed);
    const worked = isRecord(parsed) && Array.isArray(parsed.worked) ? parsed.worked : [];
    for (const example of examples) {
      const raw = worked.find((row) => isRecord(row) && row.key === example.key);
      const dest = containedPath(destRoot, `${example.key}.json`);
      if (raw && dest) atomicWrite(dest, `${JSON.stringify(raw, null, 2)}\n`);
    }
    const indexFile = containedPath(destRoot, "index.json");
    if (indexFile) {
      atomicWrite(indexFile, `${JSON.stringify({ version: STORE_VERSION, examples }, null, 2)}\n`);
    }
    seedExampleApps(root, examples, appsPath);
    return examples;
  }
  if (!existsSync(catalogFile)) return [];
  try {
    const examples = examplesFromCatalog(readJson(catalogFile));
    seedExampleApps(root, examples, appsPath);
    return examples;
  } catch {
    return [];
  }
}

export function exampleAppFile(key: string, options: StoreOptions = {}): string | undefined {
  if (!isExampleKey(key)) return undefined;
  const file = containedPath(examplesDir(options), key, "index.html");
  return file && existsSync(file) ? file : undefined;
}

function historyHasMonths(dir: string): boolean {
  if (!existsSync(dir)) return false;
  try {
    return readdirSync(dir).some((name) => name.endsWith(".jsonl"));
  } catch {
    return false;
  }
}

function migrateLegacyHistory(root: string, options: StoreOptions): void {
  if (options.dataDir) return;
  const historyDir = join(root, "history");
  if (historyHasMonths(historyDir)) return;
  const env = options.env ?? process.env;
  if (env.VISUALIZER_DATA_DIR) return;
  const legacy = join(legacyDataDir(env, options.platform ?? process.platform, options.home ?? homedir()), "history");
  if (!historyHasMonths(legacy)) return;
  mkdirSync(historyDir, { recursive: true });
  for (const name of readdirSync(legacy)) {
    if (!name.endsWith(".jsonl")) continue;
    const dest = join(historyDir, name);
    if (!existsSync(dest)) copyFileSync(join(legacy, name), dest);
  }
}

function readManifest(manifestFile: string): ManifestFile | undefined {
  if (!existsSync(manifestFile)) return undefined;
  try {
    const raw = readJson(manifestFile);
    if (!isRecord(raw)) return undefined;
    return {
      version: typeof raw.version === "number" ? raw.version : STORE_VERSION,
      initializedAt: typeof raw.initializedAt === "string" ? raw.initializedAt : new Date().toISOString(),
      ...(typeof raw.examplesSeededAt === "string" ? { examplesSeededAt: raw.examplesSeededAt } : {}),
    };
  } catch {
    return undefined;
  }
}

export function ensureStore(options: StoreOptions = {}): WorkspaceRecord {
  const root = storeRoot(options);
  mkdirSync(join(root, "examples"), { recursive: true });
  mkdirSync(join(root, "projects"), { recursive: true });
  mkdirSync(join(root, "runs"), { recursive: true });
  mkdirSync(join(root, "history"), { recursive: true });
  migrateLegacyHistory(root, options);
  const manifestFile = containedPath(root, "manifest.json");
  const examples = seedExamples(root, options.examplesPath, options.appsPath);
  const previous = manifestFile ? readManifest(manifestFile) : undefined;
  const manifest: ManifestFile = {
    version: STORE_VERSION,
    initializedAt: previous?.initializedAt ?? new Date().toISOString(),
    ...(previous?.examplesSeededAt ? { examplesSeededAt: previous.examplesSeededAt } : {}),
  };
  if (examples.length > 0) manifest.examplesSeededAt = manifest.examplesSeededAt ?? new Date().toISOString();
  if (manifestFile) atomicWrite(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
  return readWorkspace(options);
}

function readProjectFile(file: string): StoreProject | undefined {
  try {
    const raw = readJson(file);
    if (!isRecord(raw) || typeof raw.id !== "string" || !isProjectId(raw.id)) return undefined;
    const snapshot = restoreSession(raw.snapshot);
    if (!snapshot?.type) return undefined;
    return {
      id: raw.id,
      title: typeof raw.title === "string" ? raw.title : "",
      type: snapshot.type,
      done: snapshot.flow === "handedOff",
      updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : 0,
      snapshot,
    };
  } catch {
    return undefined;
  }
}

export function readWorkspace(options: StoreOptions = {}): WorkspaceRecord {
  const root = storeRoot(options);
  const sessionFile = containedPath(root, "session.json");
  let currentId: string | null = null;
  let snapshot: Snapshot | null = null;
  let updatedAt = 0;
  if (sessionFile && existsSync(sessionFile)) {
    try {
      const raw = readJson(sessionFile) as SessionFile;
      currentId = typeof raw.currentId === "string" && isProjectId(raw.currentId) ? raw.currentId : null;
      snapshot = restoreSession(raw.snapshot) ?? null;
      updatedAt = typeof raw.updatedAt === "number" ? raw.updatedAt : 0;
    } catch {
      currentId = null;
      snapshot = null;
    }
  }
  const dir = projectsDir(options);
  const projectsBoundary = existsSync(dir) ? createSandboxBoundary(dir, { origin: "store.readWorkspace" }) : undefined;
  const projects =
    projectsBoundary && existsSync(dir)
      ? readdirSync(dir)
          .filter((name) => name.endsWith(".json"))
          .flatMap((name) => {
            const file = containedIn(projectsBoundary, name);
            if (!file) return [];
            const project = readProjectFile(file);
            return project ? [project] : [];
          })
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .slice(0, 40)
      : [];
  let examples: StoreExample[] = [];
  const indexFile = containedPath(examplesDir(options), "index.json");
  if (indexFile && existsSync(indexFile)) {
    try {
      const raw = readJson(indexFile);
      if (isRecord(raw) && Array.isArray(raw.examples)) {
        examples = raw.examples.flatMap((row) => {
          if (!isRecord(row)) return [];
          const key = typeof row.key === "string" ? row.key : "";
          const name = typeof row.name === "string" ? row.name : "";
          const type = typeof row.type === "string" ? row.type : "";
          const idea = typeof row.idea === "string" ? row.idea : "";
          return isExampleKey(key) && name ? [{ key, name, type, idea }] : [];
        });
      }
    } catch {
      examples = [];
    }
  }
  return { version: STORE_VERSION, root, currentId, snapshot, updatedAt, projects, examples };
}

export function writeSession(
  input: { currentId: string | null; snapshot: unknown; updatedAt?: number },
  options: StoreOptions = {},
): SessionFile {
  const root = storeRoot(options);
  mkdirSync(root, { recursive: true });
  const currentId = input.currentId && isProjectId(input.currentId) ? input.currentId : null;
  const snapshot = input.snapshot == null ? null : restoreSession(input.snapshot);
  if (input.snapshot != null && !snapshot) throw new Error("session snapshot was rejected");
  const record: SessionFile = {
    version: STORE_VERSION,
    currentId: snapshot?.type ? currentId : null,
    snapshot: snapshot?.type ? snapshot : null,
    updatedAt: input.updatedAt ?? Date.now(),
  };
  const sessionFile = containedPath(root, "session.json");
  if (!sessionFile) throw new Error("session path was rejected");
  atomicWrite(sessionFile, `${JSON.stringify(record)}\n`);
  return record;
}

export function writeProject(
  project: Omit<StoreProject, "snapshot" | "type" | "done"> & { snapshot: unknown; type?: string; done?: boolean },
  options: StoreOptions = {},
): StoreProject {
  if (!isProjectId(project.id)) throw new Error("project id was rejected");
  if (typeof project.title !== "string") throw new Error("project title was rejected");
  if (typeof project.updatedAt !== "number" || !Number.isFinite(project.updatedAt)) {
    throw new Error("project updatedAt was rejected");
  }
  const snapshot = restoreSession(project.snapshot);
  if (!snapshot?.type) throw new Error("project snapshot was rejected");
  const saved: StoreProject = {
    id: project.id,
    title: project.title,
    type: snapshot.type,
    done: snapshot.flow === "handedOff",
    updatedAt: project.updatedAt,
    snapshot,
  };
  const file = containedPath(projectsDir(options), `${saved.id}.json`);
  if (!file) throw new Error("project id was rejected");
  atomicWrite(file, `${JSON.stringify(saved)}\n`);
  return saved;
}

export function removeProject(id: string, options: StoreOptions = {}): void {
  if (!isProjectId(id)) throw new Error("project id was rejected");
  const file = containedPath(projectsDir(options), `${id}.json`);
  if (!file) throw new Error("project id was rejected");
  if (existsSync(file)) rmSync(file);
  const workspace = readWorkspace(options);
  if (workspace.currentId === id) writeSession({ currentId: null, snapshot: null }, options);
}
