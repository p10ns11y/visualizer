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

export const STORE_VERSION = 1;
const PROJECT_ID = /^[A-Za-z0-9._-]{1,80}$/;
const EXAMPLE_KEY = /^[A-Za-z0-9._-]{1,40}$/;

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
  return admit(projectWriteSchema, raw);
}

export function admitSessionWrite(raw: unknown): SessionWrite | undefined {
  return admit(sessionWriteSchema, raw);
}

export function admitForget(raw: unknown): ForgetWrite | undefined {
  return admit(forgetSchema, raw);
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

function atomicWrite(file: string, body: string): void {
  mkdirSync(dirname(file), { recursive: true });
  if (existsSync(file)) {
    try {
      if (readFileSync(file, "utf8") === body) return;
    } catch {
      // rewrite when the current file cannot be read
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

export function isProjectId(value: unknown): value is string {
  return typeof value === "string" && PROJECT_ID.test(value);
}

function examplesFromCatalog(raw: unknown): StoreExample[] {
  if (!isRecord(raw) || !Array.isArray(raw.worked)) return [];
  return raw.worked.flatMap((row) => {
    if (!isRecord(row)) return [];
    const key = typeof row.key === "string" ? row.key : "";
    const name = typeof row.name === "string" ? row.name : "";
    const type = typeof row.type === "string" ? row.type : "";
    const idea = typeof row.idea === "string" ? row.idea : "";
    if (!EXAMPLE_KEY.test(key) || !name || !type || !idea) return [];
    return [{ key, name, type, idea }];
  });
}

export function isExampleKey(value: unknown): value is string {
  return typeof value === "string" && EXAMPLE_KEY.test(value);
}

function seedExampleApps(root: string, examples: StoreExample[], appsPath: string | undefined): void {
  if (!appsPath) return;
  for (const example of examples) {
    const source = join(appsPath, example.key, "index.html");
    if (!existsSync(source)) continue;
    const html = readFileSync(source, "utf8");
    atomicWrite(join(root, "examples", example.key, "index.html"), html.endsWith("\n") ? html : `${html}\n`);
  }
}

function seedExamples(root: string, examplesPath: string | undefined, appsPath: string | undefined): StoreExample[] {
  const catalogFile = join(root, "examples", "catalog.json");
  if (examplesPath && existsSync(examplesPath)) {
    const catalog = readFileSync(examplesPath, "utf8");
    atomicWrite(catalogFile, catalog.endsWith("\n") ? catalog : `${catalog}\n`);
    const examples = examplesFromCatalog(JSON.parse(catalog) as unknown);
    for (const example of examples) {
      const raw = (JSON.parse(catalog) as { worked?: unknown[] }).worked?.find(
        (row) => isRecord(row) && row.key === example.key,
      );
      if (raw) atomicWrite(join(root, "examples", `${example.key}.json`), `${JSON.stringify(raw, null, 2)}\n`);
    }
    atomicWrite(
      join(root, "examples", "index.json"),
      `${JSON.stringify({ version: STORE_VERSION, examples }, null, 2)}\n`,
    );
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
  const file = join(storeRoot(options), "examples", key, "index.html");
  return existsSync(file) ? file : undefined;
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

export function ensureStore(options: StoreOptions = {}): WorkspaceRecord {
  const root = storeRoot(options);
  mkdirSync(join(root, "examples"), { recursive: true });
  mkdirSync(join(root, "projects"), { recursive: true });
  mkdirSync(join(root, "runs"), { recursive: true });
  mkdirSync(join(root, "history"), { recursive: true });
  migrateLegacyHistory(root, options);
  const manifestFile = join(root, "manifest.json");
  const examples = seedExamples(root, options.examplesPath, options.appsPath);
  const previous = existsSync(manifestFile) ? (readJson(manifestFile) as ManifestFile) : undefined;
  const manifest: ManifestFile = {
    version: STORE_VERSION,
    initializedAt: previous?.initializedAt ?? new Date().toISOString(),
    ...(previous?.examplesSeededAt ? { examplesSeededAt: previous.examplesSeededAt } : {}),
  };
  if (examples.length > 0) manifest.examplesSeededAt = manifest.examplesSeededAt ?? new Date().toISOString();
  atomicWrite(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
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
  const sessionFile = join(root, "session.json");
  let currentId: string | null = null;
  let snapshot: Snapshot | null = null;
  let updatedAt = 0;
  if (existsSync(sessionFile)) {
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
  const projectsDir = join(root, "projects");
  const projects = existsSync(projectsDir)
    ? readdirSync(projectsDir)
        .filter((name) => name.endsWith(".json"))
        .flatMap((name) => {
          const project = readProjectFile(join(projectsDir, name));
          return project ? [project] : [];
        })
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 40)
    : [];
  let examples: StoreExample[] = [];
  const indexFile = join(root, "examples", "index.json");
  if (existsSync(indexFile)) {
    try {
      const raw = readJson(indexFile);
      if (isRecord(raw) && Array.isArray(raw.examples)) {
        examples = raw.examples.flatMap((row) => {
          if (!isRecord(row)) return [];
          const key = typeof row.key === "string" ? row.key : "";
          const name = typeof row.name === "string" ? row.name : "";
          const type = typeof row.type === "string" ? row.type : "";
          const idea = typeof row.idea === "string" ? row.idea : "";
          return EXAMPLE_KEY.test(key) && name ? [{ key, name, type, idea }] : [];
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
  atomicWrite(join(root, "session.json"), `${JSON.stringify(record)}\n`);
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
  atomicWrite(join(storeRoot(options), "projects", `${saved.id}.json`), `${JSON.stringify(saved)}\n`);
  return saved;
}

export function removeProject(id: string, options: StoreOptions = {}): void {
  if (!isProjectId(id)) throw new Error("project id was rejected");
  const file = join(storeRoot(options), "projects", `${id}.json`);
  if (existsSync(file)) rmSync(file);
  const workspace = readWorkspace(options);
  if (workspace.currentId === id) writeSession({ currentId: null, snapshot: null }, options);
}
