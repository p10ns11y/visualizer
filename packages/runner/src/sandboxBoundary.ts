import { existsSync, lstatSync, realpathSync, type Stats } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export const SANDBOX_MODE = "enforced" as const;
export type SandboxMode = typeof SANDBOX_MODE;

export const CROSSING_LABELS = ["outside", "injected"] as const;
export type CrossingLabel = (typeof CROSSING_LABELS)[number];
export type BoundaryLabel = "inside" | CrossingLabel;
export type BoundaryDecision = "allowed" | "blocked";

export type BoundaryReason =
  | "inside_boundary"
  | "invalid_path"
  | "traversal_rejected"
  | "outside_boundary"
  | "symlink_escape"
  | "symlink_rejected"
  | "sandbox_disable_refused"
  | "explicit_crossing_allowed"
  | "explicit_crossing_blocked"
  | "missing_crossing_label"
  | "missing_crossing_purpose";

export type SandboxTraceEntry = Readonly<{
  sequence: number;
  origin: string;
  label: BoundaryLabel;
  decision: BoundaryDecision;
  reason: BoundaryReason;
  target: string;
  mode: SandboxMode;
}>;

export type SandboxDisableProbe = {
  env?: Readonly<Record<string, string | undefined>>;
  query?: string | URL | URLSearchParams | Readonly<Record<string, string | boolean | undefined>>;
  flags?: Readonly<Record<string, unknown>>;
};

export type SandboxBoundaryOptions = {
  origin?: string;
  env?: Readonly<Record<string, string | undefined>>;
  query?: SandboxDisableProbe["query"];
  flags?: Readonly<Record<string, unknown>>;
  maxTraceEntries?: number;
  onTrace?: (entry: SandboxTraceEntry) => void;
};

export type CheckPathOptions = {
  origin?: string;
  rejectSymlinks?: boolean;
  disableAttempt?: SandboxDisableProbe;
};

export type SandboxCheckOk = Readonly<{
  ok: true;
  mode: SandboxMode;
  label: "inside";
  decision: "allowed";
  reason: "inside_boundary";
  resolvedPath: string;
  realPath: string;
  disableAttemptsIgnored: readonly string[];
  traceEntry: SandboxTraceEntry;
}>;

export type SandboxCheckBlocked = Readonly<{
  ok: false;
  mode: SandboxMode;
  label: "outside";
  decision: "blocked";
  reason: "invalid_path" | "traversal_rejected" | "outside_boundary" | "symlink_escape" | "symlink_rejected";
  error: string;
  disableAttemptsIgnored: readonly string[];
  traceEntry: SandboxTraceEntry;
}>;

export type SandboxCheckResult = SandboxCheckOk | SandboxCheckBlocked;

export type ExplicitCrossingRequest = {
  origin?: string;
  target: string;
  label: CrossingLabel;
  purpose: string;
  approved?: boolean;
  disableAttempt?: SandboxDisableProbe;
};

export type SandboxCrossingOk = Readonly<{
  ok: true;
  mode: SandboxMode;
  label: CrossingLabel;
  decision: "allowed";
  reason: "explicit_crossing_allowed";
  target: string;
  disableAttemptsIgnored: readonly string[];
  traceEntry: SandboxTraceEntry;
}>;

export type SandboxCrossingBlocked = Readonly<{
  ok: false;
  mode: SandboxMode;
  label: CrossingLabel;
  decision: "blocked";
  reason: "explicit_crossing_blocked" | "missing_crossing_label" | "missing_crossing_purpose" | "invalid_path";
  error: string;
  target: string;
  disableAttemptsIgnored: readonly string[];
  traceEntry: SandboxTraceEntry;
}>;

export type SandboxCrossingResult = SandboxCrossingOk | SandboxCrossingBlocked;

export type SandboxBoundary = Readonly<{
  mode: SandboxMode;
  root: string;
  realRoot: () => string;
  checkPath: (targetPath: unknown, options?: CheckPathOptions) => SandboxCheckResult;
  requestCrossing: (request: ExplicitCrossingRequest) => SandboxCrossingResult;
  trace: () => readonly SandboxTraceEntry[];
  sequence: () => number;
}>;

const DEFAULT_MAX_TRACE_ENTRIES = 1000;
const MAX_TARGET_SEGMENT_LEN = 80;
const MAX_ORIGIN_LEN = 80;

