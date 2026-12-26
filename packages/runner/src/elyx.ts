import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { delimiter, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export type ElyxStatusState = "off" | "no-files" | "no-binary" | "unsupported" | "ready";

export type ElyxStatus = {
  status: ElyxStatusState;
  version?: string;
  files?: string[];
  contexts?: Record<string, string[]>;
};

export type ElyxExecOptions = {
  cwd: string;
  timeoutMs: number;
  maxBuffer: number;
};

export type ElyxExecResult = {
  stdout: Buffer;
  stderr: Buffer;
  exitCode: number;
  signal?: NodeJS.Signals | null;
  errorCode?: string;
  errorMessage?: string;
};

export type ElyxExecFn = (binary: string, args: readonly string[], options: ElyxExecOptions) => Promise<ElyxExecResult>;

export type ElyxOptions = {
  workspaceRoot?: string;
  enabled?: boolean;
  binary?: string;
  exec?: ElyxExecFn;
  now?: () => number;
  maxActive?: number;
  maxQueued?: number;
  maxRequestsPerMinute?: number;
  rateWindowMs?: number;
  renderTimeoutMs?: number;
  diagnosticsTimeoutMs?: number;
  maxBufferBytes?: number;
};

export type ElyxRenderParams = {
  file: string;
  ref?: string;
  theme?: string;
  contexts?: string[];
};

export type ElyxRenderResult = {
  ok: true;
  mimeType: "image/png";
  base64: string;
  bytes: number;
};

export type ElyxTreeParams = {
  file: string;
  ref?: string;
  depth?: "shallow" | "full";
  theme?: string;
  contexts?: string[];
};

export type ElyxTreeResult = {
  tree: unknown;
};

export type ElyxTokensParams = {
  file: string;
  ref?: string;
  theme?: string;
  contexts?: string[];
};

export type ElyxTokensResult = {
  tokens: unknown;
};

export type ElyxFindParams = {
  file: string;
  ref?: string;
  at?: string;
  in?: string;
  contain?: boolean;
  clickThrough?: boolean;
  theme?: string;
  contexts?: string[];
};

export type ElyxFindResult = {
  matches: unknown;
};

export type ElyxDiagnosticsParams = {
  file?: string;
};

export type ElyxDiagnosticsResult = {
  status: "clean" | "issues" | "scan-failed";
  issues: unknown[];
  error?: string;
};

export const ELYX_RENDER_TIMEOUT_MS = 20_000;
export const ELYX_DIAGNOSTICS_TIMEOUT_MS = 30_000;
export const ELYX_MAX_BUFFER_BYTES = 8 * 1024 * 1024;
export const ELYX_MAX_ACTIVE = 1;
export const ELYX_MAX_QUEUED = 8;
export const ELYX_MAX_REQUESTS_PER_MINUTE = 60;
export const ELYX_RATE_WINDOW_MS = 60_000;

const ALLOWED_SUBCOMMANDS = new Set(["--version", "render", "tree", "find", "css", "tokens", "diagnostics"]);
const SKIP_DIRS = new Set(["node_modules", ".git", "dist"]);
const VERSION_PATTERN = /\b(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\b/;
const CONTEXT_DECLARATION_PATTERN = /@context\s*\(([^)]+)\)/g;
const CONTEXT_PAIR_PATTERN = /([A-Za-z_][A-Za-z0-9_-]*)\s*=\s*"([^"]+)"/g;
const SAFE_CONTEXT_ARG = /^[A-Za-z_][A-Za-z0-9_-]*=[A-Za-z0-9._-]+$/;

export class ElyxError extends Error {
  readonly status: 400 | 409 | 422 | 429;

  constructor(status: 400 | 409 | 422 | 429, message: string) {
    super(message);
    this.name = "ElyxError";
    this.status = status;
  }
}

