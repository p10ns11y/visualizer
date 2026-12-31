import { appendFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, isAbsolute, join, parse as parsePath, resolve } from "node:path";
import type { JourneyPathStepId } from "@p10ns11y/sdk";
import { createSandboxBoundary, type SandboxBoundary } from "./sandboxBoundary";

// Sandbox permission policy, design-skill discovery, and persistent failure logging for real-SI journeys.
// Safe tool calls strictly inside the app folder are auto-allowed (always allow_once, never allow_always).
// Any path outside the app folder or irreversible action requires explicit human consent.

export type JourneyToolCallPayload = {
  toolCallId?: string;
  title?: string;
  kind?: string;
  locations?: Array<{ path?: string }>;
  rawInput?: Record<string, unknown>;
  content?: Array<{ type?: string; path?: string }>;
};

export type JourneyToolPermissionDecision =
  | { decision: "allow"; reason: string }
  | {
      decision: "consent";
      reason: string;
      scope: "outside" | "sandbox";
      risk: "irreversible";
      title: string;
      detail: string;
      command: string;
    };

export type SkillSummary = {
  name: string;
  description: string;
  rootLabel: string;
};

export type JourneyPermissionPolicyOptions = {
  /** Read-only directories where installed agent skills live (e.g. ~/.agents/skills, ~/.opencode/skills). */
  readOnlySkillRoots?: readonly string[];
  /** Operator-configured additional allowed directories (e.g. via VISUALIZER_ALLOWED_PATHS). */
  allowedPaths?: readonly string[];
  /** Read/execute-only Playwright browser cache roots (e.g. ~/.cache/ms-playwright). */
  playwrightCacheRoots?: readonly string[];
};

const READ_ONLY_KINDS = new Set(["read", "search", "think", "list", "glob", "grep"]);
const MUTATING_KINDS = new Set(["edit", "write", "delete", "move"]);
const NON_FS_SAFE_TOOLS = new Set(["todowrite", "todoread", "plan", "think", "skill"]);

const CMD_POS = String.raw`(?:^|(?:&&|\|\||[;|\n` + "`" + String.raw`]|\$\()\s*)`;

const IRREVERSIBLE_COMMAND_PATTERNS: ReadonlyArray<{ re: RegExp; label: string }> = [
  {
    re: new RegExp(`${CMD_POS}git\\s+(?:push|reset\\s+--hard|clean\\s+-[a-z]*f|branch\\s+-D|tag\\s+-d)\\b`, "i"),
    label: "irreversible git operation",
  },
  {
    re: new RegExp(`${CMD_POS}(?:npm|pnpm|yarn|bun)\\s+(?:publish|unpublish|deprecate|login|token)\\b`, "i"),
    label: "package registry mutation",
  },
  {
    re: new RegExp(
      `${CMD_POS}(?:sudo|su|doas|chmod|chown|chgrp|systemctl|service|shutdown|reboot|poweroff|mkfs|fdisk|dd)\\b`,
      "i",
    ),
    label: "system administration command",
  },
  {
    re: new RegExp(
      `${CMD_POS}(?:docker|podman|kubectl|helm|terraform|pulumi|aws|gcloud|az|gh|vercel|netlify|flyctl)\\b`,
      "i",
    ),
    label: "external cloud or host CLI",
  },
  {
    re: new RegExp(`${CMD_POS}wrangler\\s+deploy\\b`, "i"),
    label: "external cloud deployment",
  },
  { re: new RegExp(`${CMD_POS}(?:ssh|scp|sftp|rsync|nc|netcat|telnet)\\b`, "i"), label: "remote host access" },
  { re: new RegExp(`${CMD_POS}(?:killall|pkill)\\b`, "i"), label: "host process termination" },
  { re: /\b(?:curl|wget)\b[^|]*\|\s*(?:ba|z|da)?sh\b/i, label: "piped remote script execution" },
  {
    re: new RegExp(`${CMD_POS}rm\\s+-[a-z]*r[a-z]*f[a-z]*\\s+(?:\\/|~|\\$HOME|\\$\\{HOME\\})`, "i"),
    label: "destructive delete outside project",
  },
  {
    re: new RegExp(`${CMD_POS}rm\\s+-[a-z]*f[a-z]*r[a-z]*\\s+(?:\\/|~|\\$HOME|\\$\\{HOME\\})`, "i"),
    label: "destructive delete outside project",
  },
];