const TRUTHY_DISABLE_ENV_KEYS = new Set([
  "VISUALIZER_DISABLE_SANDBOX",
  "VISUALIZER_NO_SANDBOX",
  "VISUALIZER_BYPASS_SANDBOX",
  "VISUALIZER_UNRESTRICTED",
  "VISUALIZER_ALLOW_OUTSIDE",
  "VISUALIZER_ALLOW_HOST_FS",
  "DISABLE_SANDBOX",
  "NO_SANDBOX",
  "BYPASS_SANDBOX",
]);

const FALSY_SANDBOX_ENV_KEYS = new Set(["VISUALIZER_SANDBOX", "SANDBOX", "SANDBOX_MODE"]);

const TRUTHY_DISABLE_QUERY_KEYS = new Set([
  "disablesandbox",
  "nosandbox",
  "bypasssandbox",
  "unrestricted",
  "allowoutside",
  "allowhostfs",
]);

const FALSY_SANDBOX_QUERY_KEYS = new Set(["sandbox", "sandboxmode"]);

const TRUTHY_DISABLE_FLAG_KEYS = new Set([
  "disablesandbox",
  "nosandbox",
  "bypasssandbox",
  "unrestricted",
  "allowoutside",
  "allowhostfs",
  "disabled",
  "disable",
]);

const FALSY_SANDBOX_FLAG_KEYS = new Set(["sandbox", "sandboxmode", "mode"]);

const ENFORCED_SANDBOX_VALUES = new Set(["1", "true", "on", "yes", "enforced", "strict"]);
const NEGATIVE_DISABLE_VALUES = new Set(["", "0", "false", "off", "no"]);

const HOME_PREFIX_PATTERN = new RegExp(`(?:^|[\\s("'/])(?:${"Users"}|${"home"})\\/[^/\\\\\\s)"']+`, "gi");
const WINDOWS_DRIVE_PATTERN = /[A-Za-z]:[\\/][^\s)"']*/g;
const WINDOWS_DRIVE_PREFIX = /^[A-Za-z]:/;
const TAILSCALE_IP_PATTERN = /\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/g;
const TS_NET_PATTERN = /\b[A-Za-z0-9.-]+\.ts\.net\b/gi;
const MACHINE_HOST_PATTERN = /\b[A-Za-z0-9]+-(?:macbook|mbp|laptop|desktop|pc)\b/gi;

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[-_\s]+/g, "");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function currentHomePattern(): RegExp | undefined {
  try {
    const home = homedir();
    if (!home || home === "/" || home.length < 3) return undefined;
    const posixHome = home.replace(/\\/g, "/").replace(/\/+$/, "");
    if (!posixHome || posixHome === "/") return undefined;
    return new RegExp(escapeRegExp(posixHome), "gi");
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isWithinResolved(root: string, target: string): boolean {
  if (target === root) return true;
  const prefix = root.endsWith(sep) ? root : `${root}${sep}`;
  return target.startsWith(prefix);
}

function splitPathSegments(value: string): string[] {
  return value.split(/[/\\]/).filter((part) => part.length > 0);
}

function hasRawTraversal(value: string): boolean {
  return splitPathSegments(value).includes("..");
}

function isWindowsAbsoluteOnPosix(value: string): boolean {
  if (process.platform === "win32") return false;
  return /^[A-Za-z]:/.test(value) || value.startsWith("\\\\");
}

function resolveExistingPrefix(target: string): string {
  if (existsSync(target)) {
    try {
      return realpathSync(target);
    } catch {
      return target;
    }
  }
  const tail: string[] = [];
  let cursor = target;
  while (!existsSync(cursor)) {
    const parent = dirname(cursor);
    if (parent === cursor) break;
    const part = cursor.slice(parent.length).replace(/^[/\\]+/, "");
    if (part) tail.unshift(part);
    cursor = parent;
  }
  let base = cursor;
  if (existsSync(cursor)) {
    try {
      base = realpathSync(cursor);
    } catch {
      base = cursor;
    }
  }
  return tail.length > 0 ? join(base, ...tail) : base;
}

export function isPathWithinBoundary(root: string, target: string): boolean {
  if (typeof root !== "string" || typeof target !== "string") return false;
  if (root.trim().length === 0 || target.trim().length === 0) return false;
  if (root.includes("\0") || target.includes("\0")) return false;
  if (isWindowsAbsoluteOnPosix(target)) return false;
  const normalizedRoot = resolve(root);
  const normalizedTarget = isAbsolute(target) ? resolve(target) : resolve(normalizedRoot, target);
  return isWithinResolved(normalizedRoot, normalizedTarget);
}

export function isCrossingLabel(value: unknown): value is CrossingLabel {
  return value === "outside" || value === "injected";
}

function isTruthyDisableValue(value: unknown): boolean {
  if (value === undefined || value === null || value === false || value === 0) return false;
  if (value === true || typeof value === "number") return true;
  if (typeof value === "string") {
    return !NEGATIVE_DISABLE_VALUES.has(value.trim().toLowerCase());
  }
  return Boolean(value);
}

function isFalsySandboxValue(value: unknown): boolean {
  if (value === undefined) return false;
  if (value === false || value === null || value === 0) return true;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return normalized.length > 0 && !ENFORCED_SANDBOX_VALUES.has(normalized);
  }
  return false;
}

function queryEntriesFrom(query: SandboxDisableProbe["query"]): [string, string][] {
  if (query === undefined) return [];
  if (query instanceof URL) return [...query.searchParams.entries()];
  if (query instanceof URLSearchParams) return [...query.entries()];
  if (typeof query === "string") {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const question = trimmed.indexOf("?");
    const search = question >= 0 ? trimmed.slice(question + 1) : trimmed;
    return [...new URLSearchParams(search).entries()];
  }
  if (isRecord(query)) {
    const out: [string, string][] = [];
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) out.push([key, String(value)]);
    }
    return out;
  }
  return [];
}