function findElyxProjectRoot(workspaceRoot: string, absFile?: string): string {
  const resolvedRoot = resolve(workspaceRoot);
  if (!absFile) return resolvedRoot;
  let cursor = dirname(absFile);
  while (cursor.startsWith(resolvedRoot)) {
    if (existsSync(join(cursor, "elyx.json"))) return cursor;
    const parent = dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  return resolvedRoot;
}

function assertReadOnlyArgs(args: readonly string[]): void {
  const command = args[0];
  if (!command || !ALLOWED_SUBCOMMANDS.has(command)) {
    throw new ElyxError(400, `Unsupported or forbidden elyx subcommand: ${command ?? "(empty)"}`);
  }
}

function assertSafeArgValue(name: string, value: string): void {
  if (value.length === 0 || value.includes("\0") || value.startsWith("-")) {
    throw new ElyxError(400, `Invalid ${name} parameter`);
  }
}

function assertSafeCoordValue(name: string, value: string): void {
  if (!/^-?\d+(?:\.\d+)?(?:,-?\d+(?:\.\d+)?){1,3}$/.test(value)) {
    throw new ElyxError(400, `Invalid ${name} coordinate parameter`);
  }
}

function normalizeContextArgs(
  theme?: string,
  contexts?: readonly string[],
  defaultThemeAxis: "appearance" | "theme" = "appearance",
): string[] {
  const result: string[] = [];
  const seenAxes = new Set<string>();

  if (contexts) {
    for (const raw of contexts) {
      assertSafeArgValue("context", raw);
      if (!SAFE_CONTEXT_ARG.test(raw)) {
        throw new ElyxError(400, `Invalid context parameter: ${raw}`);
      }
      const axis = raw.slice(0, raw.indexOf("="));
      if (!seenAxes.has(axis)) {
        seenAxes.add(axis);
        result.push(raw);
      }
    }
  }

  if (theme !== undefined) {
    assertSafeArgValue("theme", theme);
    const pair = theme.includes("=") ? theme : `${defaultThemeAxis}=${theme}`;
    if (!SAFE_CONTEXT_ARG.test(pair)) {
      throw new ElyxError(400, `Invalid theme parameter: ${theme}`);
    }
    const axis = pair.slice(0, pair.indexOf("="));
    if (!seenAxes.has(axis) && !seenAxes.has("appearance") && !seenAxes.has("theme")) {
      seenAxes.add(axis);
      result.push(pair);
    }
  }

  return result;
}

export function discoverElyxContexts(workspaceRoot: string): Record<string, string[]> {
  const resolvedRoot = resolve(workspaceRoot);
  if (!existsSync(resolvedRoot)) return {};

  const axes = new Map<string, Set<string>>();

  function walk(dir: string): void {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith(".elyx")) {
        let content: string;
        try {
          content = readFileSync(full, "utf8");
        } catch {
          continue;
        }
        CONTEXT_DECLARATION_PATTERN.lastIndex = 0;
        let declMatch: RegExpExecArray | null;
        while ((declMatch = CONTEXT_DECLARATION_PATTERN.exec(content)) !== null) {
          const body = declMatch[1] ?? "";
          CONTEXT_PAIR_PATTERN.lastIndex = 0;
          let pairMatch: RegExpExecArray | null;
          while ((pairMatch = CONTEXT_PAIR_PATTERN.exec(body)) !== null) {
            const axis = pairMatch[1];
            const value = pairMatch[2];
            if (!axis || !value) continue;
            let values = axes.get(axis);
            if (!values) {
              values = new Set<string>();
              axes.set(axis, values);
            }
            values.add(value);
          }
        }
      }
    }
  }

  walk(resolvedRoot);
  const sorted: Record<string, string[]> = {};
  for (const axis of [...axes.keys()].sort((a, b) => a.localeCompare(b))) {
    const values = [...(axes.get(axis) ?? [])].sort((a, b) => a.localeCompare(b));
    if (values.length > 0) {
      sorted[axis] = values;
    }
  }
  return sorted;
}

