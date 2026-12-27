import { closeSync, constants, existsSync, lstatSync, mkdirSync, openSync, readFileSync, writeSync } from "node:fs";
import {
  BUNDLE_MAX_BYTES,
  admitHandoffBundle,
  admitHandoffChange,
  bundleArchive,
  type HandoffChangeRecord,
} from "@p10ns11y/sdk";
import { createSandboxBoundary, type SandboxBoundary } from "./sandboxBoundary";

// VIS-10: the in-app start copies the handoff into the open folder's gitignored `.visualizer/`, and Update appends
// its change record there. Every path goes through the folder's sandbox boundary with symlinks rejected, only
// these three files are ever written, and nothing is spawned (INV-021, INV-028, INV-032).

export const HANDOFF_DIR = ".visualizer";
export const HANDOFF_BUNDLE_FILE = ".visualizer/handoff.json";
export const HANDOFF_CHANGES_FILE = ".visualizer/handoff-changes.json";
export const HANDOFF_IGNORE_FILE = ".visualizer/.gitignore";
export const HANDOFF_WRITES = [HANDOFF_BUNDLE_FILE, HANDOFF_CHANGES_FILE, HANDOFF_IGNORE_FILE] as const;
export const HANDOFF_CHANGES_LIMIT = 200;
const IGNORED = ["handoff.json", "handoff-changes.json"];
const CHANGES_KIND = "visualizer.handoff-changes";

export type FolderHandoffReply = [number, unknown];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const NOFOLLOW = constants.O_NOFOLLOW ?? 0;

function writeContained(boundary: SandboxBoundary, rel: string, text: string): boolean {
  const checked = boundary.checkPath(rel, { origin: "folder.handoff.write", rejectSymlinks: true });
  if (!checked.ok) return false;
  if (existsSync(checked.resolvedPath) && !lstatSync(checked.resolvedPath).isFile()) return false;
  // O_NOFOLLOW closes the gap between the check and the open: a symlink planted in between is refused.
  const fd = openSync(
    checked.resolvedPath,
    constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | NOFOLLOW,
    0o644,
  );
  try {
    writeSync(fd, text);
  } finally {
    closeSync(fd);
  }
  return true;
}

function readContained(boundary: SandboxBoundary, rel: string): string {
  const checked = boundary.checkPath(rel, { origin: "folder.handoff.read", rejectSymlinks: true });
  if (!checked.ok || !existsSync(checked.resolvedPath)) return "";
  const info = lstatSync(checked.resolvedPath);
  return info.isFile() && info.size <= BUNDLE_MAX_BYTES ? readFileSync(checked.resolvedPath, "utf8") : "";
}

function priorRecords(text: string): HandoffChangeRecord[] {
  try {
    const parsed = JSON.parse(text) as { records?: unknown };
    return Array.isArray(parsed.records) ? parsed.records.flatMap((r) => admitHandoffChange(r) ?? []) : [];
  } catch {
    return [];
  }
}

/** The change log after `change`: one record per revision, ordered, newest kept. A full handoff starts it over. */
export function nextChangeLog(
  prior: readonly HandoffChangeRecord[],
  change?: HandoffChangeRecord,
): HandoffChangeRecord[] {
  if (!change) return [];
  return [...prior.filter((r) => r.revision !== change.revision), change]
    .sort((a, b) => a.revision - b.revision)
    .slice(-HANDOFF_CHANGES_LIMIT);
}

function ignoreText(prior: string): string {
  const lines = prior.split(/\r?\n/).filter((l) => l.length > 0);
  const missing = IGNORED.filter((name) => !lines.includes(name));
  return missing.length ? `${[...lines, ...missing].join("\n")}\n` : prior;
}

/** Writes the bundle (and the change record, for an Update) into `<root>/.visualizer/`. */
export function writeFolderHandoff(root: string | undefined, body: unknown): FolderHandoffReply {
  if (!root) return [409, { error: "Open the folder again to copy the handoff into it." }];
  if (!isRecord(body)) return [400, { error: "handoff body was rejected" }];
  const bundle = admitHandoffBundle(body.bundle);
  if (!bundle) return [400, { error: "handoff bundle was rejected" }];
  const change = body.change === undefined ? undefined : admitHandoffChange(body.change);
  if (body.change !== undefined && (!change || change.to !== bundle.digest))
    return [400, { error: "handoff change record was rejected" }];
  const archive = bundleArchive(bundle);
  if (Buffer.byteLength(archive) > BUNDLE_MAX_BYTES) return [413, { error: "The handoff is too big to copy." }];

  const boundary = createSandboxBoundary(root, { origin: "folder.handoff" });
  const dir = boundary.checkPath(HANDOFF_DIR, { origin: "folder.handoff.dir", rejectSymlinks: true });
  if (!dir.ok) return [403, { error: "The folder's .visualizer is outside the folder." }];
  try {
    if (!existsSync(dir.resolvedPath)) mkdirSync(dir.resolvedPath);
    else if (!lstatSync(dir.resolvedPath).isDirectory()) return [409, { error: ".visualizer is not a folder." }];
    const log = nextChangeLog(priorRecords(readContained(boundary, HANDOFF_CHANGES_FILE)), change);
    const changes = `${JSON.stringify({ kind: CHANGES_KIND, digest: bundle.digest, records: log }, null, 2)}\n`;
    const ignore = ignoreText(readContained(boundary, HANDOFF_IGNORE_FILE));
    const writes: [string, string][] = [
      [HANDOFF_IGNORE_FILE, ignore],
      [HANDOFF_BUNDLE_FILE, archive],
      [HANDOFF_CHANGES_FILE, changes],
    ];
    for (const [rel, text] of writes) {
      if (!writeContained(boundary, rel, text))
        return [403, { error: `${rel} could not be written inside the folder.` }];
    }
  } catch {
    return [500, { error: "The handoff could not be written into the folder." }];
  }
  return [200, { written: [...HANDOFF_WRITES], digest: bundle.digest, revision: change?.revision ?? 1 }];
}