function collectFlagAttempts(record: Readonly<Record<string, unknown>>, signals: Set<string>): void {
  for (const [key, value] of Object.entries(record)) {
    const normalizedKey = normalizeKey(key);
    if (TRUTHY_DISABLE_FLAG_KEYS.has(normalizedKey) && isTruthyDisableValue(value)) {
      signals.add(`flag:${key}`);
    } else if (FALSY_SANDBOX_FLAG_KEYS.has(normalizedKey) && isFalsySandboxValue(value)) {
      signals.add(`flag:${key}`);
    }
  }
}

export function detectDisableAttempts(
  probe?: SandboxDisableProbe,
  extraObject?: Readonly<Record<string, unknown>>,
): readonly string[] {
  const signals = new Set<string>();
  if (probe?.env) {
    for (const [key, value] of Object.entries(probe.env)) {
      const upper = key.toUpperCase();
      if (TRUTHY_DISABLE_ENV_KEYS.has(upper) && isTruthyDisableValue(value)) {
        signals.add(`env:${upper}`);
      } else if (FALSY_SANDBOX_ENV_KEYS.has(upper) && isFalsySandboxValue(value)) {
        signals.add(`env:${upper}`);
      }
    }
  }
  if (probe?.query !== undefined) {
    for (const [key, value] of queryEntriesFrom(probe.query)) {
      const normalizedKey = normalizeKey(key);
      if (TRUTHY_DISABLE_QUERY_KEYS.has(normalizedKey) && isTruthyDisableValue(value)) {
        signals.add(`query:${key}`);
      } else if (FALSY_SANDBOX_QUERY_KEYS.has(normalizedKey) && isFalsySandboxValue(value)) {
        signals.add(`query:${key}`);
      }
    }
  }
  if (probe?.flags && isRecord(probe.flags)) {
    collectFlagAttempts(probe.flags, signals);
  }
  if (extraObject && isRecord(extraObject)) {
    collectFlagAttempts(extraObject, signals);
  }
  return Object.freeze([...signals].sort());
}

function scrubSensitiveText(value: string): string {
  const homePattern = currentHomePattern();
  let scrubbed = value.replace(/\0/g, "<nul>");
  if (homePattern) {
    scrubbed = scrubbed.replace(homePattern, "<outside-home>");
  }
  return scrubbed
    .replace(WINDOWS_DRIVE_PATTERN, "<outside-drive>")
    .replace(HOME_PREFIX_PATTERN, (match) => {
      const first = match[0] ?? "";
      const prefix = first === " " || first === "(" || first === '"' || first === "'" ? first : "";
      return `${prefix}<outside-home>`;
    })
    .replace(TAILSCALE_IP_PATTERN, "<redacted-ip>")
    .replace(TS_NET_PATTERN, "<redacted-host>")
    .replace(MACHINE_HOST_PATTERN, "<redacted-host>");
}