function resolveRealPathSafe(target: string): string {
  if (existsSync(target)) {
    return realpathSync(target);
  }
  const missing: string[] = [];
  let cursor = target;
  while (!existsSync(cursor)) {
    const parent = dirname(cursor);
    if (parent === cursor) break;
    missing.unshift(cursor.slice(parent.length).replace(/^[/\\]+/, ""));
    cursor = parent;
  }
  const base = existsSync(cursor) ? realpathSync(cursor) : cursor;
  return missing.length > 0 ? join(base, ...missing) : base;
}

export function resolveElyxFile(workspaceRoot: string, file: string): string {
  if (!file || typeof file !== "string" || file.includes("\0")) {
    throw new ElyxError(400, "Invalid .elyx file path");
  }
  if (!file.endsWith(".elyx")) {
    throw new ElyxError(400, "File must end with .elyx");
  }

  const resolvedRoot = resolve(workspaceRoot);
  const realRoot = existsSync(resolvedRoot) ? realpathSync(resolvedRoot) : resolvedRoot;

  const candidate = resolve(resolvedRoot, file);
  const relFromResolved = relative(resolvedRoot, candidate);
  if (relFromResolved === "" || relFromResolved.startsWith("..") || isAbsolute(relFromResolved)) {
    throw new ElyxError(400, "File path must stay within workspace root");
  }

  const realCandidate = resolveRealPathSafe(candidate);
  const relFromReal = relative(realRoot, realCandidate);
  if (relFromReal === "" || relFromReal.startsWith("..") || isAbsolute(relFromReal)) {
    throw new ElyxError(400, "File path must stay within workspace root");
  }
  if (!realCandidate.endsWith(".elyx")) {
    throw new ElyxError(400, "Resolved file must end with .elyx");
  }

  return realCandidate;
}

function commandOnPath(name: string): boolean {
  const pathEnv = process.env.PATH ?? "";
  const extensions = process.platform === "win32" ? [".cmd", ".exe", ".bat", ""] : [""];
  for (const dir of pathEnv.split(delimiter)) {
    if (!dir) continue;
    for (const extension of extensions) {
      if (existsSync(join(dir, `${name}${extension}`))) return true;
    }
  }
  return false;
}

export function resolveElyxBinary(workspaceRoot?: string): string {
  if (commandOnPath("elyx")) return "elyx";
  const roots = [workspaceRoot, process.cwd()].filter((root): root is string => Boolean(root));
  const binaryName = process.platform === "win32" ? "elyx.cmd" : "elyx";
  for (const root of roots) {
    const candidate = join(resolve(root), "node_modules", ".bin", binaryName);
    if (existsSync(candidate)) return candidate;
  }
  return "elyx";
}

export function discoverElyxFiles(workspaceRoot: string): string[] {
  const resolvedRoot = resolve(workspaceRoot);
  if (!existsSync(resolvedRoot)) return [];

  const found: string[] = [];

  function walk(dir: string): void {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith(".elyx")) {
        const rel = relative(resolvedRoot, full);
        const normalized = sep === "\\" ? rel.split("\\").join("/") : rel;
        if (/(?:^|\/)tokens\//i.test(normalized)) continue;
        found.push(normalized);
      }
    }
  }

  walk(resolvedRoot);
  const rank = (file: string) =>
    /\/screens\//i.test(file) ? 0 : /(?:^|\/)(?:index|app)\.elyx$/i.test(file) ? 1 : /\/blocks\//i.test(file) ? 2 : 3;
  found.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  return found;
}

