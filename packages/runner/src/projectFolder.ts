import { execFile, spawn } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, isAbsolute, parse as parsePath, resolve } from "node:path";
import {
  admitFolderInspection,
  isFolderName,
  isLoopbackPreviewUrl,
  pickPreviewScript,
  type FolderInspection,
  type PreviewScript,
} from "@p10ns11y/sdk";
import { writeFolderHandoff } from "./folderHandoff";
import { createSandboxBoundary, type SandboxBoundary } from "./sandboxBoundary";

// Open folder (#203, VIS-17). Every read below goes through the folder's sandbox boundary (INV-021, INV-028).
// Folder and path handling lives only here and in the Open folder routes, never in the Local agent (VIS-21).

export const PACKAGE_JSON_CAP = 256 * 1024;
export const VISUALIZER_BOARD_CAP = 4 * 1024 * 1024;
export const ELYX_WALK_MAX_FILES = 200;
export const ELYX_WALK_MAX_ENTRIES = 5000;
export const ELYX_WALK_MAX_DEPTH = 8;
export const PREVIEW_URL_TIMEOUT_MS = 45_000;

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "out", ".next", ".turbo", "coverage"]);
const QUIET_FILES = new Set([".DS_Store", ".git", "Thumbs.db"]);

export type FolderFail = { ok: false; status: number; error: string };
export type FolderOk<T> = { ok: true; value: T };
type Result<T> = FolderOk<T> | FolderFail;

const fail = (status: number, error: string): FolderFail => ({ ok: false, status, error });

/** Admit a person-chosen folder: absolute, no NUL or `..`, an existing directory that is not a drive root. */
export function resolveOpenFolder(input: unknown): Result<string> {
  if (typeof input !== "string" || input.trim().length === 0) return fail(400, "path must be a folder path");
  const raw = input.trim();
  if (raw.length > 4096 || raw.includes("\0")) return fail(400, "That folder path is invalid.");
  if (!isAbsolute(raw)) return fail(400, "Use the full folder path, starting from the drive root.");
  if (raw.split(/[\\/]/).some((segment) => segment === "..")) return fail(400, "That folder path is invalid.");
  let real: string;
  try {
    real = realpathSync(resolve(raw));
  } catch {
    return fail(404, "That folder was not found.");
  }
  try {
    if (!statSync(real).isDirectory()) return fail(400, "That path is a file. Pick its folder instead.");
  } catch {
    return fail(404, "That folder was not found.");
  }
  if (parsePath(real).root === real) return fail(400, "Pick a project folder, not the drive root.");
  return { ok: true, value: real };
}

function readContained(boundary: SandboxBoundary, rel: string, cap: number, origin: string): string | undefined {
  const checked = boundary.checkPath(rel, { origin, rejectSymlinks: true });
  if (!checked.ok) return undefined;
  try {
    const info = lstatSync(checked.resolvedPath);
    if (!info.isFile() || info.size > cap) return undefined;
    return readFileSync(checked.resolvedPath, "utf8");
  } catch {
    return undefined;
  }
}

function existsContained(boundary: SandboxBoundary, rel: string, origin: string, kind: "file" | "dir"): boolean {
  const checked = boundary.checkPath(rel, { origin, rejectSymlinks: true });
  if (!checked.ok || !existsSync(checked.resolvedPath)) return false;
  try {
    const info = lstatSync(checked.resolvedPath);
    return kind === "dir" ? info.isDirectory() : info.isFile();
  } catch {
    return false;
  }
}