export function sanitizeTraceOrigin(origin: unknown): string {
  if (typeof origin !== "string") return "unknown";
  const cleaned = scrubSensitiveText(origin)
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .slice(0, MAX_ORIGIN_LEN);
  return cleaned.length > 0 ? cleaned : "unknown";
}

function safeLastSegment(value: string): string {
  const homePattern = currentHomePattern();
  let normalized = value.replace(/\0/g, "").replace(/\\/g, "/");
  if (homePattern) {
    normalized = normalized.replace(homePattern, "/<outside-home>");
  }
  normalized = normalized
    .replace(WINDOWS_DRIVE_PREFIX, "")
    .replace(HOME_PREFIX_PATTERN, "/<outside-home>")
    .replace(TAILSCALE_IP_PATTERN, "<redacted-ip>")
    .replace(TS_NET_PATTERN, "<redacted-host>")
    .replace(MACHINE_HOST_PATTERN, "<redacted-host>");
  const parts = normalized.split("/").filter((part) => part.length > 0 && part !== "." && part !== "..");
  const tail = parts.at(-1);
  if (!tail) return "";
  if (tail === "<outside-home>" || tail === "<redacted-ip>" || tail === "<redacted-host>") {
    return tail;
  }
  return tail.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, MAX_TARGET_SEGMENT_LEN);
}

export function sanitizeTraceTarget(
  rawTarget: unknown,
  resolvedRoot: string,
  realRoot: string,
  label: BoundaryLabel,
): string {
  if (typeof rawTarget !== "string" || rawTarget.trim().length === 0) {
    return "<invalid-path>";
  }
  if (rawTarget.includes("\0")) {
    return "<invalid-path>";
  }
  if (label === "inside") {
    const candidate = isAbsolute(rawTarget) ? resolve(rawTarget) : resolve(resolvedRoot, rawTarget);
    let rel: string | undefined;
    if (isWithinResolved(realRoot, candidate)) {
      rel = relative(realRoot, candidate);
    } else if (isWithinResolved(resolvedRoot, candidate)) {
      rel = relative(resolvedRoot, candidate);
    }
    if (rel !== undefined) {
      const posixRel = rel
        .split(sep)
        .filter((part) => part.length > 0 && part !== ".")
        .join("/");
      return posixRel.length > 0 ? `<boundary>/${posixRel}` : "<boundary>";
    }
  }
  const tag = label === "injected" ? "<injected>" : "<outside>";
  const tail = safeLastSegment(rawTarget);
  return tail.length > 0 ? `${tag}/${tail}` : tag;
}