export const defaultElyxExec: ElyxExecFn = (binary, args, options) =>
  new Promise((resolvePromise) => {
    execFile(
      binary,
      [...args],
      {
        cwd: options.cwd,
        timeout: options.timeoutMs,
        maxBuffer: options.maxBuffer,
        encoding: "buffer",
        shell: false,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        const outBuf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout ?? "");
        const errBuf = Buffer.isBuffer(stderr) ? stderr : Buffer.from(stderr ?? "");
        if (!error) {
          resolvePromise({ stdout: outBuf, stderr: errBuf, exitCode: 0, signal: null });
          return;
        }
        const err = error as NodeJS.ErrnoException & {
          code?: string | number;
          signal?: NodeJS.Signals | null;
          killed?: boolean;
        };
        const exitCode = typeof err.code === "number" ? err.code : 1;
        let errorCode = typeof err.code === "string" ? err.code : undefined;
        if (!errorCode && err.killed) {
          errorCode = "ETIMEDOUT";
        }
        resolvePromise({
          stdout: outBuf,
          stderr: errBuf,
          exitCode,
          signal: err.signal ?? null,
          errorCode,
          errorMessage: err.message,
        });
      },
    );
  });

function parseJsonSafe(buffer: Buffer): { ok: true; value: unknown } | { ok: false } {
  const text = buffer.toString("utf8").trim();
  if (!text) return { ok: false };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

function extractIssues(parsed: unknown): unknown[] | undefined {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === "object") {
    const record = parsed as Record<string, unknown>;
    if (Array.isArray(record.issues)) return record.issues;
    if (Array.isArray(record.diagnostics)) return record.diagnostics;
  }
  return undefined;
}

function formatCliError(result: ElyxExecResult, fallback: string): string {
  const stderrText = result.stderr.toString("utf8").trim();
  if (stderrText) return stderrText;
  if (result.errorMessage) return result.errorMessage;
  return `${fallback} (exit code ${result.exitCode})`;
}

export async function probeElyxStatus(options: ElyxOptions = {}): Promise<ElyxStatus> {
  if (options.enabled === false) {
    return { status: "off" };
  }

  const workspaceRoot = resolve(options.workspaceRoot ?? process.cwd());
  const files = discoverElyxFiles(workspaceRoot);
  if (files.length === 0) {
    return { status: "no-files" };
  }

  const binary = options.binary ?? resolveElyxBinary(workspaceRoot);
  const exec = options.exec ?? defaultElyxExec;
  const maxBuffer = options.maxBufferBytes ?? ELYX_MAX_BUFFER_BYTES;
  const args = ["--version"] as const;
  assertReadOnlyArgs(args);

  const result = await exec(binary, args, {
    cwd: workspaceRoot,
    timeoutMs: Math.min(options.renderTimeoutMs ?? ELYX_RENDER_TIMEOUT_MS, 10_000),
    maxBuffer,
  });

  if (result.errorCode === "ENOENT") {
    return { status: "no-binary", files };
  }
  if (result.exitCode !== 0) {
    return { status: "unsupported" };
  }

  const output = result.stdout.toString("utf8").trim();
  const match = output.match(VERSION_PATTERN);
  if (!match) {
    return { status: "unsupported" };
  }

  const contexts = discoverElyxContexts(workspaceRoot);
  return {
    status: "ready",
    version: match[1],
    files,
    ...(Object.keys(contexts).length > 0 ? { contexts } : {}),
  };
}

export class ElyxAdapter {
  readonly workspaceRoot: string;
  readonly enabled: boolean;
  private readonly binary: string;
  private readonly exec: ElyxExecFn;
  private readonly now: () => number;
  private readonly maxActive: number;
  private readonly maxQueued: number;
  private readonly maxRequestsPerMinute: number;
  private readonly rateWindowMs: number;
  private readonly renderTimeoutMs: number;
  private readonly diagnosticsTimeoutMs: number;
  private readonly maxBufferBytes: number;

  private active = 0;
  private readonly queue: Array<() => void> = [];
  private readonly requestTimestamps: number[] = [];