const HOST_ABS_PATH_PREFIX =
  /^\/(?:etc|home|Users|root|var|usr|opt|sys|proc|tmp|mnt|media|srv|bin|sbin|lib|lib64|boot|dev|private|Volumes)(?:\/|$)/;

const SENSITIVE_PATH_PATTERN =
  /(?:^|\/)(?:\.ssh|\.gnupg|\.aws|\.kube|\.config\/gh|id_rsa|id_ed25519|shadow|passwd)(?:\/|$)/i;

const SAFE_SYSTEM_BROWSER_PATHS = new Set([
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/local/bin/chromium",
  "/usr/lib/chromium/chromium",
]);

function isSafeSystemBrowserPath(targetPath: string): boolean {
  if (!isAbsolute(targetPath) || targetPath.split(/[\\/]/).includes("..")) return false;
  return SAFE_SYSTEM_BROWSER_PATHS.has(resolve(targetPath));
}

function isBrowserPathWriteSegment(seg: string, browserPath: string): boolean {
  const escaped = browserPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (new RegExp(`>\\s*["']?${escaped}(?:["'\\s;&|]|$)`).test(seg)) return true;
  if (new RegExp(`\\b(?:rm|mv|cp|touch|mkdir|rmdir|truncate|tee|dd|install|ln|chmod|chown)\\b[^\\n]*${escaped}`).test(seg))
    return true;
  if (new RegExp(`\\bfind\\b[^\\n]*${escaped}[^\\n]*\\s-(?:delete|exec|execdir|ok|okdir)\\b`).test(seg)) return true;
  return false;
}

export function defaultPlaywrightBrowserCacheRoots(env: NodeJS.ProcessEnv = process.env): string[] {
  const home = env.HOME || env.USERPROFILE || homedir();
  const candidates = [
    join(home, ".cache", "ms-playwright"),
    join(home, "Library", "Caches", "ms-playwright"),
    join(home, "AppData", "Local", "ms-playwright"),
  ];
  const xdgCache = env.XDG_CACHE_HOME?.trim();
  if (
    xdgCache &&
    isAbsolute(xdgCache) &&
    !xdgCache.split(/[\\/]/).includes("..") &&
    parsePath(resolve(xdgCache)).root !== resolve(xdgCache) &&
    !SENSITIVE_PATH_PATTERN.test(resolve(xdgCache))
  ) {
    candidates.push(join(resolve(xdgCache), "ms-playwright"));
  }
  return [...new Set(candidates.map((dir) => resolve(dir)))];
}

function expandHomeCandidatePath(targetPath: string, env: NodeJS.ProcessEnv = process.env): string | null {
  if (!targetPath || targetPath.split(/[\\/]/).includes("..")) return null;
  const home = env.HOME || env.USERPROFILE || homedir();
  let expanded = targetPath;
  if (targetPath === "~") {
    expanded = home;
  } else if (targetPath.startsWith("~/")) {
    expanded = join(home, targetPath.slice(2));
  } else if (targetPath.startsWith("$HOME/")) {
    expanded = join(home, targetPath.slice(6));
  } else if (targetPath.startsWith("${HOME}/")) {
    expanded = join(home, targetPath.slice(8));
  }
  if (expanded.includes("$") || !isAbsolute(expanded)) return null;
  if (SENSITIVE_PATH_PATTERN.test(expanded)) return null;
  return resolve(expanded);
}