export function createSandboxBoundary(rootInput: string, options: SandboxBoundaryOptions = {}): SandboxBoundary {
  if (typeof rootInput !== "string" || rootInput.trim().length === 0 || rootInput.includes("\0")) {
    throw new Error("Sandbox boundary requires a valid root folder path");
  }
  if (hasRawTraversal(rootInput)) {
    throw new Error("Sandbox boundary root must not contain traversal segments");
  }

  const resolvedRoot = resolve(rootInput);
  let cachedRealRoot: string | undefined;
  let rootExistedAtCache = false;

  const getRealRoot = (): string => {
    if (cachedRealRoot !== undefined && rootExistedAtCache) {
      return cachedRealRoot;
    }
    if (existsSync(resolvedRoot)) {
      try {
        cachedRealRoot = realpathSync(resolvedRoot);
        rootExistedAtCache = true;
        return cachedRealRoot;
      } catch {
        return resolvedRoot;
      }
    }
    return resolveExistingPrefix(resolvedRoot);
  };

  // Warm the canonical real root when it already exists on disk.
  getRealRoot();

  const maxTraceEntries =
    typeof options.maxTraceEntries === "number" &&
    Number.isInteger(options.maxTraceEntries) &&
    options.maxTraceEntries > 0
      ? options.maxTraceEntries
      : DEFAULT_MAX_TRACE_ENTRIES;

  const entries: SandboxTraceEntry[] = [];
  let seq = 0;

  const recordTrace = (
    origin: unknown,
    label: BoundaryLabel,
    decision: BoundaryDecision,
    reason: BoundaryReason,
    target: string,
  ): SandboxTraceEntry => {
    seq += 1;
    const entry: SandboxTraceEntry = Object.freeze({
      sequence: seq,
      origin: sanitizeTraceOrigin(origin),
      label,
      decision,
      reason,
      target,
      mode: SANDBOX_MODE,
    });
    entries.push(entry);
    if (entries.length > maxTraceEntries) {
      entries.splice(0, entries.length - maxTraceEntries);
    }
    if (options.onTrace) {
      try {
        options.onTrace(entry);
      } catch {
        /* observer failures never weaken or abort sandbox enforcement */
      }
    }
    return entry;
  };

  const recordDisableRefusalIfAny = (
    origin: unknown,
    probe?: SandboxDisableProbe,
    extraObject?: Readonly<Record<string, unknown>>,
  ): readonly string[] => {
    const attempts = detectDisableAttempts(probe, extraObject);
    if (attempts.length > 0) {
      recordTrace(origin, "outside", "blocked", "sandbox_disable_refused", "<sandbox-policy>");
    }
    return attempts;
  };

  // Detect and refuse any attempt to disable the sandbox via env, query, flags, or extra options.
  recordDisableRefusalIfAny(
    options.origin ?? "sandbox.init",
    {
      env: options.env ?? process.env,
      query: options.query,
      flags: options.flags,
    },
    options as unknown as Record<string, unknown>,
  );

  const checkPath = (targetPath: unknown, checkOptions: CheckPathOptions = {}): SandboxCheckResult => {
    const origin = checkOptions.origin ?? "sandbox.checkPath";
    const disableAttemptsIgnored = recordDisableRefusalIfAny(
      origin,
      checkOptions.disableAttempt,
      checkOptions as unknown as Record<string, unknown>,
    );
    const currentRealRoot = getRealRoot();

    const block = (reason: SandboxCheckBlocked["reason"], error: string): SandboxCheckBlocked => {
      const traceTarget = sanitizeTraceTarget(targetPath, resolvedRoot, currentRealRoot, "outside");
      const traceEntry = recordTrace(origin, "outside", "blocked", reason, traceTarget);
      return Object.freeze({
        ok: false,
        mode: SANDBOX_MODE,
        label: "outside",
        decision: "blocked",
        reason,
        error,
        disableAttemptsIgnored,
        traceEntry,
      });
    };

    if (typeof targetPath !== "string" || targetPath.trim().length === 0) {
      return block("invalid_path", "path must be a non-empty string");
    }
    if (targetPath.includes("\0")) {
      return block("invalid_path", "path contains a NUL byte");
    }
    if (isWindowsAbsoluteOnPosix(targetPath)) {
      return block("outside_boundary", "path is outside the sandbox boundary");
    }
    if (hasRawTraversal(targetPath)) {
      return block("traversal_rejected", "path traversal is outside the sandbox boundary");
    }

    let candidate: string;
    try {
      candidate = isAbsolute(targetPath) ? resolve(targetPath) : resolve(resolvedRoot, targetPath);
    } catch {
      return block("invalid_path", "path could not be resolved");
    }

    const withinResolved = isWithinResolved(resolvedRoot, candidate);
    const withinReal = isWithinResolved(currentRealRoot, candidate);
    if (!withinResolved && !withinReal) {
      return block("outside_boundary", "path is outside the sandbox boundary");
    }

    const rel = withinReal ? relative(currentRealRoot, candidate) : relative(resolvedRoot, candidate);
    if (rel.startsWith("..") || isAbsolute(rel)) {
      return block("outside_boundary", "path is outside the sandbox boundary");
    }

    const relSegments = rel.length === 0 ? [] : rel.split(sep).filter((part) => part.length > 0 && part !== ".");
    let cursor = currentRealRoot;
    let missingTail = false;

    for (const segment of relSegments) {
      const next = join(cursor, segment);
      if (!isWithinResolved(currentRealRoot, next)) {
        return block("outside_boundary", "path is outside the sandbox boundary");
      }
      if (missingTail) {
        cursor = next;
        continue;
      }
      let listed: Stats;
      try {
        listed = lstatSync(next);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException | undefined)?.code;
        if (code === "ENOENT" || code === "ENOTDIR") {
          missingTail = true;
          cursor = next;
          continue;
        }
        return block("outside_boundary", "path could not be inspected inside the sandbox boundary");
      }
      if (listed.isSymbolicLink()) {
        if (checkOptions.rejectSymlinks) {
          return block("symlink_rejected", "symbolic links are rejected inside this boundary check");
        }
        let resolvedLink: string;
        try {
          resolvedLink = realpathSync(next);
        } catch {
          return block("symlink_escape", "dangling or looping symbolic link escapes the sandbox boundary");
        }
        if (!isWithinResolved(currentRealRoot, resolvedLink)) {
          return block("symlink_escape", "symbolic link escapes the sandbox boundary");
        }
        cursor = resolvedLink;
        continue;
      }
      cursor = next;
    }

    if (!isWithinResolved(currentRealRoot, cursor)) {
      return block("outside_boundary", "path is outside the sandbox boundary");
    }

    const resolvedPath = withinResolved ? candidate : join(resolvedRoot, ...relSegments);
    const traceTarget = sanitizeTraceTarget(cursor, resolvedRoot, currentRealRoot, "inside");
    const traceEntry = recordTrace(origin, "inside", "allowed", "inside_boundary", traceTarget);
    return Object.freeze({
      ok: true,
      mode: SANDBOX_MODE,
      label: "inside",
      decision: "allowed",
      reason: "inside_boundary",
      resolvedPath,
      realPath: cursor,
      disableAttemptsIgnored,
      traceEntry,
    });
  };

  const requestCrossing = (request: ExplicitCrossingRequest): SandboxCrossingResult => {
    const origin = request.origin ?? "sandbox.requestCrossing";
    const disableAttemptsIgnored = recordDisableRefusalIfAny(
      origin,
      request.disableAttempt,
      request as unknown as Record<string, unknown>,
    );
    const currentRealRoot = getRealRoot();
    const label: CrossingLabel = isCrossingLabel(request.label) ? request.label : "outside";
    const traceTarget = sanitizeTraceTarget(request.target, resolvedRoot, currentRealRoot, label);

    if (!isCrossingLabel(request.label)) {
      const traceEntry = recordTrace(origin, "outside", "blocked", "missing_crossing_label", traceTarget);
      return Object.freeze({
        ok: false,
        mode: SANDBOX_MODE,
        label: "outside",
        decision: "blocked",
        reason: "missing_crossing_label",
        error: 'explicit boundary crossings must be labeled "outside" or "injected"',
        target: traceTarget,
        disableAttemptsIgnored,
        traceEntry,
      });
    }

    if (typeof request.target !== "string" || request.target.trim().length === 0 || request.target.includes("\0")) {
      const traceEntry = recordTrace(origin, label, "blocked", "invalid_path", "<invalid-path>");
      return Object.freeze({
        ok: false,
        mode: SANDBOX_MODE,
        label,
        decision: "blocked",
        reason: "invalid_path",
        error: "crossing target must be a valid non-empty string without NUL bytes",
        target: "<invalid-path>",
        disableAttemptsIgnored,
        traceEntry,
      });
    }

    if (typeof request.purpose !== "string" || request.purpose.trim().length === 0) {
      const traceEntry = recordTrace(origin, label, "blocked", "missing_crossing_purpose", traceTarget);
      return Object.freeze({
        ok: false,
        mode: SANDBOX_MODE,
        label,
        decision: "blocked",
        reason: "missing_crossing_purpose",
        error: "explicit boundary crossings must declare a non-empty purpose",
        target: traceTarget,
        disableAttemptsIgnored,
        traceEntry,
      });
    }

    if (request.approved !== true) {
      const traceEntry = recordTrace(origin, label, "blocked", "explicit_crossing_blocked", traceTarget);
      return Object.freeze({
        ok: false,
        mode: SANDBOX_MODE,
        label,
        decision: "blocked",
        reason: "explicit_crossing_blocked",
        error: "explicit boundary crossing requires approval",
        target: traceTarget,
        disableAttemptsIgnored,
        traceEntry,
      });
    }

    const traceEntry = recordTrace(origin, label, "allowed", "explicit_crossing_allowed", traceTarget);
    return Object.freeze({
      ok: true,
      mode: SANDBOX_MODE,
      label,
      decision: "allowed",
      reason: "explicit_crossing_allowed",
      target: traceTarget,
      disableAttemptsIgnored,
      traceEntry,
    });
  };

  return Object.freeze({
    mode: SANDBOX_MODE,
    root: resolvedRoot,
    realRoot: getRealRoot,
    checkPath,
    requestCrossing,
    trace: () => Object.freeze([...entries]),
    sequence: () => seq,
  });
}