  constructor(options: ElyxOptions = {}) {
    this.workspaceRoot = resolve(options.workspaceRoot ?? process.cwd());
    this.enabled = options.enabled !== false;
    this.binary = options.binary ?? resolveElyxBinary(this.workspaceRoot);
    this.exec = options.exec ?? defaultElyxExec;
    this.now = options.now ?? (() => Date.now());
    this.maxActive = options.maxActive ?? ELYX_MAX_ACTIVE;
    this.maxQueued = options.maxQueued ?? ELYX_MAX_QUEUED;
    this.maxRequestsPerMinute = options.maxRequestsPerMinute ?? ELYX_MAX_REQUESTS_PER_MINUTE;
    this.rateWindowMs = options.rateWindowMs ?? ELYX_RATE_WINDOW_MS;
    this.renderTimeoutMs = options.renderTimeoutMs ?? ELYX_RENDER_TIMEOUT_MS;
    this.diagnosticsTimeoutMs = options.diagnosticsTimeoutMs ?? ELYX_DIAGNOSTICS_TIMEOUT_MS;
    this.maxBufferBytes = options.maxBufferBytes ?? ELYX_MAX_BUFFER_BYTES;
  }

  status(): Promise<ElyxStatus> {
    return probeElyxStatus({
      workspaceRoot: this.workspaceRoot,
      enabled: this.enabled,
      binary: this.binary,
      exec: this.exec,
      renderTimeoutMs: this.renderTimeoutMs,
      maxBufferBytes: this.maxBufferBytes,
    });
  }

  private assertEnabled(): void {
    if (!this.enabled) {
      throw new ElyxError(409, "Elyx integration is disabled");
    }
  }

  private async runLimited<T>(work: () => Promise<T>): Promise<T> {
    this.assertEnabled();

    const timestamp = this.now();
    while (this.requestTimestamps.length > 0) {
      const oldest = this.requestTimestamps[0];
      if (oldest === undefined || timestamp - oldest < this.rateWindowMs) break;
      this.requestTimestamps.shift();
    }
    if (this.requestTimestamps.length >= this.maxRequestsPerMinute) {
      throw new ElyxError(429, `Elyx rate limit exceeded (max ${this.maxRequestsPerMinute} requests per minute)`);
    }

    if (this.active >= this.maxActive) {
      if (this.queue.length >= this.maxQueued) {
        throw new ElyxError(429, "Elyx command queue is full");
      }
      this.requestTimestamps.push(timestamp);
      await new Promise<void>((resolveSlot) => {
        this.queue.push(resolveSlot);
      });
    } else {
      this.requestTimestamps.push(timestamp);
      this.active += 1;
    }

    try {
      return await work();
    } finally {
      const next = this.queue.shift();
      if (next) {
        next();
      } else {
        this.active -= 1;
      }
    }
  }

  private async invokeCli(args: readonly string[], timeoutMs: number, absFile?: string): Promise<ElyxExecResult> {
    assertReadOnlyArgs(args);
    return this.exec(this.binary, args, {
      cwd: findElyxProjectRoot(this.workspaceRoot, absFile),
      timeoutMs,
      maxBuffer: this.maxBufferBytes,
    });
  }