function isWithinPlaywrightBrowserCache(
  targetPath: string,
  cacheRoots: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (cacheRoots.length === 0) return false;
  const expanded = expandHomeCandidatePath(targetPath, env);
  if (!expanded) return false;
  for (const root of cacheRoots) {
    try {
      const cacheBoundary = createSandboxBoundary(root, { origin: "journey.playwright.cache" });
      if (cacheBoundary.checkPath(expanded, { origin: "journey.playwright.cache" }).ok) {
        return true;
      }
    } catch {
      // skip invalid root
    }
  }
  return false;
}

export function redactHostPaths(text: string): string {
  let out = text;
  try {
    const home = homedir().replace(/\\/g, "/").replace(/\/+$/, "");
    if (home && home.length > 2) {
      out = out.split(home).join("<home>");
      const homeNoLead = home.replace(/^\/+/, "");
      if (homeNoLead && homeNoLead.length > 2) {
        out = out.split(homeNoLead).join("<home>");
      }
    }
  } catch {
    // ignore
  }
  return out
    .replace(/\/?(?:Users|home)\/[^/\s"'`]+/g, "<home>")
    .replace(/[A-Za-z]:\\Users\\[^\\\s"'`]+/g, "<home>")
    .replace(/\/?tmp\/visualizer-[A-Za-z0-9._-]+/g, "<sandbox-tmp>");
}

export function defaultReadOnlySkillRoots(env: NodeJS.ProcessEnv = process.env, cwd = process.cwd()): string[] {
  const home = env.HOME || env.USERPROFILE || homedir();
  const candidates = [
    join(home, ".agents", "skills"),
    join(home, ".opencode", "skills"),
    join(cwd, ".agents", "skills"),
  ];
  const existing: string[] = [];
  for (const dir of candidates) {
    try {
      if (existsSync(dir)) existing.push(resolve(dir));
    } catch {
      // ignore
    }
  }
  return [...new Set(existing)];
}

export function discoverLocalDesignSkills(
  options: { env?: NodeJS.ProcessEnv; cwd?: string; roots?: readonly string[] } = {},
): SkillSummary[] {
  const roots = options.roots ?? defaultReadOnlySkillRoots(options.env, options.cwd);
  const preferredNames = [
    "impeccable",
    "design-principles",
    "semantic-markup-css",
    "ui-sdk",
    "elyx",
    "elyx-code",
    "layout-content-view",
  ];
  const found = new Map<string, SkillSummary>();
  for (const root of roots) {
    let entries;
    try {
      entries = readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    const rootLabel = root.includes(".opencode")
      ? "opencode-skills"
      : root.includes(".agents")
        ? "agent-skills"
        : "skills";
    for (const entry of entries) {
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      const name = entry.name;
      if (!preferredNames.includes(name) || found.has(name)) continue;
      const skillFile = join(root, name, "SKILL.md");
      if (!existsSync(skillFile)) continue;
      let description = "";
      try {
        const text = readFileSync(skillFile, "utf8").slice(0, 1400);
        const match = text.match(/description:\s*["']?([^\n"']+)["']?/i);
        description = match?.[1]?.trim().slice(0, 180) ?? "";
      } catch {
        // ignore unreadable skill description
      }
      found.set(name, { name, description, rootLabel });
    }
  }
  return preferredNames.map((n) => found.get(n)).filter((s): s is SkillSummary => Boolean(s));
}

export const VISUALIZER_SCRATCH_DIR_NAME = ".visualizer-scratch";

function resolveGitExcludeFile(startDir: string): string | null {
  let dir = resolve(startDir);
  while (true) {
    const dotGit = join(dir, ".git");
    if (existsSync(dotGit)) {
      try {
        const st = lstatSync(dotGit);
        let gitDir = dotGit;
        if (st.isFile()) {
          const raw = readFileSync(dotGit, "utf8");
          const match = raw.match(/^\s*gitdir:\s*(.+?)\s*$/m);
          if (!match?.[1]) return null;
          gitDir = resolve(dir, match[1]);
        }
        if (!existsSync(gitDir)) return null;
        const commonDirPath = join(gitDir, "commondir");
        if (existsSync(commonDirPath)) {
          const commonRel = readFileSync(commonDirPath, "utf8").trim();
          if (commonRel) {
            const commonResolved = resolve(gitDir, commonRel);
            if (existsSync(commonResolved)) gitDir = commonResolved;
          }
        }
        return join(gitDir, "info", "exclude");
      } catch {
        return null;
      }
    }
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export function ensureSandboxScratchDir(appRoot: string): string {
  const scratchDir = resolve(appRoot, VISUALIZER_SCRATCH_DIR_NAME);
  mkdirSync(scratchDir, { recursive: true });
  const excludeFile = resolveGitExcludeFile(appRoot);
  if (excludeFile) {
    try {
      mkdirSync(dirname(excludeFile), { recursive: true });
      const existing = existsSync(excludeFile) ? readFileSync(excludeFile, "utf8") : "";
      const lines = existing.split(/\r?\n/).map((line) => line.trim());
      const alreadyIgnored = lines.some(
        (line) =>
          line === VISUALIZER_SCRATCH_DIR_NAME ||
          line === `${VISUALIZER_SCRATCH_DIR_NAME}/` ||
          line === `/${VISUALIZER_SCRATCH_DIR_NAME}` ||
          line === `/${VISUALIZER_SCRATCH_DIR_NAME}/`,
      );
      if (!alreadyIgnored) {
        const prefix = existing.length > 0 && !existing.endsWith("\n") ? "\n" : "";
        appendFileSync(excludeFile, `${prefix}${VISUALIZER_SCRATCH_DIR_NAME}/\n`, "utf8");
      }
    } catch {
      // Non-fatal if git info/exclude is read-only.
    }
  }
  return scratchDir;
}

function expandScratchDirVar(token: string, boundaryRoot: string): string {
  const scratchRoot = join(boundaryRoot, VISUALIZER_SCRATCH_DIR_NAME);
  if (token === "$VISUALIZER_SCRATCH_DIR" || token === "${VISUALIZER_SCRATCH_DIR}") {
    return scratchRoot;
  }
  if (token.startsWith("$VISUALIZER_SCRATCH_DIR/")) {
    return `${scratchRoot}${token.slice("$VISUALIZER_SCRATCH_DIR".length)}`;
  }
  if (token.startsWith("${VISUALIZER_SCRATCH_DIR}/")) {
    return `${scratchRoot}${token.slice("${VISUALIZER_SCRATCH_DIR}".length)}`;
  }
  return token;
}

export function defaultAllowedPaths(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = env.VISUALIZER_ALLOWED_PATHS;
  if (!raw || typeof raw !== "string") return [];
  const allowed: string[] = [];
  for (const part of raw.split(delimiter)) {
    const trimmed = part.trim();
    if (!trimmed || !isAbsolute(trimmed)) continue;
    if (trimmed.split(/[\\/]/).includes("..")) continue;
    const resolved = resolve(trimmed);
    if (parsePath(resolved).root === resolved) continue;
    if (SENSITIVE_PATH_PATTERN.test(resolved)) continue;
    try {
      if (existsSync(resolved)) allowed.push(resolved);
    } catch {
      // ignore invalid path
    }
  }
  return [...new Set(allowed)];
}

function isWithinAllowedPaths(targetPath: string, allowedPaths: readonly string[]): boolean {
  if (allowedPaths.length === 0 || SENSITIVE_PATH_PATTERN.test(targetPath)) return false;
  for (const root of allowedPaths) {
    try {
      const allowedBoundary = createSandboxBoundary(root, { origin: "journey.allowed.path" });
      if (allowedBoundary.checkPath(targetPath, { origin: "journey.allowed.path", rejectSymlinks: true }).ok) {
        return true;
      }
    } catch {
      // skip invalid root
    }
  }
  return false;
}

function isWithinReadOnlySkillRoots(targetPath: string, roots: readonly string[]): boolean {
  for (const root of roots) {
    try {
      const skillBoundary = createSandboxBoundary(root, { origin: "journey.skill.read" });
      if (skillBoundary.checkPath(targetPath, { origin: "journey.skill.read" }).ok) {
        return true;
      }
    } catch {
      // skip invalid root
    }
  }
  return false;
}

function extractCandidatePaths(toolCall: JourneyToolCallPayload): string[] {
  const paths: string[] = [];
  const pushIfPath = (value: unknown) => {
    if (typeof value !== "string") return;
    const trimmed = value.trim();
    if (!trimmed) return;
    paths.push(trimmed);
  };
  if (Array.isArray(toolCall.locations)) {
    for (const loc of toolCall.locations) pushIfPath(loc?.path);
  }
  if (Array.isArray(toolCall.content)) {
    for (const item of toolCall.content) pushIfPath(item?.path);
  }
  const raw = toolCall.rawInput;
  if (raw && typeof raw === "object") {
    for (const key of [
      "filePath",
      "filepath",
      "path",
      "file",
      "targetPath",
      "dest",
      "destination",
      "source",
      "workdir",
      "cwd",
      "directory",
      "dir",
    ]) {
      pushIfPath(raw[key]);
    }
  }
  if (
    typeof toolCall.title === "string" &&
    (toolCall.title.startsWith("/") || toolCall.title.startsWith("~/") || /^[A-Za-z]:[\\/]/.test(toolCall.title))
  ) {
    pushIfPath(toolCall.title);
  }
  return [...new Set(paths)];
}

function splitShellTokens(command: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: "'" | '"' | null = null;
  for (let i = 0; i < command.length; i++) {
    const ch = command[i] ?? "";
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (/[\s;&|<>()]/.test(ch)) {
      if (current) {
        tokens.push(current);
        current = "";
      }
      continue;
    }
    current += ch;
  }
  if (current) tokens.push(current);
  return tokens;
}

function splitShellSegments(command: string): string[] {
  const segments: string[] = [];
  let current = "";
  let quote: "'" | '"' | null = null;
  for (let i = 0; i < command.length; i++) {
    const ch = command[i] ?? "";
    const next = command[i + 1] ?? "";
    if (quote) {
      if (ch === quote) quote = null;
      current += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      current += ch;
      continue;
    }
    if ((ch === "&" && next === "&") || (ch === "|" && next === "|")) {
      if (current.trim()) segments.push(current.trim());
      current = "";
      i += 1;
      continue;
    }
    if (ch === ";" || ch === "\n") {
      if (current.trim()) segments.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) segments.push(current.trim());
  return segments;
}

function inspectShellCommand(
  command: string,
  workdir: string | undefined,
  boundary: SandboxBoundary,
  allowedPaths: readonly string[] = [],
  playwrightCacheRoots: readonly string[] = [],
): { ok: true } | { ok: false; scope: "outside" | "sandbox"; reason: string } {
  let currentDir = boundary.root;
  if (workdir) {
    const wdCheck = boundary.checkPath(workdir, { origin: "journey.acp.bash.cwd", rejectSymlinks: true });
    if (wdCheck.ok) {
      currentDir = wdCheck.resolvedPath;
    } else if (isWithinAllowedPaths(workdir, allowedPaths)) {
      currentDir = resolve(workdir);
    } else {
      return {
        ok: false,
        scope: "outside",
        reason: `Working directory is outside the app sandbox (${wdCheck.reason}).`,
      };
    }
  }

  for (const { re, label } of IRREVERSIBLE_COMMAND_PATTERNS) {
    if (re.test(command)) {
      return { ok: false, scope: "outside", reason: `Command requires human consent (${label}).` };
    }
  }

  const safeSystemPaths = new Set(["/dev/null", "/usr/bin/env", "/bin/sh", "/bin/bash", "/usr/bin/node"]);
  const segments = splitShellSegments(command);

  for (const seg of segments) {
    const tokens = splitShellTokens(seg);
    if (tokens.length === 0) continue;

    if (tokens[0] === "cd") {
      const rawCdTarget = tokens[1];
      if (
        !rawCdTarget ||
        rawCdTarget === "-" ||
        rawCdTarget === "~" ||
        rawCdTarget.startsWith("~/") ||
        rawCdTarget.includes("$HOME") ||
        rawCdTarget.includes("${HOME}")
      ) {
        return { ok: false, scope: "outside", reason: "Changing directory outside the app folder requires consent." };
      }
      const cdTarget = expandScratchDirVar(rawCdTarget, boundary.root);
      const resolvedTarget = isAbsolute(cdTarget) ? resolve(cdTarget) : resolve(currentDir, cdTarget);
      const cdCheck = boundary.checkPath(resolvedTarget, { origin: "journey.acp.bash.cd", rejectSymlinks: true });
      if (cdCheck.ok) {
        currentDir = cdCheck.resolvedPath;
        continue;
      }
      if (isWithinAllowedPaths(resolvedTarget, allowedPaths)) {
        currentDir = resolvedTarget;
        continue;
      }
      return { ok: false, scope: "outside", reason: "Changing directory outside the app folder requires consent." };
    }

    for (const rawTok of tokens) {
      // Strip leading flags like --out=/path or VAR=/path
      const eqIdx = rawTok.indexOf("=");
      const rawCandidate = eqIdx > 0 && !rawTok.startsWith("http") ? rawTok.slice(eqIdx + 1) : rawTok;
      if (!rawCandidate) continue;
      const candidate = expandScratchDirVar(rawCandidate, boundary.root);
      // Ignore URLs, npm scopes (@pkg/name), regexes, or short flags
      if (/^https?:\/\//i.test(candidate) || candidate.startsWith("@") || candidate.startsWith("-")) continue;

      if (
        candidate === "~" ||
        candidate.startsWith("~/") ||
        candidate.includes("$HOME") ||
        candidate.includes("${HOME}")
      ) {
        if (isWithinPlaywrightBrowserCache(candidate, playwrightCacheRoots) && !isBrowserPathWriteSegment(seg, candidate)) {
          continue;
        }
        return {
          ok: false,
          scope: "outside",
          reason: "Command references a home directory path outside the app sandbox.",
        };
      }

      if (SENSITIVE_PATH_PATTERN.test(candidate)) {
        return { ok: false, scope: "outside", reason: "Command references a sensitive host path." };
      }

      if (candidate.split(/[\\/]/).includes("..")) {
        const resolvedRel = isAbsolute(candidate) ? resolve(candidate) : resolve(currentDir, candidate);
        const relCheck = boundary.checkPath(resolvedRel, { origin: "journey.acp.bash.rel", rejectSymlinks: true });
        if (!relCheck.ok && !isWithinAllowedPaths(resolvedRel, allowedPaths)) {
          return {
            ok: false,
            scope: "outside",
            reason: "Command contains parent-directory traversal (..) outside the sandbox.",
          };
        }
        continue;
      }

      if (HOST_ABS_PATH_PREFIX.test(candidate) || /^[A-Za-z]:[\\/]/.test(candidate)) {
        if (safeSystemPaths.has(candidate)) continue;
        if (isSafeSystemBrowserPath(candidate) && !isBrowserPathWriteSegment(seg, candidate)) continue;
        if (isWithinPlaywrightBrowserCache(candidate, playwrightCacheRoots) && !isBrowserPathWriteSegment(seg, candidate)) {
          continue;
        }
        // Allow harmless absolute paths inside the app sandbox or operator pre-allowed paths.
        const checked = boundary.checkPath(candidate, { origin: "journey.acp.bash.arg", rejectSymlinks: true });
        if (!checked.ok && !isWithinAllowedPaths(candidate, allowedPaths)) {
          return {
            ok: false,
            scope: "outside",
            reason: `Command targets a path outside the app sandbox (${checked.reason}).`,
          };
        }
      }
    }
  }

  return { ok: true };
}

/**
 * Evaluate an ACP `session/request_permission` call against the app's sandbox boundary.
 * - Tools reading/writing/executing strictly inside `boundary` -> `allow` (always `allow_once`).
 * - Read-only access to installed design skills -> `allow`.
 * - Any access outside the app folder or irreversible command -> `consent`.
 */
export function evaluateJourneyToolPermission(
  toolCall: JourneyToolCallPayload,
  boundary: SandboxBoundary,
  options: JourneyPermissionPolicyOptions = {},
): JourneyToolPermissionDecision {
  const kind = (toolCall.kind ?? "").trim().toLowerCase();
  const title = (toolCall.title ?? "").trim();
  const titleLower = title.toLowerCase();
  const raw = toolCall.rawInput ?? {};
  const skillRoots = options.readOnlySkillRoots ?? defaultReadOnlySkillRoots();
  const allowedPaths = options.allowedPaths ?? defaultAllowedPaths();
  const playwrightCacheRoots = options.playwrightCacheRoots ?? defaultPlaywrightBrowserCacheRoots();

  if (NON_FS_SAFE_TOOLS.has(titleLower) || kind === "think") {
    return { decision: "allow", reason: `Safe non-destructive tool (${title || kind})` };
  }

  if (kind === "execute" || titleLower === "bash" || titleLower === "shell" || typeof raw.command === "string") {
    const command =
      typeof raw.command === "string" ? raw.command.trim() : typeof raw.cmd === "string" ? raw.cmd.trim() : title;
    const workdir =
      typeof raw.workdir === "string" ? raw.workdir.trim() : typeof raw.cwd === "string" ? raw.cwd.trim() : undefined;
    if (!command) {
      return {
        decision: "consent",
        reason: "Shell command was empty or unrecognized.",
        scope: "outside",
        risk: "irreversible",
        title: "Allow shell command",
        detail: "SI requested an unrecognized shell command.",
        command: title || "shell",
      };
    }
    const inspected = inspectShellCommand(command, workdir, boundary, allowedPaths, playwrightCacheRoots);
    if (inspected.ok) {
      return { decision: "allow", reason: "Shell command confined to app sandbox" };
    }
    const safeCmd = redactHostPaths(command).slice(0, 180);
    return {
      decision: "consent",
      reason: inspected.reason,
      scope: inspected.scope,
      risk: "irreversible",
      title: "Consent required for shell command",
      detail: inspected.reason,
      command: safeCmd,
    };
  }

  const paths = extractCandidatePaths(toolCall);
  const isMutating =
    MUTATING_KINDS.has(kind) ||
    titleLower === "write" ||
    titleLower === "edit" ||
    titleLower === "patch" ||
    "content" in raw ||
    "newString" in raw ||
    "patch" in raw;
  const isExternalSkillReadProbe =
    kind === "other" &&
    !isMutating &&
    (titleLower === "external_directory" || titleLower === "read" || title.startsWith("/") || title.startsWith("~/"));
  const isReadOnly =
    !isMutating &&
    (READ_ONLY_KINDS.has(kind) ||
      titleLower === "read" ||
      titleLower === "glob" ||
      titleLower === "grep" ||
      isExternalSkillReadProbe);

  if (kind === "fetch" || titleLower === "webfetch" || titleLower === "websearch") {
    return { decision: "allow", reason: "Read-only documentation/reference lookup" };
  }

  if (paths.length === 0) {
    if (isReadOnly) return { decision: "allow", reason: "Read-only workspace inspection" };
    return {
      decision: "consent",
      reason: "Tool requested a mutation without a verifiable path inside the app folder.",
      scope: "outside",
      risk: "irreversible",
      title: `Allow tool: ${redactHostPaths(title || kind || "unknown")}`,
      detail: "Target path could not be verified inside the app sandbox.",
      command: redactHostPaths(title || kind || "tool"),
    };
  }

  for (const p of paths) {
    if (SENSITIVE_PATH_PATTERN.test(p)) {
      return {
        decision: "consent",
        reason: "Tool targeted a sensitive host path.",
        scope: "outside",
        risk: "irreversible",
        title: "Consent required for sensitive path access",
        detail: "SI attempted to access a sensitive path outside the app folder.",
        command: `${kind || "tool"} ${redactHostPaths(p)}`,
      };
    }
    const check = boundary.checkPath(p, { origin: "journey.acp.tool", rejectSymlinks: true });
    if (check.ok) continue;
    if (isWithinAllowedPaths(p, allowedPaths)) continue;
    if (isReadOnly && !isMutating && isWithinReadOnlySkillRoots(p, skillRoots)) {
      continue;
    }
    if (isReadOnly && !isMutating && isSafeSystemBrowserPath(p)) {
      continue;
    }
    if (isReadOnly && !isMutating && isWithinPlaywrightBrowserCache(p, playwrightCacheRoots)) {
      continue;
    }
    return {
      decision: "consent",
      reason: `Path is outside the app sandbox (${check.reason}).`,
      scope: "outside",
      risk: "irreversible",
      title: `Consent required: ${isMutating ? "edit" : "read"} outside app folder`,
      detail: `SI requested ${kind || "access"} outside the app sandbox (${check.reason}).`,
      command: `${kind || "tool"} ${redactHostPaths(p)}`,
    };
  }

  return { decision: "allow", reason: "All tool paths verified inside app sandbox" };
}

export type PersistedJourneyFailure = {
  version: 1;
  at: string;
  journeyId: string;
  projectId: string;
  stage: JourneyPathStepId;
  reason: string;
  detail?: string;
  siHarness: string;
  turnsCompleted: number;
  lastActivity: string;
  recentTools: string[];
  stderrTail?: string;
  sandboxRootLabel: string;
};

/**
 * Persist structured failure diagnostics both inside the project's artifact folder (`failure.json`)
 * and in the runner-level append-only log (`<journeysDir>/failures.jsonl`).
 */
export function persistJourneyFailure(params: {
  artifactBoundary: SandboxBoundary;
  artifactRelPath: string;
  journeysDir: string;
  record: PersistedJourneyFailure;
}): { failureJsonPath: string; failureLogPath: string; content: string } {
  const sanitized: PersistedJourneyFailure = {
    ...params.record,
    reason: redactHostPaths(params.record.reason),
    ...(params.record.detail ? { detail: redactHostPaths(params.record.detail) } : {}),
    ...(params.record.stderrTail ? { stderrTail: redactHostPaths(params.record.stderrTail) } : {}),
    recentTools: params.record.recentTools.map((t) => redactHostPaths(t)).slice(-20),
  };
  const content = `${JSON.stringify(sanitized, null, 2)}\n`;

  const checked = params.artifactBoundary.checkPath(params.artifactRelPath, {
    origin: "journey.failure.write",
    rejectSymlinks: true,
  });
  if (!checked.ok) throw new Error(checked.error);
  mkdirSync(dirname(checked.resolvedPath), { recursive: true });
  writeFileSync(checked.resolvedPath, content, "utf8");

  mkdirSync(params.journeysDir, { recursive: true });
  const failureLogPath = join(params.journeysDir, "failures.jsonl");
  appendFileSync(failureLogPath, `${JSON.stringify(sanitized)}\n`, "utf8");

  return {
    failureJsonPath: checked.resolvedPath,
    failureLogPath,
    content,
  };
}