function parseJson(text: string | undefined): unknown {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export type PackageManager = "pnpm" | "yarn" | "bun" | "npm";

export type WorkspacePreviewTarget = {
  /** Workspace-relative directory (empty string "" for repo root). */
  relDir: string;
  /** Absolute directory where the preview script should run. */
  dir: string;
  /** Preview script name ("dev" or "start"). */
  script: PreviewScript;
  /** Human-readable command label. */
  command: string;
  /** Package name declared in that workspace's package.json, if present. */
  packageName?: string;
};

export function packageManagerOf(boundary: SandboxBoundary): PackageManager {
  const has = (file: string) => existsContained(boundary, file, "folder.lockfile", "file");
  if (has("pnpm-lock.yaml")) return "pnpm";
  if (has("yarn.lock")) return "yarn";
  if (has("bun.lockb") || has("bun.lock")) return "bun";
  return "npm";
}

function parseWorkspacePatterns(boundary: SandboxBoundary): string[] {
  const patterns: string[] = [];
  const pkg = parseJson(readContained(boundary, "package.json", PACKAGE_JSON_CAP, "folder.workspace.pkg"));
  const pkgRecord = isRecord(pkg) ? pkg : undefined;
  const ws = pkgRecord?.workspaces;
  if (Array.isArray(ws)) {
    for (const item of ws) if (typeof item === "string") patterns.push(item.trim());
  } else if (isRecord(ws) && Array.isArray(ws.packages)) {
    for (const item of ws.packages) if (typeof item === "string") patterns.push(item.trim());
  }
  const pnpmWs = readContained(boundary, "pnpm-workspace.yaml", 32 * 1024, "folder.workspace.pnpm");
  if (pnpmWs) {
    for (const line of pnpmWs.split(/\r?\n/)) {
      const m = /^\s*-\s*["']?([^"'\s#]+)["']?/.exec(line);
      if (m?.[1]) patterns.push(m[1].trim());
    }
  }
  return [...new Set(patterns.filter((p) => p.length > 0 && !p.startsWith("!")))];
}

function discoverWorkspaceDirs(boundary: SandboxBoundary): string[] {
  const patterns = parseWorkspacePatterns(boundary);
  if (patterns.length === 0) return [];
  const dirs = new Set<string>();
  for (const raw of patterns) {
    const clean = raw.replace(/^\.\//, "").replace(/\/+$/, "");
    if (!clean || clean.includes("..")) continue;
    if (clean.endsWith("/*")) {
      const parent = clean.slice(0, -2);
      const checked = boundary.checkPath(parent, { origin: "folder.workspace.parent", rejectSymlinks: true });
      if (!checked.ok) continue;
      let entries;
      try {
        entries = readdirSync(checked.resolvedPath, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
        if (entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
        const rel = `${parent}/${entry.name}`;
        if (boundary.checkPath(rel, { origin: "folder.workspace.child", rejectSymlinks: true }).ok) {
          dirs.add(rel);
        }
      }
    } else if (!clean.includes("*")) {
      if (existsContained(boundary, clean, "folder.workspace.direct", "dir")) {
        dirs.add(clean);
      }
    }
  }
  return [...dirs].sort();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasPositiveTargetMention(text: string | undefined, needle: string | undefined): boolean {
  if (!text || !needle) return false;
  const re = new RegExp(`(?<![A-Za-z0-9_@/-])${escapeRegExp(needle)}(?![A-Za-z0-9_/-])`, "gi");
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const beforeAll = text.slice(Math.max(0, match.index - 80), match.index);
    const beforeClause = beforeAll.split(/[,.;!?\n]/).at(-1) ?? "";
    const afterAll = text.slice(match.index + match[0].length, match.index + match[0].length + 60);
    const afterClause = afterAll.split(/[,.;!?\n]/)[0] ?? "";
    const negBefore = /\b(?:leave|don't|do not|never|avoid|skip|ignore|exclude|untouched)\b/i.test(beforeClause);
    const negAfter = /^(?:\s+(?:and|or)\s+[A-Za-z0-9_./@-]+)?\s+(?:untouched|alone|unchanged)\b/i.test(afterClause);
    if (!negBefore && !negAfter) return true;
  }
  return false;
}

function formatPreviewCommand(manager: PackageManager, script: PreviewScript, relDir: string): string {
  if (!relDir) return `${manager} run ${script}`;
  if (manager === "pnpm") return `pnpm --dir ${relDir} run ${script}`;
  if (manager === "npm") return `npm --prefix ${relDir} run ${script}`;
  return `${manager} --cwd ${relDir} run ${script}`;
}

/**
 * Resolve the preview target inside a folder or monorepo.
 * Prefers a workspace app whose files were changed or positively named in the request,
 * falling back to root package.json when no workspace target applies.
 */
export function resolveWorkspacePreviewTarget(
  boundary: SandboxBoundary,
  options: { requestText?: string; changedPaths?: readonly string[] } = {},
): WorkspacePreviewTarget | null {
  const manager = packageManagerOf(boundary);
  const changed = (options.changedPaths ?? []).map((p) => p.replace(/\\/g, "/").replace(/^\.\//, ""));
  const workspaceDirs = discoverWorkspaceDirs(boundary);

  type Candidate = WorkspacePreviewTarget & { changedHits: number; requestMatch: boolean };
  const candidates: Candidate[] = [];

  for (const relDir of workspaceDirs) {
    const pkg = parseJson(readContained(boundary, `${relDir}/package.json`, PACKAGE_JSON_CAP, "folder.workspace.pkg"));
    const pkgRecord = isRecord(pkg) ? pkg : undefined;
    const script = pickPreviewScript(pkgRecord?.scripts);
    if (!script) continue;
    const checked = boundary.checkPath(relDir, { origin: "folder.workspace.target", rejectSymlinks: true });
    if (!checked.ok) continue;
    const packageName =
      typeof pkgRecord?.name === "string" && pkgRecord.name.length <= 214 ? pkgRecord.name : undefined;
    const prefix = `${relDir}/`;
    const changedHits = changed.filter((p) => p.startsWith(prefix)).length;
    const requestMatch =
      hasPositiveTargetMention(options.requestText, relDir) ||
      hasPositiveTargetMention(options.requestText, packageName);
    candidates.push({
      relDir,
      dir: checked.resolvedPath,
      script,
      command: formatPreviewCommand(manager, script, relDir),
      ...(packageName ? { packageName } : {}),
      changedHits,
      requestMatch,
    });
  }

  const withChanged = candidates.filter((c) => c.changedHits > 0);
  if (withChanged.length > 0) {
    withChanged.sort(
      (a, b) =>
        b.changedHits - a.changedHits ||
        Number(b.requestMatch) - Number(a.requestMatch) ||
        a.relDir.localeCompare(b.relDir),
    );
    const chosen = withChanged[0]!;
    return {
      relDir: chosen.relDir,
      dir: chosen.dir,
      script: chosen.script,
      command: chosen.command,
      ...(chosen.packageName ? { packageName: chosen.packageName } : {}),
    };
  }

  const withRequest = candidates.filter((c) => c.requestMatch);
  if (withRequest.length > 0) {
    withRequest.sort(
      (a, b) =>
        Number(b.relDir.startsWith("apps/")) - Number(a.relDir.startsWith("apps/")) ||
        a.relDir.localeCompare(b.relDir),
    );
    const chosen = withRequest[0]!;
    return {
      relDir: chosen.relDir,
      dir: chosen.dir,
      script: chosen.script,
      command: chosen.command,
      ...(chosen.packageName ? { packageName: chosen.packageName } : {}),
    };
  }

  const rootPkg = parseJson(readContained(boundary, "package.json", PACKAGE_JSON_CAP, "folder.package"));
  const rootRecord = isRecord(rootPkg) ? rootPkg : undefined;
  const rootScript = pickPreviewScript(rootRecord?.scripts);
  if (!rootScript) return null;
  const rootName = typeof rootRecord?.name === "string" && rootRecord.name.length <= 214 ? rootRecord.name : undefined;
  return {
    relDir: "",
    dir: boundary.root,
    script: rootScript,
    command: formatPreviewCommand(manager, rootScript, ""),
    ...(rootName ? { packageName: rootName } : {}),
  };
}

function rankElyx(file: string): number {
  if (/\/screens\//i.test(file)) return 0;
  if (/(?:^|\/)(?:index|app)\.elyx$/i.test(file)) return 1;
  if (/\/blocks\//i.test(file)) return 2;
  return 3;
}

/** Walk for `.elyx` design files; each hit is re-checked against the boundary with symlinks rejected. */
export function findElyxFiles(boundary: SandboxBoundary): string[] {
  const found: string[] = [];
  let visited = 0;
  const walk = (rel: string, depth: number) => {
    if (depth > ELYX_WALK_MAX_DEPTH || found.length >= ELYX_WALK_MAX_FILES) return;
    const dir = boundary.checkPath(rel || ".", { origin: "folder.elyx.dir", rejectSymlinks: true });
    if (!dir.ok) return;
    let entries;
    try {
      entries = readdirSync(dir.resolvedPath, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      visited += 1;
      if (visited > ELYX_WALK_MAX_ENTRIES || found.length >= ELYX_WALK_MAX_FILES) return;
      if (entry.isSymbolicLink()) continue;
      const child = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name) || (entry.name.startsWith(".") && entry.name !== ".visualizer")) continue;
        walk(child, depth + 1);
      } else if (entry.isFile() && entry.name.endsWith(".elyx") && !/(?:^|\/)tokens\//i.test(child)) {
        if (boundary.checkPath(child, { origin: "folder.elyx.file", rejectSymlinks: true }).ok) found.push(child);
      }
    }
  };
  walk("", 0);
  return found.sort((a, b) => rankElyx(a) - rankElyx(b) || a.localeCompare(b));
}

function stringKeys(value: unknown): string[] {
  return isRecord(value) ? Object.keys(value).filter((key) => key.length > 0 && key.length <= 214) : [];
}

/** Inspect an admitted folder. Returns only a basename and boundary-relative facts (INV-028). */
export function inspectProjectFolder(root: string): Result<FolderInspection> {
  let boundary: SandboxBoundary;
  try {
    boundary = createSandboxBoundary(root, { origin: "folder.inspect" });
  } catch {
    return fail(400, "That folder path is invalid.");
  }
  const top = boundary.checkPath(".", { origin: "folder.inspect.root" });
  if (!top.ok) return fail(400, "That folder path is invalid.");
  let entries;
  try {
    entries = readdirSync(top.resolvedPath, { withFileTypes: true });
  } catch {
    return fail(403, "Visualizer cannot read that folder.");
  }
  const meaningful = entries.filter((entry) => !QUIET_FILES.has(entry.name));
  const topDirs = meaningful
    .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .filter((name) => !SKIP_DIRS.has(name) && isFolderName(name))
    .sort()
    .slice(0, 60);

  const pkg = parseJson(readContained(boundary, "package.json", PACKAGE_JSON_CAP, "folder.package"));
  const pkgRecord = isRecord(pkg) ? pkg : undefined;
  const dependencies = [
    ...new Set([
      ...stringKeys(pkgRecord?.dependencies),
      ...stringKeys(pkgRecord?.devDependencies),
      ...stringKeys(pkgRecord?.peerDependencies),
    ]),
  ]
    .sort()
    .slice(0, 400);
  const script = pickPreviewScript(pkgRecord?.scripts);
  const preview = script ? { script, command: `${packageManagerOf(boundary)} run ${script}` } : null;
  const packageName = typeof pkgRecord?.name === "string" && pkgRecord.name.length <= 214 ? pkgRecord.name : undefined;

  const hasVisualizer = existsContained(boundary, ".visualizer", "folder.visualizer", "dir");
  let visualizer: FolderInspection["visualizer"] = null;
  if (hasVisualizer) {
    const board = parseJson(
      readContained(boundary, ".visualizer/project.json", VISUALIZER_BOARD_CAP, "folder.visualizer.board"),
    );
    const snapshot = isRecord(board) ? (isRecord(board.snapshot) ? board.snapshot : board) : undefined;
    visualizer = snapshot ? { hasBoard: true, snapshot } : { hasBoard: false };
  }

  const rawName = basename(root);
  const inspection = admitFolderInspection({
    v: 1,
    name: isFolderName(rawName) ? rawName : "project",
    kind: hasVisualizer ? "visualizer" : meaningful.length === 0 ? "empty" : "codebase",
    elyxFiles: findElyxFiles(boundary),
    preview,
    ...(packageName ? { packageName } : {}),
    dependencies,
    topDirs,
    visualizer,
  });
  return inspection ? { ok: true, value: inspection } : fail(500, "That folder could not be read safely.");
}

// ---- Native folder picker -------------------------------------------------------------------------------

export type PickOutcome = { kind: "picked"; path: string } | { kind: "cancelled" } | { kind: "unavailable" };
export type FolderPicker = () => Promise<PickOutcome>;
type ExecResult = { code: number; stdout: string; missing: boolean };
export type PickerExec = (file: string, args: readonly string[]) => Promise<ExecResult>;

const defaultPickerExec: PickerExec = (file, args) =>
  new Promise((done) => {
    execFile(file, [...args], { timeout: 5 * 60_000, encoding: "utf8" }, (error, stdout) => {
      const code = error ? (typeof error.code === "number" ? error.code : 1) : 0;
      const missing = Boolean(error && (error as NodeJS.ErrnoException).code === "ENOENT");
      done({ code, stdout: String(stdout ?? ""), missing });
    });
  });

const truthy = (value: string | undefined) => Boolean(value && !["", "0", "false", "no", "off"].includes(value));

/**
 * The host's native directory dialog, or undefined when none should open: CI, headless, a manual override,
 * or an unsupported platform. The web flow then shows the manual folder path field.
 */
export function nativeFolderPicker(
  options: { platform?: NodeJS.Platform; env?: NodeJS.ProcessEnv; exec?: PickerExec } = {},
): FolderPicker | undefined {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const exec = options.exec ?? defaultPickerExec;
  if (truthy(env.CI) || env.VISUALIZER_FOLDER_PICKER === "manual") return undefined;
  const settle = async (file: string, args: readonly string[]): Promise<PickOutcome> => {
    const reply = await exec(file, args);
    if (reply.missing) return { kind: "unavailable" };
    if (reply.code !== 0) return { kind: "cancelled" };
    const path = reply.stdout.trim().replace(/[\\/]+$/, "");
    return path ? { kind: "picked", path } : { kind: "cancelled" };
  };
  if (platform === "darwin") {
    return () =>
      settle("osascript", ["-e", 'POSIX path of (choose folder with prompt "Open a project folder in Visualizer")']);
  }
  if (platform === "linux" && (env.DISPLAY || env.WAYLAND_DISPLAY)) {
    return () => settle("zenity", ["--file-selection", "--directory", "--title=Open a project folder"]);
  }
  return undefined;
}

// ---- Optional Preview dev server ----------------------------------------------------------------------

export type PreviewProcess = {
  onOutput(listener: (text: string) => void): void;
  onExit(listener: (code: number | null) => void): void;
  kill(): void;
};
export type PreviewSpawn = (root: string, manager: PackageManager, script: PreviewScript) => PreviewProcess;

const defaultPreviewSpawn: PreviewSpawn = (root, manager, script) => {
  const child = spawn(manager, ["run", script], {
    cwd: root,
    env: { ...process.env, BROWSER: "none", FORCE_COLOR: "0", NO_COLOR: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  return {
    onOutput(listener) {
      child.stdout?.on("data", (chunk: Buffer) => listener(chunk.toString("utf8")));
      child.stderr?.on("data", (chunk: Buffer) => listener(chunk.toString("utf8")));
    },
    onExit(listener) {
      child.on("exit", (code) => listener(code));
      child.on("error", () => listener(null));
    },
    kill() {
      if (child.exitCode === null) child.kill("SIGTERM");
    },
  };
};

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;
const DEV_URL = /https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0):(\d{2,5})/;

/** The first loopback dev-server URL a dev script prints, normalized to `http://localhost:<port>/`. */
export function findPreviewUrl(text: string): string | undefined {
  const match = DEV_URL.exec(text.replace(ANSI, ""));
  if (!match) return undefined;
  const url = `http://localhost:${Number(match[1])}/`;
  return isLoopbackPreviewUrl(url) ? url : undefined;
}

export type PreviewState =
  | { status: "stopped" }
  | { status: "starting"; script: PreviewScript }
  | { status: "running"; script: PreviewScript; url: string }
  | { status: "failed"; error: string };

export type FolderSessionOptions = {
  picker?: FolderPicker | null;
  spawn?: PreviewSpawn;
  previewTimeoutMs?: number;
  onRoot?: (root: string | undefined) => void;
};

export type FolderReply = [number, unknown];

/**
 * The one opened folder. Opening never spawns anything; only `startPreview` does, on an explicit request
 * naming the script package.json offers (INV-029).
 */
export class FolderSession {
  #root: string | undefined;
  #inspection: FolderInspection | undefined;
  #preview: PreviewState = { status: "stopped" };
  #process: PreviewProcess | undefined;
  readonly #picker: FolderPicker | undefined;
  readonly #spawn: PreviewSpawn;
  readonly #timeoutMs: number;
  readonly #onRoot: (root: string | undefined) => void;
  spawned = 0;

  constructor(options: FolderSessionOptions = {}) {
    this.#picker = options.picker === null ? undefined : (options.picker ?? nativeFolderPicker());
    this.#spawn = options.spawn ?? defaultPreviewSpawn;
    this.#timeoutMs = options.previewTimeoutMs ?? PREVIEW_URL_TIMEOUT_MS;
    this.#onRoot = options.onRoot ?? (() => {});
  }

  get root(): string | undefined {
    return this.#root;
  }

  get inspection(): FolderInspection | undefined {
    return this.#inspection;
  }

  get preview(): PreviewState {
    return this.#preview;
  }

  view(): FolderReply {
    return [200, { inspection: this.#inspection ?? null, preview: this.#preview, picker: Boolean(this.#picker) }];
  }

  async pick(): Promise<FolderReply> {
    if (!this.#picker)
      return [501, { error: "No folder dialog on this machine. Type the folder path.", fallback: "manual" }];
    const outcome = await this.#picker();
    if (outcome.kind === "unavailable")
      return [501, { error: "No folder dialog on this machine. Type the folder path.", fallback: "manual" }];
    if (outcome.kind === "cancelled") return [200, { cancelled: true }];
    return this.open(outcome.path);
  }

  open(path: unknown): FolderReply {
    const admitted = resolveOpenFolder(path);
    if (!admitted.ok) return [admitted.status, { error: admitted.error }];
    const inspected = inspectProjectFolder(admitted.value);
    if (!inspected.ok) return [inspected.status, { error: inspected.error }];
    this.#halt();
    this.#root = admitted.value;
    this.#inspection = inspected.value;
    this.#onRoot(this.#root);
    return [200, { inspection: inspected.value, preview: this.#preview }];
  }

  rescan(): FolderReply {
    if (!this.#root) return [409, { error: "Open the folder again to rescan it." }];
    const inspected = inspectProjectFolder(this.#root);
    if (!inspected.ok) return [inspected.status, { error: inspected.error }];
    this.#inspection = inspected.value;
    this.#onRoot(this.#root);
    return [200, { inspection: inspected.value, preview: this.#preview }];
  }

  close(): FolderReply {
    this.#halt();
    this.#root = undefined;
    this.#inspection = undefined;
    this.#onRoot(undefined);
    return [200, { inspection: null, preview: this.#preview }];
  }

  async startPreview(body: unknown): Promise<FolderReply> {
    const script = isRecord(body) ? body.script : undefined;
    if (script !== "dev" && script !== "start") return [400, { error: "script must be dev or start" }];
    if (!this.#root) return [409, { error: "Open the folder again to start Preview." }];
    const fresh = inspectProjectFolder(this.#root);
    if (!fresh.ok) return [fresh.status, { error: fresh.error }];
    this.#inspection = fresh.value;
    if (fresh.value.preview?.script !== script)
      return [400, { error: `package.json has no ${script} script. Rescan the folder.` }];
    if (this.#preview.status === "running" || this.#preview.status === "starting")
      return [200, { preview: this.#preview }];
    const boundary = createSandboxBoundary(this.#root, { origin: "folder.preview" });
    const manager = packageManagerOf(boundary);
    this.#preview = { status: "starting", script };
    let child: PreviewProcess;
    try {
      child = this.#spawn(this.#root, manager, script);
      this.spawned += 1;
    } catch {
      this.#preview = { status: "failed", error: `Could not run ${manager} run ${script}.` };
      return [502, { error: this.#preview.error, preview: this.#preview }];
    }
    this.#process = child;
    const settled = await new Promise<PreviewState>((done) => {
      let buffer = "";
      const timer = setTimeout(
        () => done({ status: "failed", error: "The dev server did not print a local URL in time." }),
        this.#timeoutMs,
      );
      child.onOutput((text) => {
        buffer = (buffer + text).slice(-8192);
        const url = findPreviewUrl(buffer);
        if (url) {
          clearTimeout(timer);
          done({ status: "running", script, url });
        }
      });
      child.onExit((code) => {
        clearTimeout(timer);
        done({ status: "failed", error: `The dev server stopped (exit ${code ?? "error"}).` });
      });
    });
    if (this.#process !== child) return [409, { error: "Preview was stopped.", preview: this.#preview }];
    if (settled.status !== "running") {
      child.kill();
      this.#process = undefined;
    } else {
      child.onExit(() => {
        if (this.#process !== child) return;
        this.#process = undefined;
        this.#preview = { status: "failed", error: "The dev server stopped." };
      });
    }
    this.#preview = settled;
    return [
      settled.status === "running" ? 200 : 502,
      { preview: settled, ...(settled.status === "failed" ? { error: settled.error } : {}) },
    ];
  }

  /** VIS-10: copies a handoff bundle (and an Update's change record) into the folder's gitignored `.visualizer/`. */
  writeHandoff(body: unknown): FolderReply {
    return writeFolderHandoff(this.#root, body);
  }

  stopPreview(): FolderReply {
    this.#halt();
    return [200, { preview: this.#preview }];
  }

  #halt(): void {
    const child = this.#process;
    this.#process = undefined;
    child?.kill();
    this.#preview = { status: "stopped" };
  }

  dispose(): void {
    this.#halt();
  }
}