  async render(params: ElyxRenderParams): Promise<ElyxRenderResult> {
    const absFile = resolveElyxFile(this.workspaceRoot, params.file);
    if (params.ref !== undefined) assertSafeArgValue("ref", params.ref);

    const primaryContexts = normalizeContextArgs(params.theme, params.contexts, "appearance");
    const buildArgs = (ctxList: readonly string[]): string[] => {
      const next = ["render", absFile, "--no-annotations", "--scale", "2", "--max-size", "2880"];
      if (params.ref !== undefined) next.push("--ref", params.ref);
      for (const ctx of ctxList) next.push("--context", ctx);
      next.push("--output", "-");
      return next;
    };

    return this.runLimited(async () => {
      let result = await this.invokeCli(buildArgs(primaryContexts), this.renderTimeoutMs, absFile);
      if (result.errorCode === "ENOENT") {
        throw new ElyxError(409, "Elyx CLI binary not found");
      }
      // Fallback to legacy `theme=<value>` axis if the document does not define `appearance`.
      if (result.exitCode !== 0 && params.theme !== undefined && !params.theme.includes("=")) {
        const legacyContexts = normalizeContextArgs(params.theme, params.contexts, "theme");
        const legacyResult = await this.invokeCli(buildArgs(legacyContexts), this.renderTimeoutMs, absFile);
        if (legacyResult.exitCode === 0 && legacyResult.stdout.length > 0) {
          result = legacyResult;
        }
      }
      // Retry without --context if the document does not define any matching context axis.
      if (result.exitCode !== 0 && primaryContexts.length > 0) {
        const fallbackResult = await this.invokeCli(buildArgs([]), this.renderTimeoutMs, absFile);
        if (fallbackResult.exitCode === 0 && fallbackResult.stdout.length > 0) {
          result = fallbackResult;
        }
      }
      if (result.exitCode !== 0 || result.stdout.length === 0) {
        throw new ElyxError(422, formatCliError(result, "Elyx render failed"));
      }
      return {
        ok: true,
        mimeType: "image/png",
        base64: result.stdout.toString("base64"),
        bytes: result.stdout.length,
      };
    });
  }

  async tree(params: ElyxTreeParams): Promise<ElyxTreeResult> {
    const absFile = resolveElyxFile(this.workspaceRoot, params.file);
    if (params.ref !== undefined) assertSafeArgValue("ref", params.ref);
    const depth = params.depth ?? "full";
    if (depth !== "shallow" && depth !== "full") {
      throw new ElyxError(400, "depth must be 'shallow' or 'full'");
    }
    const primaryContexts = normalizeContextArgs(params.theme, params.contexts, "appearance");
    const buildArgs = (ctxList: readonly string[]): string[] => {
      const next = ["tree", absFile];
      if (params.ref !== undefined) next.push("--ref", params.ref);
      next.push("--depth", depth);
      for (const ctx of ctxList) next.push("--context", ctx);
      return next;
    };

    return this.runLimited(async () => {
      let result = await this.invokeCli(buildArgs(primaryContexts), this.renderTimeoutMs, absFile);
      if (result.errorCode === "ENOENT") {
        throw new ElyxError(409, "Elyx CLI binary not found");
      }
      if (result.exitCode !== 0 && primaryContexts.length > 0) {
        const fallback = await this.invokeCli(buildArgs([]), this.renderTimeoutMs, absFile);
        if (fallback.exitCode === 0) {
          result = fallback;
        }
      }
      if (result.exitCode !== 0) {
        throw new ElyxError(422, formatCliError(result, "Elyx tree failed"));
      }
      const parsed = parseJsonSafe(result.stdout);
      if (!parsed.ok) {
        throw new ElyxError(422, "Elyx tree returned invalid JSON");
      }
      return { tree: parsed.value };
    });
  }

  async tokens(params: ElyxTokensParams): Promise<ElyxTokensResult> {
    const absFile = resolveElyxFile(this.workspaceRoot, params.file);
    if (params.ref !== undefined) assertSafeArgValue("ref", params.ref);
    const primaryContexts = normalizeContextArgs(params.theme, params.contexts, "appearance");
    const buildArgs = (ctxList: readonly string[]): string[] => {
      const next = ["css", absFile];
      if (params.ref !== undefined) next.push("--ref", params.ref);
      for (const ctx of ctxList) next.push("--context", ctx);
      next.push("--format", "json");
      return next;
    };

    return this.runLimited(async () => {
      let result = await this.invokeCli(buildArgs(primaryContexts), this.renderTimeoutMs, absFile);
      if (result.errorCode === "ENOENT") {
        throw new ElyxError(409, "Elyx CLI binary not found");
      }
      if (result.exitCode !== 0 && primaryContexts.length > 0) {
        const fallback = await this.invokeCli(buildArgs([]), this.renderTimeoutMs, absFile);
        if (fallback.exitCode === 0) {
          result = fallback;
        }
      }
      if (result.exitCode !== 0) {
        throw new ElyxError(422, formatCliError(result, "Elyx tokens failed"));
      }
      const parsed = parseJsonSafe(result.stdout);
      if (!parsed.ok) {
        throw new ElyxError(422, "Elyx tokens returned invalid JSON");
      }
      return { tokens: parsed.value };
    });
  }

