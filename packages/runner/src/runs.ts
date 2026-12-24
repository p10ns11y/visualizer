import { randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { ADMIT_BYTE_CAP } from "@p10ns11y/sdk";
import { redactForRecord } from "./acp-record";
import { resolveDataDir } from "./history";

export const RUN_ARTIFACT_CAP = ADMIT_BYTE_CAP;

const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const ARTIFACT_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

export type RunsOptions = {
  dataDir?: string;
  env?: NodeJS.ProcessEnv;
  home?: string;
};

export type RunRecord = {
  id: string;
  artifacts: string[];
};

export type ArtifactRead = {
  name: string;
  bytes: Buffer;
  contentType: string;
};

function hasBadChars(value: string): boolean {
  return value.includes("\0") || value.includes("..") || value.includes("/") || value.includes("\\");
}

export function isRunId(value: unknown): value is string {
  return typeof value === "string" && RUN_ID.test(value) && !hasBadChars(value);
}

export function isArtifactName(value: unknown): value is string {
  return typeof value === "string" && ARTIFACT_NAME.test(value) && !hasBadChars(value);
}

export function runsRoot(options: RunsOptions = {}): string {
  const data = options.dataDir ?? resolveDataDir(options.env ?? process.env, process.platform, options.home);
  return join(data, "runs");
}

function prefixOf(root: string): string {
  return root.endsWith(sep) ? root : `${root}${sep}`;
}

function contained(rootDir: string, ...parts: string[]): string | undefined {
  if (parts.some((part) => !part || hasBadChars(part))) return undefined;
  const root = resolve(rootDir);
  const file = resolve(rootDir, ...parts);
  const prefix = prefixOf(root);
  if (file !== root && !file.startsWith(prefix)) return undefined;
  try {
    const realRoot = existsSync(root) ? realpathSync(root) : root;
    const realPrefix = prefixOf(realRoot);
    if (existsSync(file)) {
      const listed = lstatSync(file);
      if (listed.isSymbolicLink()) {
        const realFile = realpathSync(file);
        if (realFile !== realRoot && !realFile.startsWith(realPrefix)) return undefined;
        return undefined;
      }
      const realFile = realpathSync(file);
      if (realFile !== realRoot && !realFile.startsWith(realPrefix)) return undefined;
    } else {
      let parent = dirname(file);
      while (parent !== root && parent.startsWith(prefixOf(root))) {
        if (existsSync(parent)) {
          const listed = lstatSync(parent);
          if (listed.isSymbolicLink()) return undefined;
          const realParent = realpathSync(parent);
          if (realParent !== realRoot && !realParent.startsWith(realPrefix)) return undefined;
          break;
        }
        parent = dirname(parent);
      }
    }
  } catch {
    return undefined;
  }
  return file;
}

function ensureRoot(options: RunsOptions): string {
  const root = runsRoot(options);
  mkdirSync(root, { recursive: true });
  return root;
}

function atomicWrite(file: string, body: Buffer): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  writeFileSync(tmp, body);
  renameSync(tmp, file);
}

function redactBody(name: string, bytes: Buffer): Buffer {
  if (name.endsWith(".json")) {
    try {
      return Buffer.from(`${JSON.stringify(redactForRecord(JSON.parse(bytes.toString("utf8"))))}\n`);
    } catch {
      return Buffer.from(String(redactForRecord(bytes.toString("utf8"))));
    }
  }
  if (
    name.endsWith(".html") ||
    name.endsWith(".txt") ||
    name.endsWith(".md") ||
    name.endsWith(".css") ||
    name.endsWith(".js")
  ) {
    return Buffer.from(String(redactForRecord(bytes.toString("utf8"))));
  }
  return bytes;
}

export function contentTypeFor(name: string): string {
  if (name.endsWith(".html")) return "text/html; charset=utf-8";
  if (name.endsWith(".json")) return "application/json";
  if (name.endsWith(".txt") || name.endsWith(".md")) return "text/plain; charset=utf-8";
  if (name.endsWith(".css")) return "text/css; charset=utf-8";
  if (name.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".svg")) return "image/svg+xml";
  return "application/octet-stream";
}

export function writeRunArtifact(
  runId: string,
  name: string,
  body: string | Uint8Array,
  options: RunsOptions = {},
): { ok: true } | { ok: false; error: string } {
  if (!isRunId(runId) || !isArtifactName(name)) return { ok: false, error: "run artifact path is invalid" };
  const raw = typeof body === "string" ? Buffer.from(body) : Buffer.from(body);
  if (raw.byteLength > RUN_ARTIFACT_CAP) return { ok: false, error: "run artifact is over the size cap" };
  const root = ensureRoot(options);
  const dir = contained(root, runId);
  if (!dir) return { ok: false, error: "run artifact path is invalid" };
  mkdirSync(dir, { recursive: true });
  const after = contained(root, runId);
  if (!after) return { ok: false, error: "run artifact path is invalid" };
  const file = contained(root, runId, name);
  if (!file) return { ok: false, error: "run artifact path is invalid" };
  const redacted = redactBody(name, raw);
  if (redacted.byteLength > RUN_ARTIFACT_CAP) return { ok: false, error: "run artifact is over the size cap" };
  atomicWrite(file, redacted);
  return { ok: true };
}

export function listRuns(options: RunsOptions = {}): RunRecord[] {
  const root = runsRoot(options);
  if (!existsSync(root)) return [];
  const realRoot = (() => {
    try {
      return realpathSync(root);
    } catch {
      return undefined;
    }
  })();
  if (!realRoot) return [];
  const records: RunRecord[] = [];
  for (const name of readdirSync(root)) {
    if (!isRunId(name)) continue;
    const dir = contained(root, name);
    if (!dir) continue;
    try {
      if (!lstatSync(dir).isDirectory()) continue;
    } catch {
      continue;
    }
    const artifacts = readdirSync(dir).filter((entry) => isArtifactName(entry) && contained(root, name, entry));
    records.push({ id: name, artifacts: artifacts.sort() });
  }
  return records.sort((a, b) => a.id.localeCompare(b.id));
}

export function readRun(runId: string, options: RunsOptions = {}): RunRecord | undefined {
  if (!isRunId(runId)) return undefined;
  return listRuns(options).find((row) => row.id === runId);
}

export function readRunArtifact(runId: string, name: string, options: RunsOptions = {}): ArtifactRead | undefined {
  if (!isRunId(runId) || !isArtifactName(name)) return undefined;
  const root = runsRoot(options);
  const file = contained(root, runId, name);
  if (!file || !existsSync(file)) return undefined;
  try {
    const listed = lstatSync(file);
    if (!listed.isFile() || listed.isSymbolicLink()) return undefined;
    if (listed.size > RUN_ARTIFACT_CAP) return undefined;
    return { name, bytes: readFileSync(file), contentType: contentTypeFor(name) };
  } catch {
    return undefined;
  }
}