  async find(params: ElyxFindParams): Promise<ElyxFindResult> {
    const absFile = resolveElyxFile(this.workspaceRoot, params.file);
    if (params.ref !== undefined) assertSafeArgValue("ref", params.ref);
    if (params.at !== undefined) assertSafeCoordValue("at", params.at);
    if (params.in !== undefined) assertSafeCoordValue("in", params.in);
    if (params.ref === undefined && params.at === undefined && params.in === undefined) {
      throw new ElyxError(400, "find requires one of ref, at, or in");
    }
    const primaryContexts = normalizeContextArgs(params.theme, params.contexts, "appearance");
    const buildArgs = (ctxList: readonly string[]): string[] => {
      const next = ["find", absFile];
      if (params.ref !== undefined) next.push("--ref", params.ref);
      if (params.at !== undefined) next.push(`--at=${params.at}`);
      if (params.in !== undefined) next.push(`--in=${params.in}`);
      if (params.contain) next.push("--contain");
      if (params.clickThrough) next.push("--click-through");
      for (const ctx of ctxList) next.push("--context", ctx);
      return next;
    };

    return this.runLimited(async () => {
      let result = await this.invokeCli(buildArgs(primaryContexts), this.renderTimeoutMs, absFile);
      if (result.errorCode === "ENOENT") {
        throw new ElyxError(409, "Elyx CLI binary not found");
      }
      if (result.exitCode !== 0 && primaryContexts.length > 0) {
        const fallback = await this.invokeCli(buildArgs([]), this.renderTimeoutMs, absFile);
        if (fallback.exitCode === 0) {
          result = fallback;
        }
      }
      if (result.exitCode !== 0) {
        throw new ElyxError(422, formatCliError(result, "Elyx find failed"));
      }
      const parsed = parseJsonSafe(result.stdout);
      if (!parsed.ok) {
        throw new ElyxError(422, "Elyx find returned invalid JSON");
      }
      return { matches: parsed.value };
    });
  }

  async diagnostics(params: ElyxDiagnosticsParams = {}): Promise<ElyxDiagnosticsResult> {
    const absFile = params.file !== undefined ? resolveElyxFile(this.workspaceRoot, params.file) : undefined;
    const args: string[] = ["diagnostics"];
    if (absFile !== undefined) args.push(absFile);

    return this.runLimited(async () => {
      const result = await this.invokeCli(args, this.diagnosticsTimeoutMs, absFile);
      if (result.errorCode === "ENOENT") {
        throw new ElyxError(409, "Elyx CLI binary not found");
      }
      const parsed = parseJsonSafe(result.stdout);
      const issues = parsed.ok ? extractIssues(parsed.value) : undefined;

      if (!parsed.ok || issues === undefined) {
        return {
          status: "scan-failed",
          issues: [],
          error: formatCliError(result, "Elyx diagnostics scan failed"),
        };
      }

      if (issues.length > 0) {
        return {
          status: "issues",
          issues,
        };
      }

      if (result.exitCode !== 0) {
        return {
          status: "scan-failed",
          issues: [],
          error: formatCliError(result, "Elyx diagnostics exited non-zero without issues"),
        };
      }

      return {
        status: "clean",
        issues: [],
      };
    });
  }
}
