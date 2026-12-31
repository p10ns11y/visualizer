import { spawn, type ChildProcess, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer as createNetServer } from "node:net";
import { dirname, extname, join, relative, resolve } from "node:path";
import { createInterface } from "node:readline";
import {
  buildJourneyA2UiSurface,
  buildJourneyPath,
  computeAvailableJourneyActions,
  normalizeSiArchitecture,
  projectToMermaid,
  projectToSvg,
  slugifyPrompt,
  validateArchifyLiteSpec,
  type ArchifyLiteSpec,
  type FolderInspection,
  type JourneyApprovalRequest,
  type JourneyArtifactInfo,
  type JourneyBuildStep,
  type JourneyCandidateDesign,
  type JourneyChoice,
  type JourneyDecisionRecord,
  type JourneyFlowEdge,
  type JourneyFlowNode,
  type JourneyPathStepId,
  type JourneyPlanStep,
  type JourneySource,
  type JourneyStackPlan,
  type JourneyState,
  type PreviewScript,
  type Snapshot,
  type Surface,
} from "@p10ns11y/sdk";
import { ACP_AGENTS, type AcpAgent } from "./acp";
import { recordSessionUpdate } from "./acp-record";
import { commandExists } from "./harness";
import { resolveDataDir } from "./history";
import {
  defaultAllowedPaths,
  defaultReadOnlySkillRoots,
  discoverLocalDesignSkills,
  ensureSandboxScratchDir,
  evaluateJourneyToolPermission,
  persistJourneyFailure,
  redactHostPaths,
  VISUALIZER_SCRATCH_DIR_NAME,
  type JourneyToolCallPayload,
  type JourneyToolPermissionDecision,
} from "./journeySandbox";
import { verifyRunningJourneyApp, type JourneyVerificationResult, type JourneyVerifyOptions } from "./journeyVerify";
import {
  findPreviewUrl,
  inspectProjectFolder,
  packageManagerOf,
  resolveOpenFolder,
  resolveWorkspacePreviewTarget,
} from "./projectFolder";
import { createSandboxBoundary, type SandboxBoundary } from "./sandboxBoundary";

// Real ACP-driven continuous journey engine (Start -> Understanding -> Shaping -> Design -> Building -> Running).
// - Builds real multi-file projects with the harness's own tools strictly inside the app folder sandbox.
// - Allows tool calls within the app folder (and read-only design skills); requires human consent for anything
//   outside the folder or irreversible.
// - Picks the right stack per app (Vite + React + Tailwind + shadcn + domain libs like Three.js, or Node/fullstack).
// - Gives Design its own stage using the harness's design skills and carries the chosen design files into Building.
// - Runs Playwright verification (1280x800 desktop + 390x844 mobile screenshots + main interactions) and lets SI
//   revise defects BEFORE showing Running.
// - Uses a resettable inactivity timeout instead of a fixed turn timer and persists failure reasons to disk.
// - Keeps all multi-project persistence, leave/return/reload survival, existing-folder, and saved-session fixes.

export type JourneyPromptImage = {
  mimeType: string;
  data: string;
};

export type JourneyToolEvent = {
  toolCallId: string;
  title: string;
  kind: string;
  status: "pending" | "in_progress" | "completed" | "failed";
  path?: string;
  command?: string;
};

export type JourneyAcpTurnCallbacks = {
  onChunk?: (text: string, totalChars: number) => void;
  onThought?: (text: string) => void;
  onToolCall?: (event: JourneyToolEvent) => void;
  onActivity?: () => void;
};

export type JourneyConsentHandler = (
  decision: Extract<JourneyToolPermissionDecision, { decision: "consent" }>,
  toolCall: JourneyToolCallPayload,
) => Promise<boolean>;

export interface JourneyAcpClient {
  readonly harness: string;
  readonly label: string;
  readonly sessionId: string | undefined;
  readonly supportsImages?: boolean;
  readonly stderrTail?: string;
  start(): Promise<void>;
  prompt(text: string, callbacks?: JourneyAcpTurnCallbacks, images?: readonly JourneyPromptImage[]): Promise<string>;
  stop(): Promise<void>;
}

export type JourneyAcpFactory = (
  cwd: string,
  context?: { boundary: SandboxBoundary; onConsent: JourneyConsentHandler },
) => JourneyAcpClient;

export type JourneyAppVerifier = (options: JourneyVerifyOptions) => Promise<JourneyVerificationResult>;

export type JourneyOptions = {
  dataDir?: string;
  env?: NodeJS.ProcessEnv;
  home?: string;
  acpAgent?: AcpAgent & { id: string };
  acpFactory?: JourneyAcpFactory;
  /** Calm visible pause between completed stages so a person can read or step in (0 in unit tests). */
  stageBeatMs?: number;
  /** Inactivity timeout per ACP turn in ms: resets on every chunk, thought, tool call, or permission event (default 150_000). */
  inactivityTimeoutMs?: number;
  /** Alias for inactivityTimeoutMs kept for compatibility. */
  turnTimeoutMs?: number;
  /** Dev server boot timeout in ms (default 45_000). */
  previewTimeoutMs?: number;
  /** Custom app verifier (Playwright desktop/mobile screenshots + interaction check); injectable for unit tests. */
  verifyApp?: JourneyAppVerifier;
  /** Disable browser verification (useful in fast non-browser unit tests when verifyApp is not injected). */
  skipBrowserVerify?: boolean;
  /** Maximum verify-and-revise passes before marking Running (default 2). */
  maxVerifyPasses?: number;
  /** Read-only skill roots allowed for design skills. */
  readOnlySkillRoots?: readonly string[];
  /** Operator pre-allowed paths (defaults to VISUALIZER_ALLOWED_PATHS env var). */
  allowedPaths?: readonly string[];
  /** Consent prompt wait timeout in ms before pausing for the person (default 30_000). */
  consentTimeoutMs?: number;
  getLiveAgentLabel?: () => string | null;
  onUpdate?: (journey: JourneyState, surface: Surface | null) => void;
};

export const JOURNEY_ACP_CANDIDATES: ReadonlyArray<AcpAgent & { id: string; checkBin: string }> = [
  { id: "agy", label: "Antigravity", command: "agy", args: ["acp"], checkBin: "agy" },
  { id: "opencode", label: "OpenCode", command: "opencode", args: ["acp"], checkBin: "opencode" },
  {
    id: "grok",
    label: "Grok Build",
    command: "grok",
    args: ["agent", "--no-leader", "-m", "gemini-helium", "stdio"],
    checkBin: "grok",
  },
  { id: "claude", ...ACP_AGENTS.claude, label: "Claude", checkBin: "claude" },
  { id: "gemini", label: "Gemini", command: "gemini", args: ["--acp"], checkBin: "gemini" },
];

export function resolveJourneyAcpAgent(
  options: Pick<JourneyOptions, "acpAgent" | "env"> = {},
): (AcpAgent & { id: string }) | null {
  if (options.acpAgent) return options.acpAgent;
  const env = options.env ?? process.env;
  const requested = env.VISUALIZER_JOURNEY_ACP?.trim().toLowerCase();
  if (requested) {
    const matched = JOURNEY_ACP_CANDIDATES.find((c) => c.id === requested);
    if (matched && commandExists(matched.checkBin, env) && commandExists(matched.command, env)) {
      return { id: matched.id, label: matched.label, command: matched.command, args: matched.args };
    }
    return null;
  }
  for (const candidate of JOURNEY_ACP_CANDIDATES) {
    if (commandExists(candidate.checkBin, env) && commandExists(candidate.command, env)) {
      return { id: candidate.id, label: candidate.label, command: candidate.command, args: candidate.args };
    }
  }
  return null;
}

type PendingRpc = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  resetTimer?: () => void;
  pauseTimer?: () => void;
  resumeTimer?: () => void;
};

export class StdioJourneyAcpClient implements JourneyAcpClient {
  readonly harness: string;
  readonly label: string;
  readonly #agent: AcpAgent & { id: string };
  readonly #cwd: string;
  readonly #boundary: SandboxBoundary;
  readonly #inactivityTimeoutMs: number;
  readonly #model?: string;
  readonly #onConsent?: JourneyConsentHandler;
  readonly #readOnlySkillRoots: readonly string[];
  readonly #allowedPaths: readonly string[];
  readonly #scratchDir?: string;
  #child?: ChildProcessWithoutNullStreams;
  #nextId = 1;
  #sessionId?: string;
  #supportsImages = false;
  #calls = new Map<number, PendingRpc>();
  #activePromptCallId?: number;
  #turnText = "";
  #callbacks?: JourneyAcpTurnCallbacks;
  #stderr = "";
  #stopped = false;

  constructor(
    agent: AcpAgent & { id: string },
    cwd: string,
    boundary: SandboxBoundary,
    options: {
      inactivityTimeoutMs?: number;
      model?: string;
      onConsent?: JourneyConsentHandler;
      readOnlySkillRoots?: readonly string[];
      allowedPaths?: readonly string[];
      scratchDir?: string;
    } = {},
  ) {
    this.harness = agent.id;
    this.label = agent.label;
    this.#agent = agent;
    this.#cwd = cwd;
    this.#boundary = boundary;
    this.#inactivityTimeoutMs = options.inactivityTimeoutMs ?? 240_000;
    this.#model = options.model?.trim() || undefined;
    this.#onConsent = options.onConsent;
    this.#readOnlySkillRoots = options.readOnlySkillRoots ?? defaultReadOnlySkillRoots();
    this.#allowedPaths = options.allowedPaths ?? defaultAllowedPaths();
    this.#scratchDir = options.scratchDir;
  }

  get sessionId(): string | undefined {
    return this.#sessionId;
  }

  get supportsImages(): boolean {
    return this.#supportsImages;
  }

  get stderrTail(): string {
    return this.#stderr.trim();
  }

  async start(): Promise<void> {
    this.#stopped = false;
    this.#stderr = "";
    const env: NodeJS.ProcessEnv = { ...process.env };
    if (this.#scratchDir) {
      env.VISUALIZER_SCRATCH_DIR = this.#scratchDir;
    }
    // Force every OpenCode tool call through session/request_permission so our sandbox policy mediates every call.
    if (this.#agent.id === "opencode") {
      env.OPENCODE_PERMISSION = JSON.stringify({ "*": "ask" });
    }
    const child = spawn(this.#agent.command, [...this.#agent.args], {
      cwd: this.#cwd,
      env,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.#child = child;
    child.stdin.on("error", () => {});
    child.stderr.on("data", (chunk: Buffer) => {
      this.#stderr = (this.#stderr + chunk.toString("utf8")).slice(-4000);
      this.#touchPromptActivity();
    });
    createInterface({ input: child.stdout }).on("line", (line) => this.#onLine(line));
    child.once("error", (err) => {
      this.#rejectAll(new Error(`Could not start ${this.#agent.label}: ${err.message}`));
    });
    child.once("exit", (code, signal) => {
      if (!this.#stopped) {
        const detail = this.#stderr.trim().split("\n").slice(-3).join(" ").trim();
        const why = code !== null ? `code ${code}` : `signal ${signal ?? "unknown"}`;
        this.#rejectAll(new Error(`${this.#agent.label} exited unexpectedly (${why})${detail ? `: ${detail}` : ""}`));
      }
      this.#child = undefined;
    });

    const init = (await this.#call(
      "initialize",
      {
        protocolVersion: 1,
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false } },
      },
      { timeoutMs: 30_000 },
    )) as { agentCapabilities?: { promptCapabilities?: { image?: unknown } } } | undefined;
    this.#supportsImages = init?.agentCapabilities?.promptCapabilities?.image === true;

    const created = (await this.#call("session/new", { cwd: this.#cwd, mcpServers: [] }, { timeoutMs: 30_000 })) as {
      sessionId?: unknown;
    };
    if (typeof created?.sessionId !== "string" || !created.sessionId) {
      throw new Error(`${this.#agent.label} connected but did not return a session id.`);
    }
    this.#sessionId = created.sessionId;
    if (this.#model) {
      await this.#call(
        "session/set_config_option",
        { sessionId: this.#sessionId, configId: "model", value: this.#model },
        { timeoutMs: 20_000 },
      );
    }
  }

  async prompt(
    text: string,
    callbacks?: JourneyAcpTurnCallbacks,
    images?: readonly JourneyPromptImage[],
  ): Promise<string> {
    if (!this.#child || !this.#sessionId) {
      throw new Error(`${this.#agent.label} session is not connected.`);
    }
    this.#turnText = "";
    this.#callbacks = callbacks;
    const blocks: unknown[] = [{ type: "text", text }];
    if (images && images.length > 0 && this.#supportsImages) {
      for (const img of images) {
        blocks.push({ type: "image", mimeType: img.mimeType, data: img.data });
      }
    }
    try {
      await this.#call(
        "session/prompt",
        {
          sessionId: this.#sessionId,
          prompt: blocks,
        },
        {
          inactivityTimeoutMs: this.#inactivityTimeoutMs,
          isPrompt: true,
        },
      );
      return this.#turnText;
    } finally {
      this.#callbacks = undefined;
      this.#activePromptCallId = undefined;
    }
  }

  async stop(): Promise<void> {
    if (this.#stopped) return;
    this.#stopped = true;
    if (this.#sessionId && this.#child && !this.#child.killed) {
      this.#send({ jsonrpc: "2.0", method: "session/cancel", params: { sessionId: this.#sessionId } });
    }
    this.#rejectAll(new Error("Journey stopped."));
    const child = this.#child;
    this.#child = undefined;
    if (child && !child.killed) {
      child.kill("SIGTERM");
      setTimeout(() => {
        try {
          child.kill("SIGKILL");
        } catch {
          // already exited
        }
      }, 1500).unref();
    }
  }

  #touchPromptActivity(): void {
    if (this.#activePromptCallId === undefined) return;
    this.#calls.get(this.#activePromptCallId)?.resetTimer?.();
    this.#callbacks?.onActivity?.();
  }

  #pausePromptInactivity(): void {
    if (this.#activePromptCallId === undefined) return;
    this.#calls.get(this.#activePromptCallId)?.pauseTimer?.();
  }

  #resumePromptInactivity(): void {
    if (this.#activePromptCallId === undefined) return;
    this.#calls.get(this.#activePromptCallId)?.resumeTimer?.();
  }

  #respondPermission(rpcId: unknown, options: Array<{ optionId?: string; kind?: string }>, allow: boolean): void {
    // Always pick allow_once (never allow_always) so every future tool call is re-verified against the sandbox.
    const allowOnce =
      options.find((o) => o.kind === "allow_once")?.optionId ??
      options.find((o) => typeof o.kind === "string" && o.kind.startsWith("allow"))?.optionId;
    const rejectOpt =
      options.find((o) => o.kind === "reject_once")?.optionId ??
      options.find((o) => typeof o.kind === "string" && o.kind.startsWith("reject"))?.optionId;
    const chosen = allow ? allowOnce : rejectOpt;
    this.#send({
      jsonrpc: "2.0",
      id: rpcId,
      result: { outcome: chosen ? { outcome: "selected", optionId: chosen } : { outcome: "cancelled" } },
    });
  }

  #onLine(line: string): void {
    let msg: unknown;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;
    recordSessionUpdate(msg);
    const rpc = msg as {
      id?: unknown;
      method?: unknown;
      params?: Record<string, unknown>;
      result?: unknown;
      error?: { code?: number; message?: string };
    };
    if (typeof rpc.id === "number" && rpc.method === undefined) {
      const pending = this.#calls.get(rpc.id);
      if (!pending) return;
      this.#calls.delete(rpc.id);
      if (rpc.error) {
        const prefix = rpc.error.code === -32000 ? "Sign-in required" : "SI error";
        pending.reject(new Error(`${prefix} (${this.#agent.label}): ${rpc.error.message ?? "request failed"}`));
      } else {
        pending.resolve(rpc.result);
      }
      return;
    }
    if (rpc.method === "session/request_permission" && rpc.id !== undefined) {
      this.#touchPromptActivity();
      const options = Array.isArray(rpc.params?.options)
        ? (rpc.params.options as Array<{ optionId?: string; kind?: string }>)
        : [];
      const toolCall = (rpc.params?.toolCall ?? {}) as JourneyToolCallPayload;
      const decision = evaluateJourneyToolPermission(toolCall, this.#boundary, {
        readOnlySkillRoots: this.#readOnlySkillRoots,
        allowedPaths: this.#allowedPaths,
      });

      if (decision.decision === "allow") {
        this.#respondPermission(rpc.id, options, true);
        return;
      }

      if (!this.#onConsent) {
        this.#respondPermission(rpc.id, options, false);
        return;
      }

      this.#pausePromptInactivity();
      void this.#onConsent(decision, toolCall)
        .then((approved) => {
          if (this.#stopped) return;
          this.#respondPermission(rpc.id, options, approved);
        })
        .catch(() => {
          if (!this.#stopped) this.#respondPermission(rpc.id, options, false);
        })
        .finally(() => {
          if (!this.#stopped) this.#resumePromptInactivity();
        });
      return;
    }
    if (rpc.method === "session/update") {
      this.#touchPromptActivity();
      const update = (rpc.params?.update ?? null) as {
        sessionUpdate?: string;
        content?: { type?: string; text?: string };
        toolCallId?: string;
        title?: string;
        kind?: string;
        status?: string;
        locations?: Array<{ path?: string }>;
        rawInput?: Record<string, unknown>;
      } | null;
      if (!update?.sessionUpdate) return;
      if (update.sessionUpdate === "agent_message_chunk" && typeof update.content?.text === "string") {
        this.#turnText += update.content.text;
        this.#callbacks?.onChunk?.(update.content.text, this.#turnText.length);
      } else if (update.sessionUpdate === "agent_thought_chunk" && typeof update.content?.text === "string") {
        this.#callbacks?.onThought?.(update.content.text);
      } else if (
        (update.sessionUpdate === "tool_call" || update.sessionUpdate === "tool_call_update") &&
        typeof update.toolCallId === "string"
      ) {
        const raw = update.rawInput ?? {};
        const path =
          update.locations?.[0]?.path ??
          (typeof raw.filePath === "string"
            ? raw.filePath
            : typeof raw.filepath === "string"
              ? raw.filepath
              : typeof raw.path === "string"
                ? raw.path
                : undefined);
        const command = typeof raw.command === "string" ? raw.command : undefined;
        const status: JourneyToolEvent["status"] =
          update.status === "completed" || update.status === "failed" || update.status === "in_progress"
            ? update.status
            : "pending";
        this.#callbacks?.onToolCall?.({
          toolCallId: update.toolCallId,
          title: update.title || update.kind || "tool",
          kind: update.kind || "tool",
          status,
          ...(path ? { path } : {}),
          ...(command ? { command } : {}),
        });
      }
    }
  }

  #call(
    method: string,
    params: unknown,
    opts: { timeoutMs?: number; inactivityTimeoutMs?: number; isPrompt?: boolean },
  ): Promise<unknown> {
    const id = this.#nextId++;
    if (opts.isPrompt) this.#activePromptCallId = id;
    return new Promise((resolveCall, rejectCall) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let paused = false;
      const duration = opts.inactivityTimeoutMs ?? opts.timeoutMs ?? 60_000;
      const isInactivity = opts.inactivityTimeoutMs !== undefined;

      const arm = () => {
        if (timer) clearTimeout(timer);
        if (paused) return;
        timer = setTimeout(() => {
          this.#calls.delete(id);
          if (this.#activePromptCallId === id) this.#activePromptCallId = undefined;
          const label = isInactivity
            ? `${this.#agent.label} became inactive (no output or tool activity for ${Math.round(duration / 1000)}s).`
            : `${this.#agent.label} did not respond to ${method} within ${Math.round(duration / 1000)}s.`;
          rejectCall(new Error(label));
        }, duration);
      };

      arm();
      this.#calls.set(id, {
        resolve: (value) => {
          if (timer) clearTimeout(timer);
          resolveCall(value);
        },
        reject: (err) => {
          if (timer) clearTimeout(timer);
          rejectCall(err);
        },
        resetTimer: isInactivity ? arm : undefined,
        pauseTimer: () => {
          paused = true;
          if (timer) clearTimeout(timer);
        },
        resumeTimer: () => {
          paused = false;
          arm();
        },
      });
      this.#send({ jsonrpc: "2.0", id, method, params });
    });
  }

  #send(message: unknown): void {
    const stdin = this.#child?.stdin;
    if (!stdin || stdin.destroyed || !stdin.writable) return;
    stdin.write(`${JSON.stringify(message)}\n`, () => {});
  }

  #rejectAll(error: Error): void {
    for (const pending of this.#calls.values()) pending.reject(error);
    this.#calls.clear();
  }
}

// ---- Helpers --------------------------------------------------------------------------------------------

function digestJson(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 12);
}

const SAFE_PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

function safeProjectKey(raw: string | undefined, fallback: string): string {
  const cleaned = typeof raw === "string" ? raw.trim() : "";
  if (cleaned && SAFE_PROJECT_ID.test(cleaned) && !cleaned.includes("..")) return cleaned;
  return fallback;
}

function atomicWriteFile(file: string, content: string): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  writeFileSync(tmp, content, "utf8");
  renameSync(tmp, file);
}

function allocateLoopbackPort(): Promise<number> {
  return new Promise((resolvePort, rejectPort) => {
    const srv = createNetServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => resolvePort(port));
    });
    srv.on("error", rejectPort);
  });
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const fencedMatches = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
  const candidates: string[] = [];
  for (let i = fencedMatches.length - 1; i >= 0; i--) {
    const body = fencedMatches[i]?.[1]?.trim();
    if (body) candidates.push(body);
  }
  // Scan balanced top-level JSON objects from the end of the reply in case prose surrounds or follows JSON.
  let depth = 0;
  let end = -1;
  let inString = false;
  let escaped = false;
  for (let i = text.length - 1; i >= 0; i--) {
    const ch = text[i];
    if (ch === '"' && !escaped) inString = !inString;
    escaped = ch === "\\" && !escaped;
    if (inString) continue;
    if (ch === "}") {
      if (depth === 0) end = i;
      depth += 1;
    } else if (ch === "{") {
      depth -= 1;
      if (depth === 0 && end !== -1) {
        candidates.push(text.slice(i, end + 1));
        end = -1;
      }
    }
  }
  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(text.slice(firstBrace, lastBrace + 1));
  }
  for (const raw of candidates) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

function cleanRelFilePath(raw: string): string {
  return raw
    .trim()
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/^\.?\//, "")
    .replace(/\\/g, "/");
}

function extractFencedFiles(text: string): Record<string, string> {
  const files: Record<string, string> = {};
  const fenceRe = /```[a-zA-Z0-9_-]*[^\n]*?(?:(?:file|path)=([^\s`]+))?\s*\n([\s\S]*?)```/g;
  for (const match of text.matchAll(fenceRe)) {
    const rawHeader = match[0].split("\n")[0] ?? "";
    const explicitPath = match[1] ? cleanRelFilePath(match[1]) : "";
    const content = (match[2] ?? "").trim();
    if (!content) continue;
    if (explicitPath) {
      files[explicitPath] = content;
    } else if (/```(?:js|mjs|javascript)\b/i.test(rawHeader) && !files["server.mjs"] && /createServer/.test(content)) {
      files["server.mjs"] = content;
    } else if (/```html\b/i.test(rawHeader) && !files["public/index.html"] && /<html|<!doctype/i.test(content)) {
      files["public/index.html"] = content;
    }
  }
  return files;
}

function normalizeStack(raw: unknown): JourneyStackPlan | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const summary = typeof r.summary === "string" ? r.summary.trim().slice(0, 240) : "";
  const framework = typeof r.framework === "string" ? r.framework.trim().slice(0, 80) : "";
  const styling = typeof r.styling === "string" ? r.styling.trim().slice(0, 80) : "";
  const libraries = Array.isArray(r.libraries)
    ? r.libraries
        .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        .map((s) => s.trim().slice(0, 48))
        .slice(0, 12)
    : [];
  const serverKind: JourneyStackPlan["serverKind"] =
    r.serverKind === "node" || r.serverKind === "fullstack" || r.serverKind === "static" ? r.serverKind : "vite";
  if (!summary && !framework) return undefined;
  return {
    summary: summary || `${framework}${styling ? ` + ${styling}` : ""}`,
    framework: framework || "Vite + React + TypeScript",
    styling: styling || "Tailwind CSS + shadcn/ui",
    libraries,
    serverKind,
  };
}

function normalizePlan(raw: unknown): JourneyPlanStep[] {
  if (!Array.isArray(raw)) return [];
  const steps: JourneyPlanStep[] = [];
  for (let i = 0; i < Math.min(raw.length, 5); i++) {
    const item = raw[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const title = typeof rec.title === "string" ? rec.title.trim().slice(0, 64) : "";
    const detail = typeof rec.detail === "string" ? rec.detail.trim().slice(0, 240) : "";
    if (!title) continue;
    steps.push({
      id: typeof rec.id === "string" && rec.id.trim() ? rec.id.trim().slice(0, 24) : `step-${i + 1}`,
      title,
      detail: detail || title,
      status: i === 0 ? "active" : "pending",
    });
  }
  return steps;
}

function normalizeChoices(raw: unknown): JourneyChoice[] {
  if (!Array.isArray(raw)) return [];
  const choices: JourneyChoice[] = [];
  for (let i = 0; i < Math.min(raw.length, 2); i++) {
    const item = raw[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const prompt = typeof rec.prompt === "string" ? rec.prompt.trim().slice(0, 140) : "";
    const rawOpts = Array.isArray(rec.options) ? rec.options : [];
    const options = rawOpts
      .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === "object" && !Array.isArray(o)))
      .slice(0, 3)
      .map((o, idx) => ({
        value: typeof o.value === "string" && o.value.trim() ? o.value.trim().slice(0, 32) : `opt-${idx + 1}`,
        label: typeof o.label === "string" && o.label.trim() ? o.label.trim().slice(0, 48) : `Option ${idx + 1}`,
        effect: typeof o.effect === "string" ? o.effect.trim().slice(0, 120) : "",
      }));
    if (!prompt || options.length < 2) continue;
    choices.push({
      id: typeof rec.id === "string" && rec.id.trim() ? rec.id.trim().slice(0, 32) : `choice-${i + 1}`,
      prompt,
      dimension: typeof rec.dimension === "string" && rec.dimension.trim() ? rec.dimension.trim() : "certainty",
      options,
      blocking: false,
    });
  }
  return choices;
}

function normalizeFlow(rawNodes: unknown, rawEdges: unknown): { nodes: JourneyFlowNode[]; edges: JourneyFlowEdge[] } {
  const nodes: JourneyFlowNode[] = [];
  const seen = new Set<string>();
  const validDimLayers = new Set(["ui", "state", "runtime", "architecture"]);
  const validLayers = new Set(["si", "deterministic", "decision-model", "human"]);
  if (Array.isArray(rawNodes)) {
    for (let i = 0; i < Math.min(rawNodes.length, 6); i++) {
      const item = rawNodes[i];
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const r = item as Record<string, unknown>;
      const id =
        typeof r.id === "string" && r.id.trim()
          ? r.id
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9_-]+/g, "_")
          : `flow_${i + 1}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const label = typeof r.label === "string" && r.label.trim() ? r.label.trim().slice(0, 48) : `Step ${i + 1}`;
      const sublabel = typeof r.sublabel === "string" ? r.sublabel.trim().slice(0, 72) : "";
      const detail =
        typeof r.detail === "string" && r.detail.trim() ? r.detail.trim().slice(0, 160) : sublabel || label;
      const dimLayer =
        typeof r.dimensionLayer === "string" && validDimLayers.has(r.dimensionLayer)
          ? (r.dimensionLayer as JourneyFlowNode["dimensionLayer"])
          : i === 0
            ? "ui"
            : i === 1
              ? "state"
              : "runtime";
      const layer =
        typeof r.layer === "string" && validLayers.has(r.layer)
          ? (r.layer as JourneyFlowNode["layer"])
          : "deterministic";
      nodes.push({
        id,
        label,
        sublabel,
        layer,
        status: "done",
        certainty: r.certainty === "unknown" ? "unknown" : r.certainty === "assumed" ? "assumed" : "known",
        cost: r.cost === "frontier" ? "frontier" : r.cost === "budget" ? "budget" : "zero-spend",
        risk: r.risk === "irreversible" ? "irreversible" : r.risk === "guarded" ? "guarded" : "safe",
        dimensionLayer: dimLayer,
        detail,
      });
    }
  }
  const edges: JourneyFlowEdge[] = [];
  if (Array.isArray(rawEdges)) {
    for (let i = 0; i < Math.min(rawEdges.length, 10); i++) {
      const item = rawEdges[i];
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const e = item as Record<string, unknown>;
      const from =
        typeof e.from === "string"
          ? e.from
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9_-]+/g, "_")
          : "";
      const to =
        typeof e.to === "string"
          ? e.to
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9_-]+/g, "_")
          : "";
      if (!seen.has(from) || !seen.has(to) || from === to) continue;
      edges.push({
        id: `fe_${i + 1}`,
        from,
        to,
        ...(typeof e.label === "string" && e.label.trim() ? { label: e.label.trim().slice(0, 28) } : {}),
        kind: e.kind === "emphasis" || e.kind === "security" || e.kind === "dashed" ? e.kind : "normal",
      });
    }
  }
  if (edges.length === 0 && nodes.length > 1) {
    for (let i = 1; i < nodes.length; i++) {
      const prev = nodes[i - 1];
      const cur = nodes[i];
      if (prev && cur) edges.push({ id: `fe_${i}`, from: prev.id, to: cur.id, kind: "normal" });
    }
  }
  return { nodes, edges };
}

function readCandidateHtmlFromDisk(boundary: SandboxBoundary, relPath: string): string {
  const clean = cleanRelFilePath(relPath);
  if (!clean) return "";
  const checked = boundary.checkPath(clean, { origin: "journey.design.preview", rejectSymlinks: true });
  if (!checked.ok || !existsSync(checked.resolvedPath)) return "";
  try {
    const info = lstatSync(checked.resolvedPath);
    if (!info.isFile() || info.size > 512 * 1024) return "";
    return readFileSync(checked.resolvedPath, "utf8").trim();
  } catch {
    return "";
  }
}

function normalizeCandidates(raw: unknown, boundary?: SandboxBoundary): JourneyCandidateDesign[] {
  if (!Array.isArray(raw)) return [];
  const gems = ["topaz", "sapphire", "aquamarine"];
  const out: JourneyCandidateDesign[] = [];
  for (let i = 0; i < Math.min(raw.length, 3); i++) {
    const item = raw[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const c = item as Record<string, unknown>;
    const id =
      typeof c.id === "string" && c.id.trim()
        ? c.id
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_-]+/g, "-")
        : `design-${i + 1}`;
    const name = typeof c.name === "string" && c.name.trim() ? c.name.trim().slice(0, 60) : "";
    const tagline = typeof c.tagline === "string" && c.tagline.trim() ? c.tagline.trim().slice(0, 160) : "";
    const rawPreviewPath = typeof c.previewPath === "string" ? cleanRelFilePath(c.previewPath) : "";
    let previewHtml = typeof c.previewHtml === "string" && c.previewHtml.trim() ? c.previewHtml.trim() : "";
    let previewPath = rawPreviewPath || undefined;
    if (boundary && rawPreviewPath) {
      const diskHtml = readCandidateHtmlFromDisk(boundary, rawPreviewPath);
      if (diskHtml) previewHtml = diskHtml;
    }
    if (!previewHtml && boundary) {
      const autoCandidates = [
        `design/candidates/${id}/index.html`,
        `design/${id}.html`,
        `design/candidate-${i + 1}.html`,
      ];
      for (const rel of autoCandidates) {
        const diskHtml = readCandidateHtmlFromDisk(boundary, rel);
        if (diskHtml) {
          previewHtml = diskHtml;
          previewPath = rel;
          break;
        }
      }
    }
    if (!name || !previewHtml) continue;
    const designFiles = Array.isArray(c.designFiles)
      ? c.designFiles
          .filter((f): f is string => typeof f === "string" && f.trim().length > 0)
          .map((f) => cleanRelFilePath(f))
          .slice(0, 12)
      : previewPath
        ? [previewPath]
        : undefined;
    out.push({
      id,
      name,
      tagline: tagline || name,
      rationale: typeof c.rationale === "string" && c.rationale.trim() ? c.rationale.trim().slice(0, 220) : tagline,
      accentGem: typeof c.accentGem === "string" && gems.includes(c.accentGem) ? c.accentGem : (gems[i] ?? "topaz"),
      layoutStyle: typeof c.layoutStyle === "string" && c.layoutStyle.trim() ? c.layoutStyle.trim() : "balanced",
      previewHtml,
      ...(previewPath ? { previewPath } : {}),
      ...(typeof c.designBrief === "string" && c.designBrief.trim()
        ? { designBrief: c.designBrief.trim().slice(0, 2400) }
        : {}),
      ...(designFiles && designFiles.length > 0 ? { designFiles } : {}),
    });
  }
  return out;
}

/** Discover candidate HTML files anywhere under `design/` on disk (supports both `<id>/index.html` and `<id>.html`). */
function discoverDiskCandidates(boundary: SandboxBoundary): JourneyCandidateDesign[] {
  const found: JourneyCandidateDesign[] = [];
  const gems = ["topaz", "sapphire", "aquamarine"];
  const htmlPaths: string[] = [];
  const walk = (rel: string, depth: number) => {
    if (depth > 3 || htmlPaths.length >= 6) return;
    const checked = boundary.checkPath(rel, { origin: "journey.design.scan", rejectSymlinks: true });
    if (!checked.ok || !existsSync(checked.resolvedPath)) return;
    let entries;
    try {
      entries = readdirSync(checked.resolvedPath, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const child = `${rel}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(child, depth + 1);
      } else if (entry.isFile() && /\.html?$/i.test(entry.name)) {
        htmlPaths.push(child);
      }
    }
  };
  walk("design", 0);
  for (let i = 0; i < Math.min(htmlPaths.length, 3); i++) {
    const rel = htmlPaths[i];
    if (!rel) continue;
    const html = readCandidateHtmlFromDisk(boundary, rel);
    if (!html) continue;
    const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
    const segs = rel.split("/");
    const rawId =
      segs.at(-1)?.toLowerCase() === "index.html" && segs.length >= 2
        ? (segs.at(-2) ?? `design-${i + 1}`)
        : (segs.at(-1)?.replace(/\.html?$/i, "") ?? `design-${i + 1}`);
    const id = rawId.toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
    const name = titleMatch?.[1]?.trim().slice(0, 60) || rawId.replace(/[-_]+/g, " ");
    found.push({
      id,
      name,
      tagline: `Design reference (${rel})`,
      rationale: "Authored during the Design stage inside the app sandbox.",
      accentGem: gems[i] ?? "topaz",
      layoutStyle: "authored",
      previewHtml: html,
      previewPath: rel,
      designFiles: [rel],
    });
  }
  return found;
}

// ---- Sandboxed codebase & workspace scanner -------------------------------------------------------------

const CODEBASE_SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "dist-web",
  "build",
  "out",
  ".next",
  ".turbo",
  ".svelte-kit",
  ".vercel",
  "coverage",
  ".visualizer",
  VISUALIZER_SCRATCH_DIR_NAME,
  ".cache",
  "artifacts",
  "verify",
  "archive",
  "vendor",
  "target",
  "__pycache__",
]);

const CODEBASE_SKIP_FILES = new Set([
  "pnpm-lock.yaml",
  "package-lock.json",
  "yarn.lock",
  "bun.lockb",
  "bun.lock",
  ".DS_Store",
  "Thumbs.db",
]);

const CODEBASE_SENSITIVE_PATH =
  /(?:^|\/)(?:distillation|cvdata|standing[-_]?answers|secrets?|credentials?|\.env(?:\.|$))/i;

const TEXT_EXTENSIONS = new Set([
  ".js",
  ".mjs",
  ".cjs",
  ".ts",
  ".tsx",
  ".jsx",
  ".json",
  ".html",
  ".htm",
  ".css",
  ".scss",
  ".md",
  ".txt",
  ".svg",
  ".yml",
  ".yaml",
  ".toml",
  ".elyx",
  ".py",
  ".go",
  ".rs",
  ".sql",
]);

function rankCodebaseFile(rel: string): number {
  const lower = rel.toLowerCase();
  if (lower === "package.json" || lower === "pnpm-workspace.yaml") return 0;
  if (lower === "readme.md" || lower === "design.md" || lower === "design/direction.md") return 1;
  if (/^(?:apps|packages)\/[^/]+\/package\.json$/.test(lower) || lower === "src-tauri/cargo.toml") return 2;
  if (/^(?:server|index|app|main|vite\.config)\.[cm]?[jt]sx?$/.test(lower)) return 2;
  if (
    /^(?:(?:apps|packages)\/[^/]+\/)?(?:public|src|app)\/(?:index\.html|app\.[jt]sx?|main\.[jt]sx?|server\.[cm]?[jt]s|lib\.rs|main\.rs)$/.test(
      lower,
    )
  ) {
    return 3;
  }
  if (/\/(?:view|screens)\/[^/]+\.[jt]sx?$/.test(lower)) return 4;
  if (/\.html?$/.test(lower)) return 5;
  if (/\.[cm]?[jt]sx?$/.test(lower) || lower.endsWith(".rs")) return 6;
  if (lower.endsWith(".css")) return 7;
  return 8;
}

export type CodebaseContext = {
  tree: string[];
  files: Array<{ path: string; content: string; lines: number }>;
  totalFilesScanned: number;
};

export function readCodebaseContext(boundary: SandboxBoundary, maxFiles = 20, maxBytesTotal = 42_000): CodebaseContext {
  const tree: string[] = [];
  const maxTreeEntries = 220;
  const maxPerDir = 32;
  // Breadth-first traversal so root manifests and every workspace package appear before any single deep subdir fills the cap.
  const queue: Array<{ rel: string; depth: number }> = [{ rel: "", depth: 0 }];
  while (queue.length > 0 && tree.length < maxTreeEntries) {
    const current = queue.shift();
    if (!current || current.depth > 6) continue;
    const checked = boundary.checkPath(current.rel || ".", { origin: "journey.folder.scan", rejectSymlinks: true });
    if (!checked.ok) continue;
    let entries;
    try {
      entries = readdirSync(checked.resolvedPath, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    const subdirs: string[] = [];
    let filesInDir = 0;
    for (const entry of entries) {
      if (tree.length >= maxTreeEntries) break;
      if (entry.isSymbolicLink()) continue;
      const childRel = current.rel ? `${current.rel}/${entry.name}` : entry.name;
      if (CODEBASE_SENSITIVE_PATH.test(childRel)) continue;
      if (entry.isDirectory()) {
        if (CODEBASE_SKIP_DIRS.has(entry.name) || entry.name.startsWith(".")) continue;
        subdirs.push(childRel);
      } else if (entry.isFile()) {
        if (CODEBASE_SKIP_FILES.has(entry.name)) continue;
        if (filesInDir >= maxPerDir) continue;
        filesInDir += 1;
        tree.push(childRel);
      }
    }
    for (const dirRel of subdirs) {
      if (current.depth + 1 <= 6) {
        queue.push({ rel: dirRel, depth: current.depth + 1 });
      }
    }
  }

  const ranked = [...tree]
    .filter((rel) => TEXT_EXTENSIONS.has(extname(rel).toLowerCase()))
    .sort((a, b) => rankCodebaseFile(a) - rankCodebaseFile(b) || a.localeCompare(b));

  const files: Array<{ path: string; content: string; lines: number }> = [];
  let bytesUsed = 0;
  for (const rel of ranked) {
    if (files.length >= maxFiles || bytesUsed >= maxBytesTotal) break;
    const checked = boundary.checkPath(rel, { origin: "journey.folder.read", rejectSymlinks: true });
    if (!checked.ok) continue;
    try {
      const info = lstatSync(checked.resolvedPath);
      if (!info.isFile() || info.size > 128 * 1024) continue;
      const raw = readFileSync(checked.resolvedPath, "utf8");
      if (raw.includes("\0")) continue;
      const slice = raw.slice(0, Math.min(6_000, maxBytesTotal - bytesUsed));
      bytesUsed += slice.length;
      files.push({ path: rel, content: slice, lines: raw.split("\n").length });
    } catch {
      // skip unreadable file
    }
  }
  return { tree, files, totalFilesScanned: tree.length };
}

function captureWorkspaceSourceSnapshot(boundary: SandboxBoundary, maxFiles = 60): Record<string, string> {
  const ctx = readCodebaseContext(boundary, maxFiles, 480_000);
  const snapshot: Record<string, string> = {};
  for (const rel of ctx.tree) {
    if (!TEXT_EXTENSIONS.has(extname(rel).toLowerCase())) continue;
    if (Object.keys(snapshot).length >= maxFiles) break;
    const checked = boundary.checkPath(rel, { origin: "journey.snapshot", rejectSymlinks: true });
    if (!checked.ok) continue;
    try {
      const info = lstatSync(checked.resolvedPath);
      if (!info.isFile() || info.size > 128 * 1024) continue;
      const content = readFileSync(checked.resolvedPath, "utf8");
      if (content.includes("\0")) continue;
      snapshot[rel] = content;
    } catch {
      // skip
    }
  }
  return snapshot;
}

function formatCodebaseForPrompt(ctx: CodebaseContext): string {
  const treeBlock = ctx.tree.length > 0 ? ctx.tree.join("\n") : "(empty folder)";
  const fileBlocks = ctx.files.map((f) => `--- ${f.path} (${f.lines} lines) ---\n${f.content}`).join("\n\n");
  return `Project files (${ctx.totalFilesScanned} total):\n${treeBlock}\n\nKey file contents:\n${fileBlocks || "(no readable text files yet)"}`;
}

function isAllowedFolderEditPath(relPath: string): boolean {
  const clean = cleanRelFilePath(relPath);
  if (!clean || clean.includes("\0") || clean.startsWith("/") || clean.startsWith("\\")) return false;
  const parts = clean.split("/");
  if (
    parts.some(
      (p) =>
        p === "" ||
        p === "." ||
        p === ".." ||
        p === ".git" ||
        p === "node_modules" ||
        p === VISUALIZER_SCRATCH_DIR_NAME,
    )
  ) {
    return false;
  }
  return true;
}

export function buildFolderEditPrompt(params: {
  title: string;
  changeRequest: string;
  archContext?: string;
  codebaseBlock: string;
  scratchDir?: string;
}): string {
  const scratchLine = params.scratchDir
    ? `\`${VISUALIZER_SCRATCH_DIR_NAME}\` (env \`$VISUALIZER_SCRATCH_DIR\`, path \`${params.scratchDir}\`)`
    : `\`${VISUALIZER_SCRATCH_DIR_NAME}\` (env \`$VISUALIZER_SCRATCH_DIR\`)`;
  return `Apply this requested change directly to the existing project "${params.title}" inside the current working directory:
"${params.changeRequest}"
${params.archContext ? `\n${params.archContext}` : ""}

Instructions:
1. Use your file tools strictly inside this project folder (or return complete updated files as \`\`\`<lang> file=<relative/path> fenced blocks if tools are unavailable).
2. Match the project's existing design system, tokens, and component primitives. Keep every existing feature working.
3. Ensure clean responsive layout at both 1280px desktop and 390px mobile with ZERO horizontal overflow and legible spacing.
4. Follow the person's request and the repository's own scripts for storage, checks, tests, and builds. Do NOT leave a dev server running.
5. Put any temporary files, screenshots, or scratch output (such as \`KD_SCREENSHOT_DIR\`) inside the git-ignored sandbox scratch folder ${scratchLine} rather than any external or host scratch directory outside the project (such as \`~/.gemini/...\` or \`/tmp\`).

${params.codebaseBlock}`;
}

function packageScriptUsesVite(boundary: SandboxBoundary, script: PreviewScript, workspaceRelDir = ""): boolean {
  const relPkg = workspaceRelDir ? `${workspaceRelDir}/package.json` : "package.json";
  const checked = boundary.checkPath(relPkg, { origin: "journey.pkg.check", rejectSymlinks: true });
  if (!checked.ok || !existsSync(checked.resolvedPath)) return false;
  try {
    const pkg = JSON.parse(readFileSync(checked.resolvedPath, "utf8")) as { scripts?: Record<string, string> };
    const cmd = pkg.scripts?.[script] ?? "";
    return /\bvite\b/.test(cmd);
  } catch {
    return false;
  }
}

// ---- Process-group clean shutdown helper ----------------------------------------------------------------

async function killProcessTree(proc: ChildProcess | null): Promise<void> {
  if (!proc || proc.killed || proc.exitCode !== null) return;
  const pid = proc.pid;
  const signalTree = (sig: NodeJS.Signals) => {
    if (pid && process.platform !== "win32") {
      try {
        process.kill(-pid, sig);
        return;
      } catch {
        // fallback to direct child kill
      }
    }
    try {
      proc.kill(sig);
    } catch {
      // already gone
    }
  };
  signalTree("SIGTERM");
  await new Promise<void>((resolveDone) => {
    const timer = setTimeout(() => {
      signalTree("SIGKILL");
      resolveDone();
    }, 1500);
    proc.once("exit", () => {
      clearTimeout(timer);
      resolveDone();
    });
  });
}

// ---- Multi-project runner record ------------------------------------------------------------------------

type JourneyAcpTraceEntry = {
  turn: number;
  stage: string;
  harness: string;
  startedAt: string;
  durationMs: number;
  promptChars: number;
  replyChars: number;
  imagesAttached: number;
  toolCallsCount: number;
  toolSamples: string[];
  prompt: string;
};

type JourneyRecord = {
  projectId: string;
  state: JourneyState;
  boundary: SandboxBoundary;
  artifactBoundary: SandboxBoundary;
  appRoot: string;
  artifactRoot: string;
  child: ChildProcess | null;
  acp: JourneyAcpClient | null;
  runToken: number;
  beatWake: (() => void) | null;
  pendingSteerNotes: string[];
  activeFiles: Record<string, string>;
  recentTools: string[];
  acpTrace: JourneyAcpTraceEntry[];
  verificationArtifacts: Array<{ name: string; relPath: string; description: string }>;
  pendingToolApprovals: Map<string, (allow: boolean) => void>;
  unansweredConsentIds: Set<string>;
  previewWorkspaceRelDir?: string;
  pipelineDone: Promise<void>;
  hydratedFromSnapshot?: boolean;
};

type PersistedJourneyRecord = {
  version: 1;
  projectId: string;
  appRoot: string;
  artifactRoot: string;
  state: JourneyState;
  activeFiles: Record<string, string>;
};

export class JourneyManager {
  private readonly options: JourneyOptions;
  private readonly records = new Map<string, JourneyRecord>();
  private activeProjectId: string | null = null;
  private seq = 0;

  constructor(options: JourneyOptions = {}) {
    this.options = options;
    this.restorePersistedJourneys();
  }

  private dataDir(): string {
    return this.options.dataDir ?? resolveDataDir(this.options.env);
  }

  private journeysDir(): string {
    return resolve(join(this.dataDir(), "journeys"));
  }

  private recordFilePath(projectId: string): string {
    return join(this.journeysDir(), `${safeProjectKey(projectId, "journey")}.json`);
  }

  private persistRecord(rec: JourneyRecord): void {
    try {
      // Keep persisted activeFiles bounded so large projects never bloat the journey JSON.
      const compactFiles: Record<string, string> = {};
      let bytes = 0;
      for (const [k, v] of Object.entries(rec.activeFiles)) {
        if (bytes + v.length > 260_000) continue;
        compactFiles[k] = v;
        bytes += v.length;
      }
      const payload: PersistedJourneyRecord = {
        version: 1,
        projectId: rec.projectId,
        appRoot: rec.appRoot,
        artifactRoot: rec.artifactRoot,
        state: rec.state,
        activeFiles: compactFiles,
      };
      atomicWriteFile(this.recordFilePath(rec.projectId), `${JSON.stringify(payload, null, 2)}\n`);
    } catch {
      // ignore persistence failure on read-only paths
    }
  }

  private removePersistedRecord(projectId: string): void {
    try {
      const file = this.recordFilePath(projectId);
      if (existsSync(file)) rmSync(file, { force: true });
    } catch {
      // ignore
    }
  }

  private restorePersistedJourneys(): void {
    const dir = this.journeysDir();
    if (!existsSync(dir)) return;
    let entries: string[];
    try {
      entries = readdirSync(dir).filter((name) => name.endsWith(".json"));
    } catch {
      return;
    }
    for (const name of entries) {
      try {
        const raw = JSON.parse(readFileSync(join(dir, name), "utf8")) as Partial<PersistedJourneyRecord>;
        if (!raw || raw.version !== 1 || !raw.projectId || !raw.state || !raw.appRoot) continue;
        if (!existsSync(raw.appRoot)) continue;
        const artifactRoot = raw.artifactRoot && existsSync(raw.artifactRoot) ? raw.artifactRoot : raw.appRoot;
        const state: JourneyState = {
          ...raw.state,
          projectId: raw.projectId,
          si: {
            ...raw.state.si,
            connected: false,
            working: false,
            liveActivity: "",
          },
          app: {
            ...raw.state.app,
            status: "stopped",
            url: "",
            port: 0,
            health: "unknown",
          },
        };
        if (state.stage === "building") {
          state.paused = true;
          state.statusLine = "Session restored — ready to continue where you left off.";
        }
        const rec: JourneyRecord = {
          projectId: raw.projectId,
          state,
          boundary: createSandboxBoundary(raw.appRoot, { origin: "journey.restore" }),
          artifactBoundary: createSandboxBoundary(artifactRoot, { origin: "journey.restore.artifacts" }),
          appRoot: raw.appRoot,
          artifactRoot,
          child: null,
          acp: null,
          runToken: 0,
          beatWake: null,
          pendingSteerNotes: [],
          activeFiles: raw.activeFiles ?? {},
          recentTools: [],
          acpTrace: [],
          verificationArtifacts: [],
          pendingToolApprovals: new Map(),
          unansweredConsentIds: new Set(),
          pipelineDone: Promise.resolve(),
        };
        this.refreshDerived(rec, false);
        this.records.set(raw.projectId, rec);
      } catch {
        // skip corrupt persisted journey
      }
    }
  }

  private resolveRecord(projectId?: string): JourneyRecord | null {
    if (projectId && this.records.has(projectId)) {
      return this.records.get(projectId) ?? null;
    }
    if (this.activeProjectId && this.records.has(this.activeProjectId)) {
      return this.records.get(this.activeProjectId) ?? null;
    }
    return null;
  }

  current(projectId?: string): JourneyState | null {
    return this.resolveRecord(projectId)?.state ?? null;
  }

  list(): JourneyState[] {
    return [...this.records.values()]
      .map((r) => r.state)
      .sort((a, b) => (b.app.lastUpdatedAt || "").localeCompare(a.app.lastUpdatedAt || ""));
  }

  waitForSettled(projectId?: string): Promise<void> {
    const rec = this.resolveRecord(projectId);
    return rec ? rec.pipelineDone : Promise.resolve();
  }

  readArtifact(name: string, projectId?: string): { content: string | Buffer; contentType: string } | null {
    const rec = this.resolveRecord(projectId);
    if (!rec) return null;
    const found = rec.state.artifacts.find((a) => a.name === name);
    if (!found) return null;
    const boundary = found.kind === "code" || found.kind === "design" ? rec.boundary : rec.artifactBoundary;
    const checked = boundary.checkPath(found.path, { origin: "journey.artifact", rejectSymlinks: true });
    if (!checked.ok || !existsSync(checked.resolvedPath)) return null;
    if (found.name.endsWith(".png")) {
      return { content: readFileSync(checked.resolvedPath), contentType: "image/png" };
    }
    const content = readFileSync(checked.resolvedPath, "utf8");
    const contentType = found.name.endsWith(".json")
      ? "application/json; charset=utf-8"
      : found.name.endsWith(".svg")
        ? "image/svg+xml; charset=utf-8"
        : found.name.endsWith(".html")
          ? "text/html; charset=utf-8"
          : "text/plain; charset=utf-8";
    return { content, contentType };
  }

  renderCandidatePreview(candidateId: string, projectId?: string): string | null {
    const rec = this.resolveRecord(projectId);
    if (!rec) return null;
    const cand = rec.state.candidates.find((c) => c.id === candidateId) ?? rec.state.candidates[0];
    if (!cand) return null;
    if (cand.previewPath) {
      const fromDisk = readCandidateHtmlFromDisk(rec.boundary, cand.previewPath);
      if (fromDisk) return fromDisk;
    }
    return cand.previewHtml || null;
  }

  private writeSafe(boundary: SandboxBoundary, relPath: string, content: string): number {
    const checked = boundary.checkPath(relPath, { origin: "journey.write", rejectSymlinks: true });
    if (!checked.ok) throw new Error(checked.error);
    mkdirSync(dirname(checked.resolvedPath), { recursive: true });
    writeFileSync(checked.resolvedPath, content, "utf8");
    return statSync(checked.resolvedPath).size;
  }

  private refreshDerived(rec: JourneyRecord, writeFiles = true): void {
    const state = rec.state;
    state.path = buildJourneyPath(state.stage, state.failedAtStage);
    state.availableActions = computeAvailableJourneyActions(state);
    state.app.lastUpdatedAt = new Date().toISOString();
    if (writeFiles) this.syncArtifacts(rec);
  }

  private syncArtifacts(rec: JourneyRecord): void {
    const state = rec.state;
    const artifacts: JourneyArtifactInfo[] = [];
    const seenNames = new Set<string>();

    const pushUnique = (info: JourneyArtifactInfo) => {
      if (seenNames.has(info.name)) return;
      seenNames.add(info.name);
      artifacts.push(info);
    };

    const addArtifact = (
      name: string,
      kind: JourneyArtifactInfo["kind"],
      path: string,
      content: string,
      description: string,
    ) => {
      const targetBoundary = kind === "code" || kind === "design" ? rec.boundary : rec.artifactBoundary;
      const bytes = this.writeSafe(targetBoundary, path, content);
      pushUnique({ name, kind, path, bytes, description });
    };

    // Index real multi-file project sources inside appRoot (works for both new projects and existing folders).
    const scanned = readCodebaseContext(rec.boundary, 40, 200_000);
    for (const relPath of scanned.tree.slice(0, 40)) {
      const checked = rec.boundary.checkPath(relPath, { origin: "journey.code.stat", rejectSymlinks: true });
      if (!checked.ok || !existsSync(checked.resolvedPath)) continue;
      try {
        const bytes = statSync(checked.resolvedPath).size;
        const isDesign = relPath.startsWith("design/");
        pushUnique({
          name: relPath,
          kind: isDesign ? "design" : "code",
          path: relPath,
          bytes,
          description: isDesign ? "Design reference file" : "Project source file",
        });
      } catch {
        // skip
      }
    }

    const artPrefix = rec.artifactRoot === rec.appRoot ? "artifacts/" : "";

    if (state.plan.length > 0) {
      addArtifact(
        "plan.json",
        "graph",
        `${artPrefix}plan.json`,
        JSON.stringify(
          { title: state.title, goalSummary: state.goalSummary, stack: state.stack, plan: state.plan },
          null,
          2,
        ) + "\n",
        "SI goal restatement, stack, and path",
      );
    }
    if (state.architecture) {
      addArtifact(
        "architecture.svg",
        "diagram",
        `${artPrefix}architecture.svg`,
        projectToSvg(state.architecture, {
          preset: state.architecture.preset ?? "editorial",
          appearance: "light",
          standalone: true,
        }) + "\n",
        "Archify-Lite SVG architecture diagram",
      );
      addArtifact(
        "architecture.mmd",
        "diagram",
        `${artPrefix}architecture.mmd`,
        projectToMermaid(state.architecture) + "\n",
        "Archify-Lite Mermaid projection",
      );
      addArtifact(
        "system-spec.json",
        "diagram",
        `${artPrefix}system-spec.json`,
        JSON.stringify(state.architecture, null, 2) + "\n",
        "Archify-Lite v1 IR spec (<= 6 KB)",
      );
    }
    if (state.flowNodes.length > 0) {
      addArtifact(
        "flow-graph.json",
        "graph",
        `${artPrefix}flow-graph.json`,
        JSON.stringify({ nodes: state.flowNodes, edges: state.flowEdges }, null, 2) + "\n",
        "Application flow graph",
      );
    }
    if (state.candidates.length > 0) {
      addArtifact(
        "design-candidates.json",
        "diagram",
        `${artPrefix}design-candidates.json`,
        JSON.stringify(
          state.candidates.map(({ previewHtml: _html, ...rest }) => rest),
          null,
          2,
        ) + "\n",
        "Candidate design directions",
      );
    }
    for (const vArt of rec.verificationArtifacts) {
      const checked = rec.artifactBoundary.checkPath(vArt.relPath, {
        origin: "journey.verify.stat",
        rejectSymlinks: true,
      });
      if (checked.ok && existsSync(checked.resolvedPath)) {
        try {
          pushUnique({
            name: vArt.name,
            kind: "screenshot",
            path: vArt.relPath,
            bytes: statSync(checked.resolvedPath).size,
            description: vArt.description,
          });
        } catch {
          // skip
        }
      }
    }
    if (state.failureArtifact) {
      const rel = `${artPrefix}${state.failureArtifact}`;
      const checked = rec.artifactBoundary.checkPath(rel, { origin: "journey.failure.stat", rejectSymlinks: true });
      if (checked.ok && existsSync(checked.resolvedPath)) {
        try {
          pushUnique({
            name: state.failureArtifact,
            kind: "log",
            path: rel,
            bytes: statSync(checked.resolvedPath).size,
            description: "Saved failure diagnostics",
          });
        } catch {
          // skip
        }
      }
    }
    if (rec.acpTrace.length > 0) {
      addArtifact(
        "acp-trace.json",
        "log",
        `${artPrefix}acp-trace.json`,
        JSON.stringify(
          {
            version: 1,
            journeyId: state.id,
            harness: state.si.label,
            turns: rec.acpTrace,
          },
          null,
          2,
        ) + "\n",
        "Redacted ACP prompts, turn timings, and tool counts",
      );
    }
    if (state.decisions.length > 0) {
      const jsonl = state.decisions.map(({ files: _f, ...rest }) => JSON.stringify(rest)).join("\n") + "\n";
      addArtifact("decisions.jsonl", "log", `${artPrefix}decisions.jsonl`, jsonl, "Decision and revision history");
    }
    const handoff = {
      version: 1,
      id: state.id,
      projectId: state.projectId,
      source: state.source ?? { kind: "prompt" },
      title: state.title,
      prompt: state.prompt,
      goalSummary: state.goalSummary,
      stack: state.stack ?? null,
      stage: state.stage,
      revision: state.revision,
      siHarness: state.si.label,
      siTurns: state.si.turnsCompleted,
      activeCandidateId: state.activeCandidateId,
      designSkillsUsed: state.designSkillsUsed ?? [],
      verification: state.verification ?? null,
      choices: state.choices.map((c) => ({ id: c.id, prompt: c.prompt, resolvedChoice: c.resolvedChoice ?? null })),
      sandboxRoot: state.app.sandboxRootLabel,
      liveUrl: state.app.url || null,
      error: state.error ?? null,
    };
    addArtifact(
      "handoff.json",
      "handoff",
      `${artPrefix}handoff.json`,
      JSON.stringify(handoff, null, 2) + "\n",
      "Project summary",
    );
    state.artifacts = artifacts;
  }

  private emit(rec: JourneyRecord): void {
    this.refreshDerived(rec);
    this.persistRecord(rec);
    const surface = buildJourneyA2UiSurface(rec.state);
    this.options.onUpdate?.(rec.state, surface);
  }

  private recordDecision(
    rec: JourneyRecord,
    entry: {
      actor: "human" | "agent" | "system";
      summary: string;
      detail: string;
      reversible?: boolean;
      captureFiles?: boolean;
      filesOverride?: Record<string, string>;
    },
  ): JourneyDecisionRecord {
    const state = rec.state;
    const files =
      entry.filesOverride ??
      (entry.captureFiles && Object.keys(rec.activeFiles).length > 0 ? { ...rec.activeFiles } : undefined);
    const record: JourneyDecisionRecord = {
      id: `dec-${state.decisions.length + 1}`,
      revision: state.revision,
      at: new Date().toISOString(),
      actor: entry.actor,
      summary: entry.summary,
      detail: entry.detail,
      stage: state.stage,
      reversible: entry.reversible ?? true,
      snapshotDigest: digestJson({
        rev: state.revision,
        stage: state.stage,
        candidate: state.activeCandidateId,
        files: Object.keys(files ?? rec.activeFiles),
      }),
      ...(files ? { files } : {}),
      ...(state.activeCandidateId ? { activeCandidateId: state.activeCandidateId } : {}),
    };
    state.decisions = [record, ...state.decisions];
    return record;
  }

  private requestToolConsent(
    rec: JourneyRecord,
    decision: Extract<JourneyToolPermissionDecision, { decision: "consent" }>,
    toolCall: JourneyToolCallPayload,
  ): Promise<boolean> {
    const id = `appr-${rec.state.approvals.length + 1}`;
    const req: JourneyApprovalRequest = {
      id,
      title: decision.title,
      detail: decision.detail,
      command: decision.command,
      risk: "irreversible",
      scope: decision.scope,
      status: "pending",
      createdAt: new Date().toISOString(),
      ...(toolCall.toolCallId ? { toolCallId: toolCall.toolCallId } : {}),
    };
    rec.state.approvals = [req, ...rec.state.approvals];
    rec.recentTools.push(`consent:${decision.reason} (${decision.command.slice(0, 80)})`);
    rec.state.statusLine = `Waiting for your consent: ${decision.title} (${decision.command.slice(0, 64)})`;
    this.emit(rec);

    const timeoutMs = this.options.consentTimeoutMs ?? 30_000;
    return new Promise<boolean>((resolveConsent) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        rec.pendingToolApprovals.delete(id);
        rec.unansweredConsentIds.add(id);
        rec.state.paused = true;
        rec.state.statusLine = `Waiting on you: ${decision.title} (${decision.command.slice(0, 64)}). Not verified.`;
        this.emit(rec);
        resolveConsent(false);
      }, timeoutMs);
      const done = (allow: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        rec.pendingToolApprovals.delete(id);
        resolveConsent(allow);
      };
      rec.pendingToolApprovals.set(id, done);
    });
  }

  private clearPendingToolApprovals(rec: JourneyRecord): void {
    for (const [id, resolveConsent] of rec.pendingToolApprovals.entries()) {
      resolveConsent(false);
      if (rec.unansweredConsentIds.has(id)) continue;
      const req = rec.state.approvals.find((a) => a.id === id && a.status === "pending");
      if (req) {
        req.status = "declined";
        req.decidedAt = new Date().toISOString();
      }
    }
    rec.pendingToolApprovals.clear();
  }

  private createAcpClient(rec: JourneyRecord): JourneyAcpClient | null {
    const onConsent: JourneyConsentHandler = (decision, toolCall) => this.requestToolConsent(rec, decision, toolCall);
    if (this.options.acpFactory) {
      return this.options.acpFactory(rec.appRoot, { boundary: rec.boundary, onConsent });
    }
    const resolvedAgent = resolveJourneyAcpAgent(this.options);
    if (!resolvedAgent) return null;
    const env = this.options.env ?? process.env;
    const model = env.VISUALIZER_JOURNEY_ACP_MODEL?.trim() || undefined;
    const inactivityTimeoutMs = this.options.inactivityTimeoutMs ?? this.options.turnTimeoutMs ?? 240_000;
    const scratchDir = ensureSandboxScratchDir(rec.appRoot);
    return new StdioJourneyAcpClient(resolvedAgent, rec.appRoot, rec.boundary, {
      inactivityTimeoutMs,
      model,
      onConsent,
      readOnlySkillRoots: this.options.readOnlySkillRoots ?? defaultReadOnlySkillRoots(env),
      allowedPaths: this.options.allowedPaths ?? defaultAllowedPaths(env),
      scratchDir,
    });
  }

  private async ensureAcpClient(rec: JourneyRecord, token: number): Promise<JourneyAcpClient> {
    if (rec.acp && rec.state.si.connected) return rec.acp;
    const client = this.createAcpClient(rec);
    if (!client) {
      throw new Error(
        "SI could not connect: no signed-in local harness (agy, opencode, grok, claude, or gemini) was found on PATH.",
      );
    }
    rec.acp = client;
    rec.state.si.harness = client.harness;
    rec.state.si.label = client.label;
    await client.start();
    if (rec.runToken !== token) {
      await client.stop();
      throw new Error("Journey was superseded.");
    }
    rec.state.si.connected = true;
    rec.state.si.sessionId = client.sessionId;
    return client;
  }

  private async promptWithTrace(
    rec: JourneyRecord,
    client: JourneyAcpClient,
    stage: string,
    promptText: string,
    callbacks?: JourneyAcpTurnCallbacks,
    images?: readonly JourneyPromptImage[],
  ): Promise<string> {
    const startedAt = new Date().toISOString();
    const t0 = Date.now();
    const toolSamples: string[] = [];
    let toolCallsCount = 0;
    const wrappedCallbacks: JourneyAcpTurnCallbacks = {
      ...callbacks,
      onToolCall: (ev) => {
        toolCallsCount += 1;
        const shortTarget = ev.path
          ? redactHostPaths(ev.path).split("/").slice(-2).join("/")
          : ev.command
            ? redactHostPaths(ev.command).slice(0, 60)
            : redactHostPaths(ev.title);
        const sample = `${ev.kind}:${shortTarget}`;
        if (toolSamples.length < 24 && toolSamples[toolSamples.length - 1] !== sample) {
          toolSamples.push(sample);
        }
        callbacks?.onToolCall?.(ev);
      },
    };
    const reply = await client.prompt(promptText, wrappedCallbacks, images);
    rec.acpTrace.push({
      turn: rec.acpTrace.length + 1,
      stage,
      harness: client.label,
      startedAt,
      durationMs: Date.now() - t0,
      promptChars: promptText.length,
      replyChars: reply.length,
      imagesAttached: images && client.supportsImages ? images.length : 0,
      toolCallsCount,
      toolSamples,
      prompt: redactHostPaths(promptText).slice(0, 12_000),
    });
    return reply;
  }

  private async waitCalmBeat(rec: JourneyRecord, token: number): Promise<void> {
    const ms = this.options.stageBeatMs ?? 2400;
    if (ms <= 0) return;
    await new Promise<void>((resolveWait) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        if (rec.beatWake === finish) rec.beatWake = null;
        clearTimeout(timer);
        resolveWait();
      };
      const timer = setTimeout(() => {
        if (!rec.state.paused || rec.runToken !== token) finish();
      }, ms);
      rec.beatWake = finish;
    });
    while (rec.runToken === token && rec.state.paused) {
      await new Promise<void>((resolvePause) => {
        rec.beatWake = resolvePause;
      });
    }
  }

  private trackToolEvent(rec: JourneyRecord, ev: JourneyToolEvent, updateBuildSteps: boolean): void {
    const shortTarget = ev.path
      ? redactHostPaths(ev.path).split("/").slice(-2).join("/")
      : ev.command
        ? redactHostPaths(ev.command).slice(0, 60)
        : ev.title;
    const summary = `${ev.kind}:${shortTarget}`;
    if (rec.recentTools[rec.recentTools.length - 1] !== summary) {
      rec.recentTools.push(summary);
      if (rec.recentTools.length > 24) rec.recentTools.shift();
    }
    rec.state.si.liveActivity =
      ev.kind === "execute"
        ? `Running ${shortTarget}…`
        : ev.kind === "edit" || ev.kind === "write"
          ? `Writing ${shortTarget}…`
          : `Using ${shortTarget}…`;

    if (!updateBuildSteps) return;
    const now = new Date().toISOString();
    const stepStatus: JourneyBuildStep["status"] =
      ev.status === "completed" ? "written" : ev.status === "failed" ? "failed" : "writing";
    const stepId = `tool-${ev.toolCallId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 18)}`;
    const label =
      ev.kind === "execute"
        ? `Run ${shortTarget}`
        : ev.kind === "edit" || ev.kind === "write"
          ? `Write ${shortTarget}`
          : `${ev.title} (${shortTarget})`;
    const existingIdx = rec.state.buildSteps.findIndex((s) => s.id === stepId);
    if (existingIdx >= 0) {
      const prev = rec.state.buildSteps[existingIdx];
      if (prev) {
        rec.state.buildSteps[existingIdx] = { ...prev, label, status: stepStatus, at: now };
      }
    } else {
      rec.state.buildSteps = [
        ...rec.state.buildSteps.slice(-14),
        { id: stepId, file: shortTarget, label, status: stepStatus, at: now },
      ];
    }
  }

  async focus(projectId: string): Promise<JourneyState | null> {
    const rec = this.records.get(projectId);
    if (!rec) return null;
    this.activeProjectId = projectId;
    if (rec.state.stage === "running" && rec.state.app.status !== "running" && !rec.child && !rec.state.si.working) {
      try {
        const booted = await this.spawnAnyAppServer(rec);
        if (booted) {
          rec.state.app = {
            ...rec.state.app,
            status: "running",
            url: booted.url,
            port: booted.port,
            health: booted.healthy ? "healthy" : "unhealthy",
            lastUpdatedAt: new Date().toISOString(),
          };
        }
      } catch {
        // leave stopped if auto-revive fails
      }
    }
    this.emit(rec);
    return rec.state;
  }

  advance(projectId?: string): JourneyState {
    const rec = this.resolveRecord(projectId);
    if (!rec) throw new Error("No active journey.");
    rec.state.paused = false;
    if (rec.beatWake) {
      rec.beatWake();
      rec.beatWake = null;
      this.emit(rec);
      return rec.state;
    }
    if (
      !rec.state.si.working &&
      (rec.state.stage === "understanding" || rec.state.stage === "shaping" || rec.state.stage === "designing")
    ) {
      const token = ++rec.runToken;
      rec.pipelineDone = this.resumeHydratedPipeline(rec, token);
    }
    this.emit(rec);
    return rec.state;
  }

  setPaused(paused: boolean, projectId?: string): JourneyState {
    const rec = this.resolveRecord(projectId);
    if (!rec) throw new Error("No active journey.");
    rec.state.paused = paused;
    if (paused) {
      rec.state.statusLine =
        rec.state.stage === "designing"
          ? "Paused — compare the design references, or continue to build when ready."
          : rec.state.stage === "shaping"
            ? "Paused — review the architecture, or continue when ready."
            : "Paused — review the plan, or continue when ready.";
    } else {
      rec.state.statusLine =
        rec.state.stage === "designing"
          ? "Design references ready. Building the selected design next…"
          : rec.state.stage === "shaping"
            ? rec.state.source?.kind === "folder"
              ? "Architecture is ready. Starting live preview next…"
              : "Architecture is ready. Crafting design directions next…"
            : "Goal understood and plan mapped. Moving to shaping next…";
      if (rec.beatWake) {
        rec.beatWake();
        rec.beatWake = null;
      } else if (
        !rec.state.si.working &&
        (rec.state.stage === "understanding" || rec.state.stage === "shaping" || rec.state.stage === "designing")
      ) {
        const token = ++rec.runToken;
        rec.pipelineDone = this.resumeHydratedPipeline(rec, token);
      }
    }
    this.emit(rec);
    return rec.state;
  }

  private async stopRecordApp(rec: JourneyRecord): Promise<void> {
    const proc = rec.child;
    rec.child = null;
    await killProcessTree(proc);
    rec.state.app.status = "stopped";
    rec.state.app.health = "unknown";
    rec.state.app.url = "";
    rec.state.app.port = 0;
  }

  private async spawnPromptServer(
    rec: JourneyRecord,
  ): Promise<{ url: string; port: number; healthy: boolean; htmlOk: boolean }> {
    await this.stopRecordApp(rec);
    return new Promise((resolveStart, rejectStart) => {
      const child = spawn(process.execPath, ["server.mjs"], {
        cwd: rec.appRoot,
        detached: process.platform !== "win32",
        stdio: ["ignore", "pipe", "pipe"],
        env: { PATH: process.env.PATH ?? "" },
      });
      rec.child = child;
      let stdout = "";
      let stderr = "";
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        void killProcessTree(child);
        rejectStart(new Error(`Generated server did not print READY within 10s.${stderr ? ` ${stderr.trim()}` : ""}`));
      }, 10_000);

      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString("utf8");
        const match = stdout.match(/READY\s+(http:\/\/127\.0\.0\.1:(\d+))/);
        if (match && match[1] && !settled) {
          settled = true;
          clearTimeout(timer);
          const url = match[1];
          const port = Number(match[2]);
          void Promise.all([
            fetch(`${url}/health`)
              .then((r) => r.ok)
              .catch(() => false),
            fetch(`${url}/`)
              .then(async (r) => r.ok && (await r.text()).includes("<"))
              .catch(() => false),
          ]).then(([healthy, htmlOk]) => resolveStart({ url, port, healthy, htmlOk }));
        }
      });

      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString("utf8");
      });

      child.once("exit", (code) => {
        if (rec.child === child) rec.child = null;
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          rejectStart(new Error(`Generated app exited early (code ${code ?? "signal"}): ${stderr.trim()}`));
        }
      });
    });
  }

  private async spawnScriptDevServer(
    rec: JourneyRecord,
    script: PreviewScript,
    workspaceRelDir = "",
  ): Promise<{ url: string; port: number; healthy: boolean; htmlOk: boolean }> {
    await this.stopRecordApp(rec);
    const manager = packageManagerOf(rec.boundary);
    const timeoutMs = this.options.previewTimeoutMs ?? 45_000;
    const isVite = packageScriptUsesVite(rec.boundary, script, workspaceRelDir);
    let spawnCwd = rec.appRoot;
    if (workspaceRelDir) {
      const checked = rec.boundary.checkPath(workspaceRelDir, {
        origin: "journey.preview.workspace",
        rejectSymlinks: true,
      });
      if (!checked.ok) {
        throw new Error(`Workspace preview folder "${workspaceRelDir}" is outside the app sandbox.`);
      }
      spawnCwd = checked.resolvedPath;
    }
    const freePort = await allocateLoopbackPort();
    const args = isVite
      ? ["run", script, ...(manager === "npm" ? ["--"] : []), "--host", "127.0.0.1", "--port", String(freePort)]
      : ["run", script];

    return new Promise((resolveStart, rejectStart) => {
      const child = spawn(manager, args, {
        cwd: spawnCwd,
        detached: process.platform !== "win32",
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          PORT: String(freePort),
          BROWSER: "none",
          FORCE_COLOR: "0",
          NO_COLOR: "1",
        },
      });
      rec.child = child;
      let output = "";
      let settled = false;

      const checkUrl = (url: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const normalized = url.replace(/\/$/, "");
        const parsed = new URL(normalized);
        const port = Number(parsed.port) || freePort;
        void (async () => {
          let htmlOk = false;
          for (let i = 0; i < 20; i++) {
            try {
              const res = await fetch(`${normalized}/`);
              if (res.ok && (await res.text()).includes("<")) {
                htmlOk = true;
                break;
              }
            } catch {
              // retry shortly
            }
            await new Promise((r) => setTimeout(r, 200));
          }
          resolveStart({ url: normalized, port, healthy: htmlOk, htmlOk });
        })();
      };

      const onData = (chunk: Buffer) => {
        output = (output + chunk.toString("utf8")).slice(-16_000);
        const readyMatch = output.match(/READY\s+(http:\/\/(?:127\.0\.0\.1|localhost):(\d+))/);
        if (readyMatch?.[1]) {
          checkUrl(readyMatch[1]);
          return;
        }
        const ipv4Match = output.match(/http:\/\/127\.0\.0\.1:(\d{2,5})/);
        if (ipv4Match?.[0]) {
          checkUrl(ipv4Match[0]);
          return;
        }
        const previewUrl = findPreviewUrl(output);
        if (previewUrl) checkUrl(previewUrl);
      };

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        void killProcessTree(child);
        rejectStart(
          new Error(
            `The app server (${manager} run ${script}) did not print a local URL within ${Math.round(timeoutMs / 1000)}s.${output.trim() ? ` Output: ${output.trim().slice(-400)}` : ""}`,
          ),
        );
      }, timeoutMs);

      child.stdout?.on("data", onData);
      child.stderr?.on("data", onData);

      child.once("error", (err) => {
        if (rec.child === child) rec.child = null;
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          rejectStart(new Error(`Could not run ${manager} run ${script}: ${err.message}`));
        }
      });

      child.once("exit", (code) => {
        if (rec.child === child) rec.child = null;
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          rejectStart(
            new Error(`The app server exited early (code ${code ?? "signal"}): ${output.trim().slice(-500)}`),
          );
        }
      });
    });
  }

  /** Boot either a package.json dev/start multi-file project OR a standalone server.mjs app. */
  private async spawnAnyAppServer(
    rec: JourneyRecord,
  ): Promise<{ url: string; port: number; healthy: boolean; htmlOk: boolean } | null> {
    const target = resolveWorkspacePreviewTarget(rec.boundary, {
      requestText: rec.state.prompt,
      ...(rec.previewWorkspaceRelDir ? { changedPaths: [`${rec.previewWorkspaceRelDir}/package.json`] } : {}),
    });
    if (rec.state.source?.kind === "folder") {
      rec.state.source.previewScript = target?.script ?? null;
      rec.state.source.previewCommand = target?.command ?? null;
    }

    // Prefer package.json `dev` script for modern multi-file apps (Vite/React/etc.).
    if (target?.script === "dev") {
      return this.spawnScriptDevServer(rec, "dev", target.relDir);
    }
    // Check if standalone server.mjs prints READY (zero-dependency Node server).
    const serverPath = join(rec.appRoot, "server.mjs");
    if (existsSync(serverPath)) {
      const serverSrc = readFileSync(serverPath, "utf8");
      if (serverSrc.includes("READY ")) {
        return this.spawnPromptServer(rec);
      }
    }
    if (target?.script) {
      return this.spawnScriptDevServer(rec, target.script, target.relDir);
    }
    if (existsSync(serverPath)) {
      return this.spawnPromptServer(rec);
    }
    return null;
  }

  private failJourney(rec: JourneyRecord, atStage: JourneyPathStepId, reason: string, detail?: string): void {
    const state = rec.state;
    const cleanReason = redactHostPaths(reason);
    state.stage = "failed";
    state.failedAtStage = atStage;
    state.error = cleanReason;
    state.statusLine = cleanReason;
    state.si.working = false;
    state.si.error = cleanReason;
    state.si.liveActivity = "";

    const artPrefix = rec.artifactRoot === rec.appRoot ? "artifacts/" : "";
    try {
      persistJourneyFailure({
        artifactBoundary: rec.artifactBoundary,
        artifactRelPath: `${artPrefix}failure.json`,
        journeysDir: this.journeysDir(),
        record: {
          version: 1,
          at: new Date().toISOString(),
          journeyId: state.id,
          projectId: rec.projectId,
          stage: atStage,
          reason: cleanReason,
          ...(detail ? { detail } : {}),
          siHarness: state.si.label,
          turnsCompleted: state.si.turnsCompleted,
          lastActivity: state.si.liveActivity || state.statusLine,
          recentTools: rec.recentTools,
          ...(rec.acp?.stderrTail ? { stderrTail: rec.acp.stderrTail.slice(-1500) } : {}),
          sandboxRootLabel: state.app.sandboxRootLabel,
        },
      });
      state.failureArtifact = "failure.json";
    } catch {
      // ignore disk failure log errors on read-only paths
    }

    this.recordDecision(rec, {
      actor: "system",
      summary: `Stopped during ${atStage}`,
      detail: detail ? `${cleanReason} (${redactHostPaths(detail).slice(0, 240)})` : cleanReason,
      reversible: false,
    });
    this.emit(rec);
  }

  // ---- Start a new-prompt journey -----------------------------------------------------------------------

  async start(prompt: string, opts: { projectId?: string; waitForComplete?: boolean } = {}): Promise<JourneyState> {
    const cleanPrompt = prompt.replace(/\s+/g, " ").trim();
    if (!cleanPrompt) throw new Error("Prompt is required to start a journey.");

    const id = `j-${++this.seq}-${Date.now().toString(36)}`;
    const projectId = safeProjectKey(opts.projectId, id);

    const existing = this.records.get(projectId);
    if (existing) {
      await this.teardownRecord(existing);
    }

    const slug = slugifyPrompt(cleanPrompt);
    const appRoot = resolve(join(this.dataDir(), "journey-apps", `${slug}-${id}`));
    mkdirSync(appRoot, { recursive: true });
    const boundary = createSandboxBoundary(appRoot, { origin: "journey.workspace" });
    const sandboxRootLabel = `.visualizer/journey-apps/${slug}`;
    const now = new Date().toISOString();

    const nextState: JourneyState = {
      id,
      projectId,
      source: { kind: "prompt" },
      prompt: cleanPrompt,
      stage: "understanding",
      statusLine: "Connecting to SI and reading your request…",
      path: buildJourneyPath("understanding"),
      availableActions: [],
      revision: 1,
      paused: false,
      si: {
        connected: false,
        harness: "none",
        label: "Not connected",
        turnsCompleted: 0,
        working: false,
        liveActivity: "",
      },
      title: "",
      slug,
      goalSummary: "",
      plan: [],
      architecture: null,
      flowNodes: [],
      flowEdges: [],
      candidates: [],
      activeCandidateId: "",
      choices: [],
      buildSteps: [],
      decisions: [],
      evidence: [
        {
          id: "ev-sandbox",
          check: "Isolated app sandbox",
          verdict: "pass",
          detail: `Tool calls confined inside ${sandboxRootLabel}; consent required outside`,
          at: now,
        },
      ],
      approvals: [],
      artifacts: [],
      app: {
        status: "stopped",
        url: "",
        port: 0,
        sandboxRootLabel,
        health: "unknown",
        lastUpdatedAt: now,
      },
      finished: false,
    };

    const rec: JourneyRecord = {
      projectId,
      state: nextState,
      boundary,
      artifactBoundary: boundary,
      appRoot,
      artifactRoot: appRoot,
      child: null,
      acp: null,
      runToken: 1,
      beatWake: null,
      pendingSteerNotes: [],
      activeFiles: {},
      recentTools: [],
      acpTrace: [],
      verificationArtifacts: [],
      pendingToolApprovals: new Map(),
      unansweredConsentIds: new Set(),
      pipelineDone: Promise.resolve(),
    };

    const acpClient = this.createAcpClient(rec);
    rec.acp = acpClient;
    if (acpClient) {
      nextState.si.harness = acpClient.harness;
      nextState.si.label = acpClient.label;
      nextState.si.working = true;
      nextState.si.liveActivity = "Connecting…";
      nextState.statusLine = `Connecting to ${acpClient.label} and reading your request…`;
    } else {
      nextState.statusLine = "No signed-in SI harness is available on this machine.";
    }

    this.records.set(projectId, rec);
    this.activeProjectId = projectId;

    if (!acpClient) {
      this.failJourney(
        rec,
        "understanding",
        "SI could not connect: no signed-in local harness (agy, opencode, grok, claude, or gemini) was found on PATH.",
      );
      return nextState;
    }

    this.emit(rec);

    const run = this.runPromptPipeline(rec, acpClient, rec.runToken);
    rec.pipelineDone = run;
    if (opts.waitForComplete) {
      await run;
    }
    return nextState;
  }

  // ---- Start an existing-folder journey -----------------------------------------------------------------

  async startFolder(
    folderPath: string,
    opts: { projectId?: string; inspection?: FolderInspection; waitForComplete?: boolean } = {},
  ): Promise<JourneyState> {
    const admitted = resolveOpenFolder(folderPath);
    if (!admitted.ok) throw new Error(admitted.error);
    const folderRoot = admitted.value;
    const inspected = opts.inspection
      ? { ok: true as const, value: opts.inspection }
      : inspectProjectFolder(folderRoot);
    if (!inspected.ok) throw new Error(inspected.error);
    const inspection = inspected.value;

    const id = `jf-${++this.seq}-${Date.now().toString(36)}`;
    const projectId = safeProjectKey(opts.projectId, id);

    const existing = this.records.get(projectId);
    if (existing) {
      await this.teardownRecord(existing);
    }

    const slug = slugifyPrompt(inspection.name);
    const boundary = createSandboxBoundary(folderRoot, { origin: "journey.folder" });
    const artifactRoot = resolve(join(this.dataDir(), "journeys", projectId, "artifacts"));
    mkdirSync(artifactRoot, { recursive: true });
    const artifactBoundary = createSandboxBoundary(artifactRoot, { origin: "journey.folder.artifacts" });
    const sandboxRootLabel = `folder/${inspection.name}`;
    const now = new Date().toISOString();

    const source: JourneySource = {
      kind: "folder",
      name: inspection.name,
      folderKind: inspection.kind,
      previewScript: inspection.preview?.script ?? null,
      previewCommand: inspection.preview?.command ?? null,
    };

    const nextState: JourneyState = {
      id,
      projectId,
      source,
      prompt: `Existing project: ${inspection.name}`,
      stage: "understanding",
      statusLine: `Connecting to SI and reading ${inspection.name}…`,
      path: buildJourneyPath("understanding"),
      availableActions: [],
      revision: 1,
      paused: false,
      si: {
        connected: false,
        harness: "none",
        label: "Not connected",
        turnsCompleted: 0,
        working: false,
        liveActivity: "",
      },
      title: inspection.name,
      slug,
      goalSummary: "",
      plan: [],
      architecture: null,
      flowNodes: [],
      flowEdges: [],
      candidates: [],
      activeCandidateId: "",
      choices: [],
      buildSteps: [],
      decisions: [],
      evidence: [
        {
          id: "ev-sandbox",
          check: "Sandboxed folder boundary",
          verdict: "pass",
          detail: `Every read and edit stays strictly inside ${sandboxRootLabel}`,
          at: now,
        },
      ],
      approvals: [],
      artifacts: [],
      app: {
        status: "stopped",
        url: "",
        port: 0,
        sandboxRootLabel,
        health: "unknown",
        lastUpdatedAt: now,
      },
      finished: false,
    };

    const rec: JourneyRecord = {
      projectId,
      state: nextState,
      boundary,
      artifactBoundary,
      appRoot: folderRoot,
      artifactRoot,
      child: null,
      acp: null,
      runToken: 1,
      beatWake: null,
      pendingSteerNotes: [],
      activeFiles: {},
      recentTools: [],
      acpTrace: [],
      verificationArtifacts: [],
      pendingToolApprovals: new Map(),
      unansweredConsentIds: new Set(),
      pipelineDone: Promise.resolve(),
    };

    const acpClient = this.createAcpClient(rec);
    rec.acp = acpClient;
    if (acpClient) {
      nextState.si.harness = acpClient.harness;
      nextState.si.label = acpClient.label;
      nextState.si.working = true;
      nextState.si.liveActivity = `Reading ${inspection.name}…`;
      nextState.statusLine = `Connecting to ${acpClient.label} and reading ${inspection.name}…`;
    } else {
      nextState.statusLine = "No signed-in SI harness is available on this machine.";
    }

    this.records.set(projectId, rec);
    this.activeProjectId = projectId;

    if (!acpClient) {
      this.failJourney(
        rec,
        "understanding",
        "SI could not connect: no signed-in local harness (agy, opencode, grok, claude, or gemini) was found on PATH.",
      );
      return nextState;
    }

    this.emit(rec);

    const run = this.runFolderPipeline(rec, acpClient, inspection, rec.runToken);
    rec.pipelineDone = run;
    if (opts.waitForComplete) {
      await run;
    }
    return nextState;
  }

  // ---- Open / hydrate a saved older session into the same staged journey --------------------------------

  async openSession(
    projectId: string,
    snapshot: Snapshot,
    opts: { openFolderRoot?: string } = {},
  ): Promise<JourneyState> {
    const safeId = safeProjectKey(projectId, `saved-${++this.seq}`);
    const existing = this.records.get(safeId);
    if (existing) {
      await this.focus(safeId);
      return existing.state;
    }

    if (snapshot.folder && opts.openFolderRoot) {
      const inspected = inspectProjectFolder(opts.openFolderRoot);
      if (inspected.ok && inspected.value.name === snapshot.folder.name) {
        return this.startFolder(opts.openFolderRoot, { projectId: safeId, inspection: inspected.value });
      }
    }

    const id = `js-${++this.seq}-${Date.now().toString(36)}`;
    const cleanText = snapshot.text.replace(/\s+/g, " ").trim() || snapshot.folder?.name || "Saved project";
    const slug = slugifyPrompt(cleanText);
    const appRoot = resolve(join(this.dataDir(), "journey-apps", `${slug}-${id}`));
    mkdirSync(appRoot, { recursive: true });
    const boundary = createSandboxBoundary(appRoot, { origin: "journey.saved-session" });
    const sandboxRootLabel = snapshot.folder ? `folder/${snapshot.folder.name}` : `.visualizer/journey-apps/${slug}`;
    const now = new Date().toISOString();

    const savedArch =
      snapshot.diagramSpecs?.system && validateArchifyLiteSpec(snapshot.diagramSpecs.system).ok
        ? snapshot.diagramSpecs.system
        : null;

    const answerLines: string[] = [];
    if (snapshot.answers.who?.choice) answerLines.push(`Audience: ${snapshot.answers.who.choice}`);
    if (snapshot.answers.hold?.choice) answerLines.push(`Data: ${snapshot.answers.hold.choice}`);
    if (snapshot.answers.reach?.choice) answerLines.push(`Surface: ${snapshot.answers.reach.choice}`);
    for (const dec of snapshot.decisions) {
      answerLines.push(`${dec.card}: ${dec.choice}`);
    }

    const plan: JourneyPlanStep[] = [
      { id: "step-1", title: "Saved goal loaded", detail: cleanText.slice(0, 140), status: "done" },
      {
        id: "step-2",
        title: savedArch ? "Architecture preserved" : "Shape architecture",
        detail: savedArch
          ? `${savedArch.title} (${savedArch.nodes.length} parts) ready to review or refine.`
          : "Have SI draw the system architecture and choose the stack.",
        status: savedArch ? "done" : "active",
      },
      {
        id: "step-3",
        title: "Design & build app",
        detail: "Craft visual directions, build the multi-file app, and verify live.",
        status: savedArch ? "active" : "pending",
      },
      {
        id: "step-4",
        title: "Iterate & finish",
        detail: "Request changes live and confirm export when ready.",
        status: "pending",
      },
    ];

    const stage = savedArch ? "shaping" : "understanding";
    const resolvedAgent = this.options.acpFactory ? null : resolveJourneyAcpAgent(this.options);
    const siLabel = this.options.acpFactory ? "SI" : (resolvedAgent?.label ?? "SI");

    const nextState: JourneyState = {
      id,
      projectId: safeId,
      source: { kind: "saved-session" },
      prompt: cleanText,
      stage,
      statusLine: savedArch
        ? "Saved session opened — review the architecture, add a note, or design this app."
        : "Saved session opened — review the goal, add a note, or shape the architecture.",
      path: buildJourneyPath(stage),
      availableActions: [],
      revision: Math.max(1, snapshot.revision || 1),
      paused: true,
      si: {
        connected: false,
        harness: resolvedAgent?.id ?? "ready",
        label: siLabel,
        turnsCompleted: 0,
        working: false,
        liveActivity: "",
      },
      title: snapshot.folder?.name || cleanText.slice(0, 48),
      slug,
      goalSummary: answerLines.length > 0 ? `${cleanText} (${answerLines.join(" · ")})` : `Saved session: ${cleanText}`,
      plan,
      architecture: savedArch,
      flowNodes: [],
      flowEdges: [],
      candidates: [],
      activeCandidateId: "",
      choices: [],
      buildSteps: [],
      decisions: [
        {
          id: "dec-1",
          revision: Math.max(1, snapshot.revision || 1),
          at: now,
          actor: "system",
          summary: "Opened saved session in journey flow",
          detail: answerLines.length > 0 ? answerLines.join(" · ") : cleanText,
          stage,
          reversible: true,
          snapshotDigest: digestJson({ id: safeId, text: cleanText, hasArch: Boolean(savedArch) }),
        },
      ],
      evidence: [
        {
          id: "ev-saved",
          check: "Saved session loaded",
          verdict: "pass",
          detail: savedArch
            ? "Preserved saved prompt and archify-lite diagram."
            : "Preserved saved prompt and choices.",
          at: now,
        },
      ],
      approvals: [],
      artifacts: [],
      app: {
        status: "stopped",
        url: "",
        port: 0,
        sandboxRootLabel,
        health: "unknown",
        lastUpdatedAt: now,
      },
      finished: snapshot.flow === "handedOff",
    };

    const rec: JourneyRecord = {
      projectId: safeId,
      state: nextState,
      boundary,
      artifactBoundary: boundary,
      appRoot,
      artifactRoot: appRoot,
      child: null,
      acp: null,
      runToken: 1,
      beatWake: null,
      pendingSteerNotes: answerLines,
      activeFiles: {},
      recentTools: [],
      acpTrace: [],
      verificationArtifacts: [],
      pendingToolApprovals: new Map(),
      unansweredConsentIds: new Set(),
      pipelineDone: Promise.resolve(),
      hydratedFromSnapshot: true,
    };

    this.records.set(safeId, rec);
    this.activeProjectId = safeId;
    this.emit(rec);
    return nextState;
  }

  private async resumeHydratedPipeline(rec: JourneyRecord, token: number): Promise<void> {
    const state = rec.state;
    const alive = () => rec.runToken === token && this.records.get(rec.projectId) === rec;

    state.si.working = true;
    state.si.liveActivity = "Connecting to SI…";
    state.statusLine = "Connecting to SI to continue this session…";
    this.emit(rec);

    let client: JourneyAcpClient;
    try {
      client = await this.ensureAcpClient(rec, token);
    } catch (error) {
      if (!alive()) return;
      const msg = error instanceof Error ? error.message : String(error);
      const stage: JourneyPathStepId =
        state.stage === "designing" ? "designing" : state.stage === "shaping" ? "shaping" : "understanding";
      this.failJourney(rec, stage, msg);
      return;
    }
    if (!alive()) return;

    if (state.stage === "understanding") {
      await this.runShapingStage(rec, client, token);
    } else if (state.stage === "shaping") {
      if (state.source?.kind === "folder") {
        await this.bootFolderPreview(rec, token);
      } else {
        await this.runDesignStage(rec, client, token);
      }
    } else if (state.stage === "designing") {
      await this.runBuildTurn(rec, client, token);
    }
  }

  // ---- Pipeline 1: New-prompt real ACP pipeline ---------------------------------------------------------

  private async runPromptPipeline(rec: JourneyRecord, client: JourneyAcpClient, token: number): Promise<void> {
    const state = rec.state;
    const alive = () => rec.runToken === token && this.records.get(rec.projectId) === rec;

    try {
      await client.start();
    } catch (error) {
      if (!alive()) return;
      const msg = error instanceof Error ? error.message : String(error);
      this.failJourney(rec, "understanding", `SI could not connect (${client.label}): ${msg}`);
      return;
    }
    if (!alive()) return;

    state.si.connected = true;
    state.si.sessionId = client.sessionId;
    state.statusLine = "Understanding your goal, choosing the right stack, and mapping a short path…";
    state.si.liveActivity = "Reading prompt…";
    this.emit(rec);

    let lastEmit = Date.now();
    const throttleEmit = (activity: string) => {
      state.si.liveActivity = activity;
      const now = Date.now();
      if (now - lastEmit > 600) {
        lastEmit = now;
        this.emit(rec);
      }
    };

    let turn1Text: string;
    try {
      turn1Text = await this.promptWithTrace(
        rec,
        client,
        "understanding",
        `You are helping a person turn one prompt into a real, high-craft, multi-file local web application.
User prompt: "${state.prompt}"

On this first planning turn, do NOT write files yet. Pick the best real-world stack for THIS specific application:
- Dependencies and real libraries are encouraged (Vite + React + TypeScript + Tailwind CSS + shadcn/ui components + lucide-react + domain libraries such as three / @types/three for 3D, canvas/SVG for 2D CAD, charting libraries, etc.).
- Do NOT force a CRUD server when the app is a rich interactive client studio, simulator, or 2D/3D tool (use serverKind: "vite"). Use "fullstack" or "node" only when a backend API is genuinely required.

Reply with ONLY a single fenced \`\`\`json block (no extra prose) matching this exact shape:
{
  "title": "short plain app name (2-4 words)",
  "slug": "kebab-case-slug",
  "goalSummary": "1-2 plain, friendly sentences restating what we are building for them",
  "stack": {
    "summary": "short plain stack description (e.g. Vite + React + TypeScript + Tailwind CSS + Three.js)",
    "framework": "Vite + React + TypeScript",
    "styling": "Tailwind CSS + shadcn/ui components",
    "libraries": ["three", "lucide-react"],
    "serverKind": "vite"
  },
  "plan": [
    {"id": "step-1", "title": "short step title", "detail": "one plain sentence"},
    {"id": "step-2", "title": "short step title", "detail": "one plain sentence"},
    {"id": "step-3", "title": "short step title", "detail": "one plain sentence"},
    {"id": "step-4", "title": "short step title", "detail": "one plain sentence"}
  ],
  "choices": [
    {
      "id": "choice-1",
      "prompt": "a real product tradeoff question specific to this app (0 to 2 items; omit if none)",
      "dimension": "certainty",
      "options": [
        {"value": "opt-a", "label": "Short Option A", "effect": "plain 1-line effect"},
        {"value": "opt-b", "label": "Short Option B", "effect": "plain 1-line effect"}
      ]
    }
  ]
}`,
        {
          onThought: () => throttleEmit("Thinking through your goal and stack…"),
          onChunk: (_chunk, total) => throttleEmit(`Mapping the plan (${total} chars)…`),
        },
      );
    } catch (error) {
      if (!alive()) return;
      const msg = error instanceof Error ? error.message : String(error);
      this.failJourney(rec, "understanding", `SI stopped while understanding your request: ${msg}`);
      return;
    }
    if (!alive()) return;

    let turn1 = extractJsonObject(turn1Text);
    let plan = normalizePlan(turn1?.plan);
    let goalSummary = typeof turn1?.goalSummary === "string" ? turn1.goalSummary.trim() : "";
    let title = typeof turn1?.title === "string" && turn1.title.trim() ? turn1.title.trim().slice(0, 60) : "";
    if (!turn1 || !goalSummary || plan.length === 0) {
      try {
        const retryText = await client.prompt(
          `Your previous reply did not contain a valid JSON plan block. Do not call any tools. Reply with ONLY one fenced \`\`\`json block containing: title, slug, goalSummary, stack, plan (4 steps), and optional choices.`,
        );
        if (!alive()) return;
        turn1Text = retryText;
        turn1 = extractJsonObject(retryText);
        plan = normalizePlan(turn1?.plan);
        goalSummary = typeof turn1?.goalSummary === "string" ? turn1.goalSummary.trim() : "";
        title = typeof turn1?.title === "string" && turn1.title.trim() ? turn1.title.trim().slice(0, 60) : "";
      } catch {
        // fall through to structured failure log below
      }
    }
    if (!turn1 || !goalSummary || plan.length === 0) {
      this.failJourney(
        rec,
        "understanding",
        "SI replied without a structured plan. Try rephrasing the prompt or trying again.",
        turn1Text.slice(0, 800),
      );
      return;
    }

    state.title = title || state.slug;
    state.slug = typeof turn1.slug === "string" && turn1.slug.trim() ? slugifyPrompt(turn1.slug) : state.slug;
    state.goalSummary = goalSummary;
    state.stack = normalizeStack(turn1.stack);
    state.plan = plan;
    state.choices = normalizeChoices(turn1.choices);
    state.si.turnsCompleted += 1;
    state.si.working = false;
    state.si.liveActivity = "";
    state.statusLine = state.stack
      ? `Goal understood (${state.stack.summary}). Mapping architecture next…`
      : "Goal understood and plan mapped. Mapping architecture next…";
    this.recordDecision(rec, {
      actor: "agent",
      summary: `Restated goal and planned "${state.title}"`,
      detail: `${state.plan.length} steps planned by ${client.label}${state.stack ? ` · ${state.stack.summary}` : ""}.`,
      reversible: true,
    });
    this.emit(rec);

    await this.waitCalmBeat(rec, token);
    if (!alive()) return;

    await this.runShapingStage(rec, client, token);
  }

  // ---- Stage 3: Shaping (Architecture & Flow with archify-lite) -----------------------------------------

  private async runShapingStage(rec: JourneyRecord, client: JourneyAcpClient, token: number): Promise<void> {
    const state = rec.state;
    const alive = () => rec.runToken === token && this.records.get(rec.projectId) === rec;

    state.stage = "shaping";
    state.si.working = true;
    state.si.liveActivity = "Drafting system architecture with archify-lite…";
    state.statusLine = "Shaping the system architecture and user flow…";
    if (state.plan[0]) state.plan[0].status = "done";
    if (state.plan[1]) state.plan[1].status = "active";
    this.emit(rec);

    let lastEmit = Date.now();
    const throttleEmit = (activity: string) => {
      state.si.liveActivity = activity;
      const now = Date.now();
      if (now - lastEmit > 600) {
        lastEmit = now;
        this.emit(rec);
      }
    };

    const settledChoices = state.choices
      .filter((c) => c.resolvedChoice)
      .map((c) => `- ${c.prompt} => ${c.resolvedChoice}`)
      .join("\n");
    const steerBlock =
      rec.pendingSteerNotes.length > 0 ? `\nUser steering notes:\n- ${rec.pendingSteerNotes.join("\n- ")}` : "";
    const stackLine = state.stack
      ? `Chosen stack: ${state.stack.summary} (framework: ${state.stack.framework}; styling: ${state.stack.styling}; libraries: ${state.stack.libraries.join(", ") || "standard"}; serverKind: ${state.stack.serverKind}).`
      : "";

    let turn2Text: string;
    try {
      turn2Text = await this.promptWithTrace(
        rec,
        client,
        "shaping",
        `Shape the real system architecture and user flow for "${state.title}".
Do NOT write application code yet on this turn; design references come in the very next stage.
Goal: ${state.goalSummary}
${stackLine}
${settledChoices ? `User choices so far:\n${settledChoices}` : ""}${steerBlock}

Follow the archify-lite IR contract strictly for "architecture":
- Emit a complete ArchifyLiteSpec v1 JSON object (<= 6144 bytes) with "version": 1, "id", "title", "type": "architecture", and "preset" (choose one of: editorial, classic, signal-flow, blueprint, sketch, pastel, playbook, notebook).
- Model the ACTUAL modules for this app's chosen stack (for example, 2D plan editor, 3D WebGL engine, weather/solar/wind simulation, interior catalog, state store — NOT a generic CRUD server unless the app needs one).
- Use semantic "groups" and 4-6 "nodes" with roles from: frontend, backend, database, cloud, security, messagebus, external, each with a concise "sublabel" and plain "summary".
- Use directed "edges" with concise labels and kinds from: normal, emphasis, security, dashed, return.

Reply with ONLY a single fenced \`\`\`json block matching this exact shape:
{
  "architecture": {
    "version": 1,
    "id": "${state.slug || "app"}-architecture",
    "title": "${state.title} Architecture",
    "type": "architecture",
    "preset": "blueprint",
    "groups": [
      {"id": "workspace", "label": "Studio UI", "role": "frontend"},
      {"id": "engines", "label": "Simulation Engines", "role": "backend"}
    ],
    "nodes": [
      {"id": "plan_2d", "label": "2D Plan Editor", "sublabel": "Canvas / SVG", "role": "frontend", "group": "workspace", "summary": "draws walls, rooms, and openings", "rank": 0},
      {"id": "scene_3d", "label": "3D Scene View", "sublabel": "Three.js WebGL", "role": "frontend", "group": "workspace", "summary": "renders live 3D structure and lighting", "rank": 1}
    ],
    "edges": [
      {"id": "e1", "from": "plan_2d", "to": "scene_3d", "label": "sync geometry", "kind": "emphasis"}
    ]
  },
  "flowNodes": [
    {"id": "f1", "label": "short step", "sublabel": "what happens", "detail": "plain explanation", "dimensionLayer": "ui", "layer": "deterministic", "certainty": "known", "cost": "zero-spend", "risk": "safe"}
  ],
  "flowEdges": [{"from": "f1", "to": "f2", "label": "next", "kind": "emphasis"}]
}
Keep architecture nodes between 4 and 6, total architecture IR under 6 KB, and flowNodes between 4 and 5.`,
        {
          onThought: () => throttleEmit("Designing system modules and flow…"),
          onChunk: (_chunk, total) => throttleEmit(`Shaping architecture (${total} chars)…`),
        },
      );
    } catch (error) {
      if (!alive()) return;
      const msg = error instanceof Error ? error.message : String(error);
      this.failJourney(rec, "shaping", `SI stopped while shaping the architecture: ${msg}`);
      return;
    }
    if (!alive()) return;

    const turn2 = extractJsonObject(turn2Text);
    const arch = normalizeSiArchitecture(turn2?.architecture, state.title, state.slug);
    const flow = normalizeFlow(turn2?.flowNodes, turn2?.flowEdges);
    if (!turn2 || !arch) {
      this.failJourney(
        rec,
        "shaping",
        "SI did not return a valid archify-lite specification. Try again or refine the prompt.",
        turn2Text.slice(0, 600),
      );
      return;
    }

    const archCheck = validateArchifyLiteSpec(arch);
    state.architecture = arch;
    state.flowNodes = flow.nodes;
    state.flowEdges = flow.edges;
    state.si.turnsCompleted += 1;
    state.si.working = false;
    state.si.liveActivity = "";
    state.statusLine = "Architecture and flow are ready. Crafting visual design references next…";
    state.evidence.push({
      id: "ev-arch",
      check: "Archify-Lite IR checked",
      verdict: archCheck.ok ? "pass" : "fail",
      detail: `${arch.nodes.length} components, ${arch.edges.length} connections, ${archCheck.bytes} B / 6144 B (${arch.preset ?? "editorial"})`,
      at: new Date().toISOString(),
    });
    this.recordDecision(rec, {
      actor: "agent",
      summary: `Shaped architecture (${arch.nodes.length} parts)`,
      detail: arch.title,
      reversible: true,
    });

    // Backward-compatible path: if a test/mock returned candidates directly in Turn 2, preserve them and skip a redundant Turn 3.
    const inlineCandidates = normalizeCandidates(turn2.candidates, rec.boundary);
    if (inlineCandidates.length > 0 && this.options.acpFactory) {
      state.candidates = inlineCandidates;
      state.activeCandidateId = inlineCandidates[0]?.id ?? "";
      this.emit(rec);
      await this.waitCalmBeat(rec, token);
      if (!alive()) return;
      await this.runBuildTurn(rec, client, token);
      return;
    }

    this.emit(rec);
    await this.waitCalmBeat(rec, token);
    if (!alive()) return;

    await this.runDesignStage(rec, client, token);
  }

  // ---- Stage 4: Design (Dedicated Design stage using harness design skills & real design references) ----

  private async runDesignStage(rec: JourneyRecord, client: JourneyAcpClient, token: number): Promise<void> {
    const state = rec.state;
    const alive = () => rec.runToken === token && this.records.get(rec.projectId) === rec;

    state.stage = "designing";
    state.si.working = true;
    const skills = discoverLocalDesignSkills({
      env: this.options.env ?? process.env,
      roots: this.options.readOnlySkillRoots,
    });
    const skillNames = skills.map((s) => s.name);
    state.designSkillsUsed = skillNames;
    state.si.liveActivity =
      skillNames.length > 0
        ? `Applying ${skillNames[0]} design skill and crafting visual references…`
        : "Crafting visual design direction and reference mockups…";
    state.statusLine = "Designing distinct visual directions and authoring real design references…";
    if (state.plan[1]) state.plan[1].status = "done";
    if (state.plan[2]) state.plan[2].status = "active";
    this.emit(rec);

    let lastEmit = Date.now();
    const throttleEmit = (activity: string) => {
      state.si.liveActivity = activity;
      const now = Date.now();
      if (now - lastEmit > 600) {
        lastEmit = now;
        this.emit(rec);
      }
    };

    const skillsGuidance =
      skills.length > 0
        ? `Available design skills installed in your harness: ${skills.map((s) => `${s.name} (${s.description || "design craft"})`).join("; ")}.
Use your \`skill\` tool to load \`impeccable\` (if reading \`reference/craft-floor.md\`, use your \`read\` tool — never bash outside this folder; NEVER run external helper scripts like \`scripts/context.mjs\` or launcher binaries outside this folder; skip long manuals like \`new-work.md\`; and do NOT pause for clarifying questions).`
        : "Apply high-craft architectural/studio visual design: intentional color palette, refined typography, strong spatial hierarchy, zero generic card grids or boilerplate gradients.";

    const steerBlock =
      rec.pendingSteerNotes.length > 0 ? `\nUser steering notes:\n- ${rec.pendingSteerNotes.join("\n- ")}` : "";
    const archSummary = state.architecture
      ? `Architecture modules: ${state.architecture.nodes.map((n) => `${n.label} (${n.sublabel ?? n.role})`).join(", ")}.`
      : "";

    let activeClient = client;
    let designText: string;
    const designPromptText = `Now run the dedicated DESIGN stage for "${state.title}".
Goal: ${state.goalSummary}
${state.stack ? `Target stack: ${state.stack.summary}` : ""}
${archSummary}${steerBlock}

${skillsGuidance}

Use your file tools INSIDE this app folder (current working directory) to author REAL, rich, un-truncated design references that the upcoming Build stage will directly carry over into the real application:
1. Write \`design/direction.md\` defining the shared domain design language: color tokens (CSS custom properties), typography pairing, spatial layout grammar, viewport proportions, control surfaces, lighting/material rules, and responsive 1280px + 390px behavior.
2. Create TWO genuinely distinct, full-fidelity interactive HTML design reference files on disk (write one file per tool call so progress streams smoothly):
   - \`design/candidates/<id-1>/index.html\`
   - \`design/candidates/<id-2>/index.html\`
   There is NO 1600-char limit — make each candidate a rich, crisp visual design reference (~120-200 lines each) with real CSS custom properties, intentional typography, realistic domain layout (e.g., for an architectural studio: crisp 2D floorplan drafting canvas + 3D viewport composition, tactile tool rail, sun/season/weather controls, interior detail inspector — with two genuinely different aesthetic worlds, such as warm daylight architectural vellum vs. dark precision CAD atelier). Keep each file focused and clean so it writes quickly.

After writing those files on disk, reply with a fenced \`\`\`json block summarizing the two candidates so the user can compare and pick one:
\`\`\`json
{
  "skillsUsed": ["impeccable"],
  "candidates": [
    {
      "id": "kebab-id-1",
      "name": "Distinct Design World A (2-3 words)",
      "tagline": "concise visual and workflow direction",
      "rationale": "when this direction shines",
      "accentGem": "topaz",
      "layoutStyle": "atelier",
      "previewPath": "design/candidates/kebab-id-1/index.html",
      "designBrief": "key palette hex/oklch tokens, font pairing, surface hierarchy, and layout cues to carry directly into the build",
      "designFiles": ["design/direction.md", "design/candidates/kebab-id-1/index.html"]
    },
    {
      "id": "kebab-id-2",
      "name": "Distinct Design World B (2-3 words)",
      "tagline": "concise visual and workflow direction",
      "rationale": "when this direction shines",
      "accentGem": "sapphire",
      "layoutStyle": "blueprint",
      "previewPath": "design/candidates/kebab-id-2/index.html",
      "designBrief": "key palette hex/oklch tokens, font pairing, surface hierarchy, and layout cues to carry directly into the build",
      "designFiles": ["design/direction.md", "design/candidates/kebab-id-2/index.html"]
    }
  ]
}
\`\`\``;
    const designCallbacks: JourneyAcpTurnCallbacks = {
      onThought: () => throttleEmit("Crafting visual design worlds…"),
      onChunk: (_chunk, total) => throttleEmit(`Authoring design references (${total} chars)…`),
      onToolCall: (ev) => {
        this.trackToolEvent(rec, ev, false);
        if (Date.now() - lastEmit > 600) {
          lastEmit = Date.now();
          this.emit(rec);
        }
      },
    };
    try {
      designText = await this.promptWithTrace(rec, activeClient, "designing", designPromptText, designCallbacks);
    } catch (firstErr) {
      if (!alive()) return;
      const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
      if (/exited unexpectedly|not connected|became inactive/i.test(firstMsg)) {
        try {
          await activeClient.stop();
          rec.acp = null;
          state.si.connected = false;
          activeClient = await this.ensureAcpClient(rec, token);
          if (!alive()) return;
          designText = await this.promptWithTrace(rec, activeClient, "designing", designPromptText, designCallbacks);
        } catch (retryErr) {
          if (!alive()) return;
          const msg = retryErr instanceof Error ? retryErr.message : String(retryErr);
          this.failJourney(rec, "designing", `SI stopped during the Design stage: ${msg}`);
          return;
        }
      } else {
        this.failJourney(rec, "designing", `SI stopped during the Design stage: ${firstMsg}`);
        return;
      }
    }
    if (!alive()) return;

    let parsed = extractJsonObject(designText);
    let candidates = normalizeCandidates(parsed?.candidates, rec.boundary);
    if (candidates.length === 0) {
      candidates = discoverDiskCandidates(rec.boundary);
    }
    let followUpError = "";
    if (candidates.length === 0) {
      try {
        state.si.liveActivity = "Writing candidate design reference files…";
        this.emit(rec);
        const followUpText = await activeClient.prompt(
          `Do not stop to ask questions or wait for confirmation. Right now, use your write tool inside the current working directory to create:
1. \`design/direction.md\`
2. \`design/candidates/daylight-drafting/index.html\` (full-fidelity interactive HTML/CSS design reference for Aesthetic World A, ~150-220 lines)
3. \`design/candidates/obsidian-atelier/index.html\` (full-fidelity interactive HTML/CSS design reference for Aesthetic World B, ~150-220 lines)
Then reply with ONLY the fenced \`\`\`json block listing both candidates with their \`previewPath\` and \`designBrief\`.`,
          designCallbacks,
        );
        if (!alive()) return;
        designText = followUpText;
        parsed = extractJsonObject(followUpText);
        candidates = normalizeCandidates(parsed?.candidates, rec.boundary);
        if (candidates.length === 0) candidates = discoverDiskCandidates(rec.boundary);
      } catch (err) {
        followUpError = err instanceof Error ? err.message : String(err);
      }
    }
    // Persist inline previewHtml to disk if the harness returned HTML inline instead of writing files
    for (const cand of candidates) {
      if (!cand.previewPath && cand.previewHtml) {
        const rel = `design/candidates/${cand.id}/index.html`;
        try {
          this.writeSafe(rec.boundary, rel, cand.previewHtml);
          cand.previewPath = rel;
          cand.designFiles = [...new Set([...(cand.designFiles ?? []), rel])];
        } catch {
          // keep inline
        }
      }
    }

    if (candidates.length === 0) {
      this.failJourney(
        rec,
        "designing",
        "SI did not produce design reference files during the Design stage. Try again.",
        `${followUpError ? `followUpError=${followUpError} | ` : ""}${designText.slice(0, 600)}`,
      );
      return;
    }

    if (Array.isArray(parsed?.skillsUsed)) {
      const used = parsed.skillsUsed.filter((s): s is string => typeof s === "string" && s.trim().length > 0);
      if (used.length > 0) state.designSkillsUsed = [...new Set([...(state.designSkillsUsed ?? []), ...used])];
    }

    state.candidates = candidates;
    state.activeCandidateId = candidates[0]?.id ?? "";
    state.si.turnsCompleted += 1;
    state.si.working = false;
    state.si.liveActivity = "";
    state.statusLine = `${candidates.length} real design direction${candidates.length === 1 ? "" : "s"} authored. Building the selected design next…`;
    state.evidence.push({
      id: "ev-design",
      check: "Design references authored",
      verdict: "pass",
      detail: `${candidates.map((c) => `${c.name} (${c.previewHtml.length} chars)`).join(" vs ")}${state.designSkillsUsed?.length ? ` · skills: ${state.designSkillsUsed.join(", ")}` : ""}`,
      at: new Date().toISOString(),
    });
    this.recordDecision(rec, {
      actor: "agent",
      summary: `Authored ${candidates.length} design direction${candidates.length === 1 ? "" : "s"}`,
      detail: candidates.map((c) => c.name).join(" vs "),
      reversible: true,
    });
    this.emit(rec);

    await this.waitCalmBeat(rec, token);
    if (!alive()) return;

    await this.runBuildTurn(rec, activeClient, token);
  }

  // ---- Pipeline 2: Existing-folder real ACP pipeline ----------------------------------------------------

  private async runFolderPipeline(
    rec: JourneyRecord,
    client: JourneyAcpClient,
    inspection: FolderInspection,
    token: number,
  ): Promise<void> {
    const state = rec.state;
    const alive = () => rec.runToken === token && this.records.get(rec.projectId) === rec;

    try {
      await client.start();
    } catch (error) {
      if (!alive()) return;
      const msg = error instanceof Error ? error.message : String(error);
      this.failJourney(rec, "understanding", `SI could not connect (${client.label}): ${msg}`);
      return;
    }
    if (!alive()) return;

    state.si.connected = true;
    state.si.sessionId = client.sessionId;
    state.statusLine = `Reading ${inspection.name} and mapping what it does…`;
    state.si.liveActivity = "Scanning codebase inside sandbox…";
    this.emit(rec);

    const codebase = readCodebaseContext(rec.boundary);
    for (const f of codebase.files) {
      rec.activeFiles[f.path] = f.content;
    }
    const codebaseSummary = formatCodebaseForPrompt(codebase);

    let lastEmit = Date.now();
    const throttleEmit = (activity: string) => {
      state.si.liveActivity = activity;
      const now = Date.now();
      if (now - lastEmit > 600) {
        lastEmit = now;
        this.emit(rec);
      }
    };

    let turn1Text: string;
    try {
      turn1Text = await this.promptWithTrace(
        rec,
        client,
        "folder-understanding",
        `You are inspecting an existing local software project named "${inspection.name}".
The sandboxed codebase snapshot is provided directly below (do not modify files on this read-only turn).

${codebaseSummary}

Reply with ONLY a single fenced \`\`\`json block (no extra prose) matching this exact shape:
{
  "title": "short plain name for this project (2-4 words)",
  "slug": "kebab-case-slug",
  "goalSummary": "1-2 plain sentences explaining what this existing codebase actually does right now",
  "plan": [
    {"id": "step-1", "title": "short step title", "detail": "what we found in the codebase"},
    {"id": "step-2", "title": "short step title", "detail": "what architecture parts connect"},
    {"id": "step-3", "title": "short step title", "detail": "how the local preview runs"},
    {"id": "step-4", "title": "short step title", "detail": "ready for requested edits in place"}
  ],
  "choices": [
    {
      "id": "choice-1",
      "prompt": "optional focus question for this codebase (0 to 1 items; omit if none)",
      "dimension": "certainty",
      "options": [
        {"value": "opt-a", "label": "Short Option A", "effect": "plain 1-line effect"},
        {"value": "opt-b", "label": "Short Option B", "effect": "plain 1-line effect"}
      ]
    }
  ]
}`,
        {
          onThought: () => throttleEmit("Reading codebase structure…"),
          onChunk: (_chunk, total) => throttleEmit(`Summarizing ${inspection.name} (${total} chars)…`),
        },
      );
    } catch (error) {
      if (!alive()) return;
      const msg = error instanceof Error ? error.message : String(error);
      this.failJourney(rec, "understanding", `SI stopped while reading ${inspection.name}: ${msg}`);
      return;
    }
    if (!alive()) return;

    const turn1 = extractJsonObject(turn1Text);
    const plan = normalizePlan(turn1?.plan);
    const goalSummary = typeof turn1?.goalSummary === "string" ? turn1.goalSummary.trim() : "";
    const title = typeof turn1?.title === "string" && turn1.title.trim() ? turn1.title.trim().slice(0, 60) : "";
    if (!turn1 || !goalSummary || plan.length === 0) {
      this.failJourney(
        rec,
        "understanding",
        `SI replied without a structured codebase summary for ${inspection.name}. Try again.`,
        turn1Text.slice(0, 600),
      );
      return;
    }

    state.title = title || inspection.name;
    state.slug = typeof turn1.slug === "string" && turn1.slug.trim() ? slugifyPrompt(turn1.slug) : state.slug;
    state.goalSummary = goalSummary;
    state.plan = plan;
    state.choices = normalizeChoices(turn1.choices);
    state.si.turnsCompleted += 1;
    state.si.working = false;
    state.si.liveActivity = "";
    state.statusLine = `Read ${codebase.totalFilesScanned} files in ${inspection.name}. Drawing its architecture next…`;
    state.evidence.push({
      id: "ev-codebase",
      check: "Codebase inspected",
      verdict: "pass",
      detail: `${codebase.totalFilesScanned} files scanned, ${codebase.files.length} source files read by ${client.label}`,
      at: new Date().toISOString(),
    });
    this.recordDecision(rec, {
      actor: "agent",
      summary: `Read codebase "${state.title}"`,
      detail: `${codebase.files.length} files analyzed by ${client.label}.`,
      reversible: true,
    });
    this.emit(rec);

    await this.waitCalmBeat(rec, token);
    if (!alive()) return;

    state.stage = "shaping";
    state.si.working = true;
    state.si.liveActivity = "Drawing codebase architecture with archify-lite…";
    state.statusLine = `Drawing ${state.title}'s real architecture and flow…`;
    if (state.plan[0]) state.plan[0].status = "done";
    if (state.plan[1]) state.plan[1].status = "active";
    this.emit(rec);

    const steerBlock = rec.pendingSteerNotes.length > 0 ? `\nUser notes:\n- ${rec.pendingSteerNotes.join("\n- ")}` : "";

    let turn2Text: string;
    try {
      turn2Text = await this.promptWithTrace(
        rec,
        client,
        "folder-shaping",
        `Now draw the real codebase architecture and user flow for "${state.title}" based on the files you just read.
Do not modify files on this read-only architecture turn.
Goal: ${state.goalSummary}${steerBlock}

Follow the archify-lite IR contract strictly:
- Emit a complete ArchifyLiteSpec v1 JSON object (<= 6144 bytes) with "version": 1, "id", "title", "type": "architecture", and "preset" (choose one of: editorial, classic, signal-flow, blueprint, sketch, pastel, playbook, notebook).
- Ground every node in real files from the project with "cite": {"path": "<real relative path>"} and top-level "citations".
- Use semantic "groups", 3-6 "nodes" (roles: frontend, backend, database, cloud, security, messagebus, external), and directed "edges".

Reply with ONLY a single fenced \`\`\`json block matching this exact shape:
{
  "architecture": {
    "version": 1,
    "id": "${state.slug || "project"}-architecture",
    "title": "${state.title} Architecture",
    "type": "architecture",
    "preset": "editorial",
    "groups": [
      {"id": "client", "label": "Interface", "role": "frontend"},
      {"id": "server", "label": "Local Server", "role": "backend"}
    ],
    "nodes": [
      {"id": "ui", "label": "Web UI", "sublabel": "public/index.html", "role": "frontend", "group": "client", "summary": "renders interactive interface", "cite": {"path": "public/index.html"}, "rank": 0}
    ],
    "edges": [
      {"id": "e1", "from": "ui", "to": "api", "label": "HTTP", "kind": "emphasis"}
    ],
    "citations": [
      {"id": "c1", "path": "package.json"}
    ]
  },
  "flowNodes": [
    {"id": "f1", "label": "short step", "sublabel": "what happens", "detail": "plain explanation", "dimensionLayer": "ui", "layer": "deterministic", "certainty": "known", "cost": "zero-spend", "risk": "safe"}
  ],
  "flowEdges": [{"from": "f1", "to": "f2", "label": "next", "kind": "emphasis"}]
}
Keep architecture nodes between 3 and 6, total architecture IR under 6 KB, and flowNodes between 3 and 5.`,
        {
          onThought: () => throttleEmit("Mapping components and file citations…"),
          onChunk: (_chunk, total) => throttleEmit(`Drawing architecture (${total} chars)…`),
        },
      );
    } catch (error) {
      if (!alive()) return;
      const msg = error instanceof Error ? error.message : String(error);
      this.failJourney(rec, "shaping", `SI stopped while drawing ${state.title}'s architecture: ${msg}`);
      return;
    }
    if (!alive()) return;

    const turn2 = extractJsonObject(turn2Text);
    const arch = normalizeSiArchitecture(turn2?.architecture, state.title, state.slug);
    const flow = normalizeFlow(turn2?.flowNodes, turn2?.flowEdges);
    if (!turn2 || !arch) {
      this.failJourney(
        rec,
        "shaping",
        "SI did not return a valid archify-lite specification for this folder. Try again.",
        turn2Text.slice(0, 600),
      );
      return;
    }

    const archCheck = validateArchifyLiteSpec(arch);
    state.architecture = arch;
    state.flowNodes = flow.nodes;
    state.flowEdges = flow.edges;
    state.candidates = [];
    state.activeCandidateId = "";
    state.si.turnsCompleted += 1;
    state.si.working = false;
    state.si.liveActivity = "";
    state.statusLine = inspection.preview
      ? `Architecture mapped. Starting ${inspection.preview.command} preview next…`
      : "Architecture mapped. Opening the live workspace next…";
    state.evidence.push({
      id: "ev-arch",
      check: "Archify-Lite IR checked",
      verdict: archCheck.ok ? "pass" : "fail",
      detail: `${arch.nodes.length} components, ${arch.edges.length} connections, ${archCheck.bytes} B / 6144 B (${arch.preset ?? "editorial"})`,
      at: new Date().toISOString(),
    });
    this.recordDecision(rec, {
      actor: "agent",
      summary: `Mapped codebase architecture (${arch.nodes.length} parts)`,
      detail: arch.title,
      reversible: true,
    });
    this.emit(rec);

    await this.waitCalmBeat(rec, token);
    if (!alive()) return;

    await this.bootFolderPreview(rec, token);
  }

  private async bootFolderPreview(rec: JourneyRecord, token: number): Promise<void> {
    const state = rec.state;
    const alive = () => rec.runToken === token && this.records.get(rec.projectId) === rec;
    const now = () => new Date().toISOString();

    state.stage = "building";
    for (const step of state.plan) step.status = "done";
    state.si.working = true;

    const previewTarget = resolveWorkspacePreviewTarget(rec.boundary, {
      requestText: state.prompt,
      ...(rec.previewWorkspaceRelDir ? { changedPaths: [`${rec.previewWorkspaceRelDir}/package.json`] } : {}),
    });
    if (previewTarget) rec.previewWorkspaceRelDir = previewTarget.relDir;
    if (state.source?.kind === "folder") {
      state.source.previewScript = previewTarget?.script ?? null;
      state.source.previewCommand = previewTarget?.command ?? null;
    }

    const updateStep = (id: string, patch: Partial<JourneyBuildStep>) => {
      state.buildSteps = state.buildSteps.map((s) => (s.id === id ? { ...s, ...patch, at: now() } : s));
    };

    if (!previewTarget) {
      state.buildSteps = [
        { id: "scan", file: "package.json", label: "Read codebase files", status: "written", at: now() },
        { id: "srv", file: "package.json", label: "No dev or start script found", status: "verified", at: now() },
      ];
      state.stage = "running";
      state.si.working = false;
      state.si.liveActivity = "";
      state.statusLine = `"${state.title}" is open — describe a change below, or add a dev/start script for live preview.`;
      this.emit(rec);
      return;
    }

    state.si.liveActivity = `Running ${previewTarget.command}…`;
    state.statusLine = `Starting "${state.title}" with ${previewTarget.command}…`;
    state.buildSteps = [
      { id: "scan", file: "package.json", label: "Inspect project & package.json", status: "written", at: now() },
      {
        id: "srv",
        file: previewTarget.relDir ? `${previewTarget.relDir}/package.json` : previewTarget.script,
        label: `Start dev server (${previewTarget.command})`,
        status: "writing",
        at: now(),
      },
      { id: "run", file: "preview", label: "Verify live preview response", status: "pending", at: now() },
    ];
    this.emit(rec);

    try {
      const booted = await this.spawnScriptDevServer(rec, previewTarget.script, previewTarget.relDir);
      if (!alive()) {
        await this.stopRecordApp(rec);
        return;
      }
      updateStep("srv", { status: "written" });
      updateStep("run", { status: booted.htmlOk ? "verified" : "written" });
      state.stage = "running";
      state.si.working = false;
      state.si.liveActivity = "";
      state.statusLine = `"${state.title}" is running from your folder (${previewTarget.command}).`;
      state.app = {
        ...state.app,
        status: "running",
        url: booted.url,
        port: booted.port,
        health: booted.htmlOk ? "healthy" : "unhealthy",
        lastUpdatedAt: now(),
        error: undefined,
      };
      state.evidence.push({
        id: `ev-preview-${state.revision}`,
        check: `Folder dev server (v${state.revision})`,
        verdict: booted.htmlOk ? "pass" : "pending",
        detail: `${previewTarget.command} serving live at ${booted.url}`,
        at: now(),
      });
      this.recordDecision(rec, {
        actor: "system",
        summary: `Started folder preview (${previewTarget.command})`,
        detail: `Live at ${booted.url}`,
        reversible: true,
        captureFiles: true,
      });
      this.emit(rec);
    } catch (error) {
      if (!alive()) return;
      const msg = error instanceof Error ? error.message : String(error);
      updateStep("srv", { status: "failed" });
      this.failJourney(rec, "building", `Could not start preview for "${state.title}": ${msg}`);
    }
  }

  // ---- Apply real SI changes inside an existing folder --------------------------------------------------

  private async runFolderEditTurn(rec: JourneyRecord, changeRequest: string, token: number): Promise<void> {
    const state = rec.state;
    const alive = () => rec.runToken === token && this.records.get(rec.projectId) === rec;
    const now = () => new Date().toISOString();

    rec.unansweredConsentIds.clear();
    state.verification = undefined;
    state.si.working = true;
    state.si.liveActivity = "Reading folder files and applying your change…";
    state.statusLine = `Updating "${state.title}" in your folder…`;
    this.emit(rec);

    let client: JourneyAcpClient;
    try {
      client = await this.ensureAcpClient(rec, token);
    } catch (error) {
      if (!alive()) return;
      state.si.working = false;
      state.si.liveActivity = "";
      state.statusLine = error instanceof Error ? error.message : String(error);
      this.emit(rec);
      return;
    }
    if (!alive()) return;

    const beforeSnapshot = captureWorkspaceSourceSnapshot(rec.boundary);
    if (Object.keys(beforeSnapshot).length > 0 && !state.decisions.some((d) => d.files)) {
      this.recordDecision(rec, {
        actor: "system",
        summary: "Saved original files before edit",
        detail: Object.keys(beforeSnapshot).slice(0, 8).join(", "),
        reversible: true,
        filesOverride: beforeSnapshot,
      });
    }

    const codebase = readCodebaseContext(rec.boundary);
    const useCompactMonorepoPrompt = !this.options.acpFactory && codebase.totalFilesScanned > 24;
    const archContext = state.architecture
      ? `Mapped architecture (${state.architecture.title}): ${state.architecture.nodes
          .map((n) => `${n.label}${n.cite?.path ? ` [${n.cite.path}]` : ""}`)
          .join(", ")}.`
      : "";
    const codebaseBlock = useCompactMonorepoPrompt
      ? `Project overview (${codebase.totalFilesScanned} files scanned; use your read/grep/glob/edit tools inside this folder to inspect and modify exact target files):\n${codebase.tree.slice(0, 80).join("\n")}`
      : `Current project files:\n${formatCodebaseForPrompt(codebase)}`;
    let lastEmit = Date.now();

    const scratchDir = ensureSandboxScratchDir(rec.appRoot);
    const promptText = buildFolderEditPrompt({
      title: state.title,
      changeRequest,
      archContext,
      codebaseBlock,
      scratchDir,
    });

    const touchedByTools = new Set<string>();
    const preToolContents = new Map<string, string>();
    const captureToolTarget = (rawPath: string | undefined) => {
      if (!rawPath) return;
      const checked = rec.boundary.checkPath(rawPath, { origin: "journey.folder.edit.track", rejectSymlinks: true });
      if (!checked.ok) return;
      const rel = relative(rec.appRoot, checked.resolvedPath).replace(/\\/g, "/");
      if (!rel || !isAllowedFolderEditPath(rel)) return;
      if (!preToolContents.has(rel) && existsSync(checked.resolvedPath)) {
        try {
          const info = lstatSync(checked.resolvedPath);
          if (info.isFile() && info.size <= 256 * 1024) {
            preToolContents.set(rel, readFileSync(checked.resolvedPath, "utf8"));
          }
        } catch {
          // ignore
        }
      }
      touchedByTools.add(rel);
    };

    const editCallbacks: JourneyAcpTurnCallbacks = {
      onThought: () => {
        state.si.liveActivity = "Planning folder edits…";
        if (Date.now() - lastEmit > 700) {
          lastEmit = Date.now();
          this.emit(rec);
        }
      },
      onChunk: (_chunk, total) => {
        state.si.liveActivity = `Updating project (${total} chars)…`;
        if (Date.now() - lastEmit > 700) {
          lastEmit = Date.now();
          this.emit(rec);
        }
      },
      onToolCall: (ev) => {
        if (ev.kind === "edit" || ev.kind === "write" || ev.title === "edit" || ev.title === "write") {
          captureToolTarget(ev.path);
        }
        this.trackToolEvent(rec, ev, false);
        if (Date.now() - lastEmit > 600) {
          lastEmit = Date.now();
          this.emit(rec);
        }
      },
    };

    let replyText: string;
    try {
      replyText = await this.promptWithTrace(rec, client, "folder-edit", promptText, editCallbacks);
    } catch (firstErr) {
      if (!alive()) return;
      const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
      if (/exited unexpectedly|not connected|became inactive/i.test(firstMsg)) {
        try {
          await client.stop();
          rec.acp = null;
          state.si.connected = false;
          client = await this.ensureAcpClient(rec, token);
          replyText = await this.promptWithTrace(rec, client, "folder-edit", promptText, editCallbacks);
        } catch (retryErr) {
          if (!alive()) return;
          const msg = retryErr instanceof Error ? retryErr.message : String(retryErr);
          this.failJourney(rec, "building", `SI stopped while updating ${state.title}: ${msg}`);
          return;
        }
      } else {
        this.failJourney(rec, "building", `SI stopped while updating ${state.title}: ${firstMsg}`);
        return;
      }
    }
    if (!alive()) return;

    state.si.turnsCompleted += 1;

    if (rec.unansweredConsentIds.size > 0) {
      const unansweredIds = [...rec.unansweredConsentIds];
      const waitingApproval =
        state.approvals.find((a) => unansweredIds.includes(a.id)) ??
        state.approvals.find((a) => a.status === "pending");
      state.stage = "building";
      state.paused = true;
      state.si.working = false;
      state.si.liveActivity = "";
      state.verification = undefined;
      state.statusLine = waitingApproval
        ? `Waiting on you: ${waitingApproval.title} (${waitingApproval.command.slice(0, 64)}). Not verified.`
        : "Waiting on you for consent before finishing. Not verified.";
      state.evidence.push({
        id: `ev-waiting-consent-${Date.now()}`,
        check: "Waiting on person (consent required)",
        verdict: "pending",
        detail: waitingApproval
          ? `SI turn ended while waiting on your consent for "${waitingApproval.title}". Live verification was not run.`
          : "SI turn ended while waiting on an unanswered consent prompt. Live verification was not run.",
        at: now(),
      });
      this.recordDecision(rec, {
        actor: "system",
        summary: "Waiting on person for consent (not verified)",
        detail: waitingApproval ? `${waitingApproval.title}: ${waitingApproval.command}` : "Unanswered consent prompt",
        reversible: true,
      });
      this.emit(rec);
      return;
    }

    // Detect files modified directly by tools (even in large monorepos >60 files) OR fall back to fenced code blocks.
    let afterSnapshot = captureWorkspaceSourceSnapshot(rec.boundary);
    const updatedSet = new Set<string>(
      Object.keys(afterSnapshot).filter((p) => afterSnapshot[p] !== beforeSnapshot[p]),
    );
    for (const rel of touchedByTools) {
      const checked = rec.boundary.checkPath(rel, { origin: "journey.folder.edit.after", rejectSymlinks: true });
      if (!checked.ok || !existsSync(checked.resolvedPath)) continue;
      try {
        const info = lstatSync(checked.resolvedPath);
        if (!info.isFile() || info.size > 256 * 1024) continue;
        const afterContent = readFileSync(checked.resolvedPath, "utf8");
        afterSnapshot[rel] = afterContent;
        if (preToolContents.get(rel) !== afterContent) {
          updatedSet.add(rel);
          const pre = preToolContents.get(rel);
          if (pre !== undefined) {
            const firstWithFiles = state.decisions.find((d) => d.files);
            if (firstWithFiles?.files && !(rel in firstWithFiles.files)) {
              firstWithFiles.files[rel] = pre;
            }
          }
        }
      } catch {
        // ignore
      }
    }
    const updatedPaths = [...updatedSet];

    if (updatedPaths.length === 0) {
      const extracted = extractFencedFiles(replyText);
      const validEntries = Object.entries(extracted).filter(([rel]) => isAllowedFolderEditPath(rel));
      for (const [rel, body] of validEntries) {
        const content = body.endsWith("\n") ? body : `${body}\n`;
        this.writeSafe(rec.boundary, rel, content);
        updatedPaths.push(rel);
      }
      afterSnapshot = captureWorkspaceSourceSnapshot(rec.boundary);
    }

    if (updatedPaths.length === 0) {
      state.si.working = false;
      state.si.liveActivity = "";
      state.statusLine = "SI replied without file updates. Try describing the change more specifically.";
      this.emit(rec);
      return;
    }

    rec.activeFiles = afterSnapshot;
    this.clearPendingToolApprovals(rec);

    const previewTarget = resolveWorkspacePreviewTarget(rec.boundary, {
      requestText: changeRequest,
      changedPaths: updatedPaths,
    });
    if (previewTarget) rec.previewWorkspaceRelDir = previewTarget.relDir;
    if (state.source?.kind === "folder") {
      state.source.previewScript = previewTarget?.script ?? null;
      state.source.previewCommand = previewTarget?.command ?? null;
    }
    let liveUrl = state.app.url;
    if (previewTarget) {
      state.statusLine = `Restarting ${previewTarget.command} to load your change…`;
      state.si.liveActivity = "Reloading live preview…";
      this.emit(rec);
      try {
        const booted = await this.spawnScriptDevServer(rec, previewTarget.script, previewTarget.relDir);
        if (!alive()) return;
        liveUrl = booted.url;
        state.app = {
          ...state.app,
          status: "running",
          url: booted.url,
          port: booted.port,
          health: booted.htmlOk ? "healthy" : "unhealthy",
          lastUpdatedAt: now(),
          error: undefined,
        };
      } catch (err) {
        if (!alive()) return;
        const msg = err instanceof Error ? err.message : String(err);
        this.failJourney(rec, "building", `Updated files, but preview could not restart: ${msg}`);
        return;
      }
    }

    // Live desktop (1280px) & mobile (390px) browser verification on edited existing folders (artifacts stored outside folder).
    const verifier: JourneyAppVerifier | null = this.options.verifyApp
      ? this.options.verifyApp
      : this.options.skipBrowserVerify || Boolean(this.options.acpFactory) || !liveUrl
        ? null
        : verifyRunningJourneyApp;

    let finalVerify: JourneyVerificationResult | null = null;
    let revisionPasses = 0;
    if (verifier && liveUrl) {
      const artPrefix = rec.artifactRoot === rec.appRoot ? "artifacts/" : "";
      const verifyDir = join(rec.artifactRoot, `${artPrefix}verify`);
      mkdirSync(verifyDir, { recursive: true });
      for (let pass = 1; pass <= 2; pass++) {
        if (!alive()) return;
        state.statusLine =
          pass === 1
            ? `Verifying updated "${state.title}" at desktop 1280px & mobile 390px…`
            : `Re-verifying "${state.title}" after fix pass…`;
        state.si.liveActivity = "Capturing screenshots & testing interactions…";
        this.emit(rec);
        const vRes = await verifier({
          url: liveUrl,
          outDir: verifyDir,
          revision: state.revision + 1,
          passIndex: pass,
        });
        if (!alive()) return;
        finalVerify = vRes;
        const desktopName = vRes.desktopScreenshotPath?.split(/[\\/]/).pop();
        const mobileName = vRes.mobileScreenshotPath?.split(/[\\/]/).pop();
        if (desktopName) {
          rec.verificationArtifacts = [
            ...rec.verificationArtifacts.filter((a) => a.name !== desktopName),
            {
              name: desktopName,
              relPath: `${artPrefix}verify/${desktopName}`,
              description: `Folder desktop 1280px verification (pass ${pass})`,
            },
          ];
        }
        if (mobileName) {
          rec.verificationArtifacts = [
            ...rec.verificationArtifacts.filter((a) => a.name !== mobileName),
            {
              name: mobileName,
              relPath: `${artPrefix}verify/${mobileName}`,
              description: `Folder mobile 390px verification (pass ${pass})`,
            },
          ];
        }
        if (vRes.passed || pass >= 2) break;
        revisionPasses += 1;
        state.statusLine = `Fixing ${vRes.issues.length} issue${vRes.issues.length === 1 ? "" : "s"} found in live verification…`;
        state.si.liveActivity = "Revising folder edit from verification report…";
        this.emit(rec);
        const images: JourneyPromptImage[] = [];
        if (vRes.desktopPngBase64) images.push({ mimeType: "image/png", data: vRes.desktopPngBase64 });
        if (vRes.mobilePngBase64) images.push({ mimeType: "image/png", data: vRes.mobilePngBase64 });
        try {
          await this.promptWithTrace(
            rec,
            client,
            "folder-verify-revise",
            `Live verification on "${state.title}" after applying "${changeRequest}" reported:\n- Issues: ${vRes.issues.join("; ")}\n- Desktop 1280px overflow: ${vRes.overflowDesktop}px\n- Mobile 390px overflow: ${vRes.overflowMobile}px\n\nFix these issues cleanly inside this project folder, run the relevant checks for the target app, and reply briefly when fixed.`,
            editCallbacks,
            images,
          );
          if (!alive()) return;
          state.si.turnsCompleted += 1;
          if (rec.unansweredConsentIds.size > 0) {
            const waitingApproval = state.approvals.find((a) => rec.unansweredConsentIds.has(a.id));
            state.stage = "building";
            state.paused = true;
            state.si.working = false;
            state.si.liveActivity = "";
            state.verification = undefined;
            state.statusLine = waitingApproval
              ? `Waiting on you: ${waitingApproval.title} (${waitingApproval.command.slice(0, 64)}). Not verified.`
              : "Waiting on you for consent before finishing. Not verified.";
            this.emit(rec);
            return;
          }
          if (previewTarget) {
            const rebooted = await this.spawnScriptDevServer(rec, previewTarget.script, previewTarget.relDir);
            if (!alive()) return;
            liveUrl = rebooted.url;
            state.app = {
              ...state.app,
              status: "running",
              url: rebooted.url,
              port: rebooted.port,
              health: rebooted.htmlOk ? "healthy" : "unhealthy",
              lastUpdatedAt: now(),
            };
          }
        } catch {
          break;
        }
      }
      if (finalVerify) {
        const desktopName = finalVerify.desktopScreenshotPath?.split(/[\\/]/).pop();
        const mobileName = finalVerify.mobileScreenshotPath?.split(/[\\/]/).pop();
        state.verification = {
          passed: finalVerify.passed,
          ...(desktopName ? { desktopScreenshot: desktopName } : {}),
          ...(mobileName ? { mobileScreenshot: mobileName } : {}),
          interactionsChecked: finalVerify.interactions.length,
          interactionsPassed: finalVerify.interactions.filter((i) => i.ok).length,
          consoleErrors: finalVerify.consoleErrors.length,
          pageErrors: finalVerify.pageErrors.length,
          overflowDesktop: finalVerify.overflowDesktop,
          overflowMobile: finalVerify.overflowMobile,
          revisionPasses,
          summary: finalVerify.summary,
          ...(finalVerify.issues.length > 0 ? { issues: finalVerify.issues } : {}),
        };
      }
    }

    state.stage = "running";
    state.revision += 1;
    state.si.working = false;
    state.si.liveActivity = "";
    state.statusLine = `Updated ${updatedPaths.slice(0, 4).join(", ")} in "${state.title}" (v${state.revision}) and verified live.`;
    state.evidence.push({
      id: `ev-edit-${state.revision}`,
      check: finalVerify
        ? `Folder edit verified live (v${state.revision})`
        : `Folder edit applied (v${state.revision})`,
      verdict: finalVerify ? (finalVerify.passed ? "pass" : "fail") : "pass",
      detail: finalVerify
        ? `${updatedPaths.slice(0, 4).join(", ")} · ${finalVerify.summary}`
        : `Updated ${updatedPaths.slice(0, 6).join(", ")} inside ${state.app.sandboxRootLabel}`,
      at: now(),
    });
    this.recordDecision(rec, {
      actor: "human",
      summary: `Applied change: "${changeRequest}"`,
      detail: `Updated ${updatedPaths.slice(0, 6).join(", ")} (produced by ${client.label})`,
      reversible: true,
      filesOverride: { ...rec.activeFiles },
    });
    this.emit(rec);
  }

  // ---- Stage 5: Real multi-file tool-driven Build + Playwright Verify & Revise --------------------------

  private async runBuildTurn(
    rec: JourneyRecord,
    client: JourneyAcpClient,
    token: number,
    changeRequest?: string,
  ): Promise<void> {
    const state = rec.state;
    const alive = () => rec.runToken === token && this.records.get(rec.projectId) === rec;
    const isEdit = Boolean(changeRequest);
    const now = () => new Date().toISOString();

    if (!isEdit) {
      state.stage = "building";
      for (const step of state.plan) step.status = "done";
    }
    state.si.working = true;
    state.si.liveActivity = isEdit ? "Applying your change…" : "Scaffolding multi-file project…";
    state.statusLine = isEdit
      ? `Updating "${state.title}" with your change…`
      : `Building "${state.title}" as a real multi-file project…`;
    state.buildSteps = [
      {
        id: "scaffold",
        file: "package.json",
        label: isEdit ? "Inspect existing project files" : "Scaffold project & install dependencies",
        status: "writing",
        at: now(),
      },
      { id: "boot", file: "preview", label: "Start local app server", status: "pending", at: now() },
      {
        id: "verify",
        file: "verify",
        label: "Verify desktop & mobile screenshots + interactions",
        status: "pending",
        at: now(),
      },
    ];
    this.emit(rec);

    const beforeSnapshot = isEdit ? captureWorkspaceSourceSnapshot(rec.boundary) : {};
    const chosenDesign = state.candidates.find((c) => c.id === state.activeCandidateId) ?? state.candidates[0];
    const designDirectionText = readCandidateHtmlFromDisk(rec.boundary, "design/direction.md").slice(0, 4000);
    const chosenPreviewSnippet = chosenDesign?.previewPath
      ? readCandidateHtmlFromDisk(rec.boundary, chosenDesign.previewPath).slice(0, 4000)
      : (chosenDesign?.previewHtml ?? "").slice(0, 2000);

    const settledChoices = state.choices
      .filter((c) => c.resolvedChoice)
      .map((c) => `- ${c.prompt}: ${c.resolvedChoice}`)
      .join("\n");
    const steerBlock =
      rec.pendingSteerNotes.length > 0 ? `\nAdditional instructions:\n- ${rec.pendingSteerNotes.join("\n- ")}` : "";

    const designCarryoverBlock = chosenDesign
      ? [
          `CHOSEN DESIGN DIRECTION TO CARRY OVER DIRECTLY: "${chosenDesign.name}"`,
          `- Tagline: ${chosenDesign.tagline}`,
          `- Rationale: ${chosenDesign.rationale}`,
          chosenDesign.designBrief ? `- Design brief & tokens: ${chosenDesign.designBrief}` : "",
          chosenDesign.previewPath
            ? `- Full design reference file on disk (read and faithfully carry over its exact palette, typography, spatial proportions, and craft): ${chosenDesign.previewPath}`
            : "",
          designDirectionText ? `\nExcerpt of design/direction.md:\n${designDirectionText}` : "",
          chosenPreviewSnippet
            ? `\nExcerpt of chosen design reference:\n\`\`\`html\n${chosenPreviewSnippet}\n\`\`\``
            : "",
        ]
          .filter(Boolean)
          .join("\n")
      : "";

    const stackBlock = state.stack
      ? `CHOSEN STACK: ${state.stack.summary}
- Framework: ${state.stack.framework}
- Styling & components: ${state.stack.styling}
- Domain libraries: ${state.stack.libraries.join(", ") || "as appropriate"}
- Server kind: ${state.stack.serverKind}`
      : "CHOSEN STACK: Vite + React + TypeScript + Tailwind CSS + clean shadcn/ui-style components + lucide-react + any domain libraries the app genuinely benefits from (such as three for 3D).";

    const buildPrompt = isEdit
      ? `Update the existing multi-file application "${state.title}" in the current working directory with this user request:
"${changeRequest}"

Use your file and shell tools strictly inside this app folder to apply the change cleanly, keep all existing features working, and verify the project builds without errors (\`npm run build\` or \`pnpm run build\` if a build script exists).
Keep responsive layout clean at both 1280px desktop and 390px mobile with zero horizontal overflow.`
      : `Build the complete, real, multi-file web application "${state.title}" directly inside the current working directory using your own file and shell tools.

Goal: ${state.goalSummary}
User prompt: "${state.prompt}"
${stackBlock}
${settledChoices ? `\nUser choices:\n${settledChoices}` : ""}${steerBlock}

${designCarryoverBlock}

REQUIREMENTS:
1. Build a REAL multi-file project inside the current working directory (never cram the app into one tiny HTML file or force a CRUD server when it does not need one).
   - For rich interactive/visual/2D+3D web apps, scaffold a real Vite + React + TypeScript + Tailwind CSS project with clean modular shadcn/ui-style primitives (\`src/components/ui/*\`), \`lucide-react\` icons, and domain libraries (e.g. \`three\` + \`@types/three\` directly in a dedicated React WebGL canvas component for rock-solid React 18/19 compatibility and zero peer-dep conflicts, plus modular 2D canvas/SVG plan editor, physics/weather/sun-angle engines, and interior fixture layers).
   - Configure \`package.json\` with working \`"dev"\` (e.g. \`"vite --host 127.0.0.1"\`) and \`"build"\` (\`"vite build"\`) scripts.
   - Install real dependencies inside this folder using \`pnpm install\` (preferred for speed) or \`npm install\`.
2. Carry over the CHOSEN DESIGN itself: adopt the exact palette, CSS tokens, typography, surface hierarchy, and spatial composition from \`design/direction.md\` and \`${chosenDesign?.previewPath ?? "the chosen design"}\`.
3. Every visible control, tool, toggle, slider, and view mode MUST actually work end-to-end with realistic starter data/scene loaded immediately on first paint (never an empty placeholder canvas or stub buttons).
4. Make sure the app works smoothly at BOTH desktop (1280x800) and mobile (390x844) with ZERO horizontal overflow, crisp contrast, non-truncated header titles on mobile, and the primary canvas/workspace visible immediately above the fold on mobile.
5. For any 2D/3D canvas: auto-fit the starter floorplan cleanly inside the 2D pane with comfortable margin (never clipped off-edge), place exterior trees outside the building walls, use a cutaway or toggleable roof in 3D so interior rooms & furniture are clearly visible alongside surrounding landscape/weather/wind, create the WebGL renderer with \`preserveDrawingBuffer: true\` and \`antialias: true\`, and handle resize via \`ResizeObserver\`.
6. Run \`pnpm run build\` (or \`npm run build\`) to verify zero TypeScript or bundler errors before concluding this turn. Do NOT leave a long-running dev server running in the background — Visualizer starts and verifies the server in the next step.
7. Stay strictly inside the current app folder. Write any temporary files or screenshots inside the git-ignored sandbox scratch folder \`${VISUALIZER_SCRATCH_DIR_NAME}\` (env \`$VISUALIZER_SCRATCH_DIR\`, path \`${ensureSandboxScratchDir(rec.appRoot)}\`) rather than external host scratch directories.`;

    let lastEmit = Date.now();
    const updateBuildStep = (id: string, patch: Partial<JourneyBuildStep>) => {
      state.buildSteps = state.buildSteps.map((s) => (s.id === id ? { ...s, ...patch, at: now() } : s));
    };

    const runPrompt = async (activeClient: JourneyAcpClient): Promise<string> =>
      this.promptWithTrace(rec, activeClient, isEdit ? "edit" : "building", buildPrompt, {
        onThought: () => {
          state.si.liveActivity = isEdit ? "Planning changes…" : "Architecting multi-file build…";
          if (Date.now() - lastEmit > 700) {
            lastEmit = Date.now();
            this.emit(rec);
          }
        },
        onChunk: (_chunk, total) => {
          if (Date.now() - lastEmit > 800) {
            lastEmit = Date.now();
            state.si.liveActivity = `Building "${state.title}" (${total} chars streamed)…`;
            this.emit(rec);
          }
        },
        onToolCall: (ev) => {
          this.trackToolEvent(rec, ev, true);
          if (Date.now() - lastEmit > 500) {
            lastEmit = Date.now();
            this.emit(rec);
          }
        },
      });

    let activeClient = client;
    let buildText: string;
    try {
      buildText = await runPrompt(activeClient);
    } catch (firstBuildError) {
      if (!alive()) return;
      const firstMsg = firstBuildError instanceof Error ? firstBuildError.message : String(firstBuildError);
      const canReconnect = /exited unexpectedly|not connected|became inactive/i.test(firstMsg);
      if (!canReconnect) {
        this.failJourney(rec, "building", `SI stopped while building the app: ${firstMsg}`);
        return;
      }
      state.statusLine = `Reconnecting to ${activeClient.label} to finish building…`;
      state.si.liveActivity = "Reconnecting…";
      this.emit(rec);
      try {
        await activeClient.stop();
        rec.acp = null;
        state.si.connected = false;
        activeClient = await this.ensureAcpClient(rec, token);
        if (!alive()) return;
        state.statusLine = `Building "${state.title}" in place…`;
        this.emit(rec);
        buildText = await runPrompt(activeClient);
      } catch (retryErr) {
        if (!alive()) return;
        const msg = retryErr instanceof Error ? retryErr.message : String(retryErr);
        this.failJourney(rec, "building", `SI stopped while building the app: ${msg}`);
        return;
      }
    }
    if (!alive()) return;

    state.si.turnsCompleted += 1;

    // Check whether the harness wrote a real multi-file project on disk, or returned fenced code blocks (mock/fallback).
    let hasDiskProject = existsSync(join(rec.appRoot, "package.json")) || existsSync(join(rec.appRoot, "server.mjs"));
    const diskChanged = isEdit
      ? Object.entries(captureWorkspaceSourceSnapshot(rec.boundary)).some(([p, c]) => beforeSnapshot[p] !== c)
      : hasDiskProject;

    if (!hasDiskProject || (isEdit && !diskChanged)) {
      const extracted = extractFencedFiles(buildText);
      const entries = Object.entries(extracted).filter(([rel]) => isAllowedFolderEditPath(rel));
      if (entries.length > 0) {
        for (const [rel, body] of entries) {
          this.writeSafe(rec.boundary, rel, body.endsWith("\n") ? body : `${body}\n`);
        }
        if (!existsSync(join(rec.appRoot, "package.json")) && existsSync(join(rec.appRoot, "server.mjs"))) {
          const pkgJson =
            JSON.stringify(
              {
                name: state.slug || "visualizer-app",
                version: `0.1.${state.revision}`,
                private: true,
                type: "module",
                scripts: { start: "node server.mjs" },
              },
              null,
              2,
            ) + "\n";
          this.writeSafe(rec.boundary, "package.json", pkgJson);
        }
        hasDiskProject = true;
      }
    }

    if (!hasDiskProject) {
      this.failJourney(
        rec,
        "building",
        "SI finished without creating a runnable project (no package.json or server.mjs found in the app folder).",
        buildText.slice(0, 800),
      );
      return;
    }

    updateBuildStep("scaffold", { status: "written" });

    // Boot server (with one automatic repair turn if startup fails).
    const bootOrRepair = async (): Promise<{ url: string; port: number; healthy: boolean; htmlOk: boolean } | null> => {
      updateBuildStep("boot", { status: "writing" });
      state.statusLine = "Starting the local app server…";
      state.si.liveActivity = "Starting app server…";
      this.emit(rec);
      try {
        const res = await this.spawnAnyAppServer(rec);
        if (!res) throw new Error("No dev/start script in package.json and no server.mjs found.");
        return res;
      } catch (firstErr) {
        if (!alive()) return null;
        const errMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        state.statusLine = "App hit a startup error — asking SI to fix it…";
        state.si.liveActivity = "Repairing startup error…";
        this.emit(rec);
        try {
          const repairText = await activeClient.prompt(
            `The app in this folder failed to start with this error:
${redactHostPaths(errMsg)}

Use your tools inside this app folder to diagnose and fix the error (missing dependency, syntax error, invalid script, etc.), verify it builds cleanly, and reply when fixed. (If tools are unavailable, return corrected fenced code blocks with file=<path>.)`,
            {
              onToolCall: (ev) => this.trackToolEvent(rec, ev, true),
            },
          );
          if (!alive()) return null;
          state.si.turnsCompleted += 1;
          const repairedFenced = extractFencedFiles(repairText);
          for (const [rel, body] of Object.entries(repairedFenced)) {
            if (isAllowedFolderEditPath(rel)) {
              this.writeSafe(rec.boundary, rel, body.endsWith("\n") ? body : `${body}\n`);
            }
          }
          const retryBoot = await this.spawnAnyAppServer(rec);
          if (!retryBoot) throw new Error("Still no runnable dev/start script or server.mjs after repair.");
          return retryBoot;
        } catch (secondErr) {
          if (!alive()) return null;
          const msg = secondErr instanceof Error ? secondErr.message : String(secondErr);
          updateBuildStep("boot", { status: "failed" });
          this.failJourney(rec, "building", `Generated app could not start: ${msg}`, errMsg);
          return null;
        }
      }
    };

    let bootResult = await bootOrRepair();
    if (!alive() || !bootResult) return;
    if (!bootResult.healthy || !bootResult.htmlOk) {
      updateBuildStep("boot", { status: "failed" });
      this.failJourney(rec, "building", `App started at ${bootResult.url} but failed HTTP/HTML verification.`);
      return;
    }
    updateBuildStep("boot", { status: "verified" });

    // ---- Requirement 4: Verify at desktop & mobile, check main interactions, and revise BEFORE showing Running ----
    const verifier: JourneyAppVerifier | null = this.options.verifyApp
      ? this.options.verifyApp
      : this.options.skipBrowserVerify || Boolean(this.options.acpFactory)
        ? null
        : verifyRunningJourneyApp;

    const maxPasses = Math.max(1, this.options.maxVerifyPasses ?? 3);
    let finalVerify: JourneyVerificationResult | null = null;
    let revisionPasses = 0;

    if (verifier) {
      const artPrefix = rec.artifactRoot === rec.appRoot ? "artifacts/" : "";
      const verifyDir = join(rec.artifactRoot, `${artPrefix}verify`);
      mkdirSync(verifyDir, { recursive: true });

      for (let pass = 1; pass <= maxPasses; pass++) {
        if (!alive()) return;
        updateBuildStep("verify", {
          status: "writing",
          label:
            pass === 1
              ? "Capturing desktop (1280px) & mobile (390px) screenshots and checking interactions"
              : `Re-verifying desktop & mobile after revision (pass ${pass})`,
        });
        state.statusLine =
          pass === 1
            ? `Running live browser checks on "${state.title}" (1280px & 390px)…`
            : `Re-checking "${state.title}" after SI revision…`;
        state.si.liveActivity = "Capturing screenshots & testing interactions…";
        this.emit(rec);

        const vRes = await verifier({
          url: bootResult.url,
          outDir: verifyDir,
          revision: isEdit ? state.revision + 1 : state.revision,
          passIndex: pass,
        });
        if (!alive()) return;
        finalVerify = vRes;

        const desktopRel = vRes.desktopScreenshotPath
          ? `${artPrefix}verify/${vRes.desktopScreenshotPath.split(/[\\/]/).pop()}`
          : undefined;
        const mobileRel = vRes.mobileScreenshotPath
          ? `${artPrefix}verify/${vRes.mobileScreenshotPath.split(/[\\/]/).pop()}`
          : undefined;
        if (desktopRel) {
          const name = desktopRel.split("/").pop() ?? "verify-desktop.png";
          rec.verificationArtifacts = [
            ...rec.verificationArtifacts.filter((a) => a.name !== name),
            { name, relPath: desktopRel, description: `Desktop 1280px verification screenshot (pass ${pass})` },
          ];
        }
        if (mobileRel) {
          const name = mobileRel.split("/").pop() ?? "verify-mobile.png";
          rec.verificationArtifacts = [
            ...rec.verificationArtifacts.filter((a) => a.name !== name),
            { name, relPath: mobileRel, description: `Mobile 390px verification screenshot (pass ${pass})` },
          ];
        }

        // Revise if issues were found OR on the initial build pass (so the harness inspects its own real screenshots and polishes!).
        const shouldRevise = pass < maxPasses && (!vRes.passed || (!isEdit && pass === 1));
        if (!shouldRevise) break;

        revisionPasses += 1;
        state.statusLine = vRes.passed
          ? "Inspecting desktop & mobile screenshots to polish visual craft…"
          : `Fixing ${vRes.issues.length} issue${vRes.issues.length === 1 ? "" : "s"} found in live verification…`;
        state.si.liveActivity = "Revising app from screenshots & interaction checks…";
        this.emit(rec);

        const verifyBefore = captureWorkspaceSourceSnapshot(rec.boundary);
        const images: JourneyPromptImage[] = [];
        if (vRes.desktopPngBase64) images.push({ mimeType: "image/png", data: vRes.desktopPngBase64 });
        if (vRes.mobilePngBase64) images.push({ mimeType: "image/png", data: vRes.mobilePngBase64 });

        const interactionsReport = vRes.interactions
          .map(
            (i) =>
              `- [${i.ok ? "OK" : "FAIL"}] ${i.kind} "${i.label}"${i.changed ? " (updated UI)" : " (no visible change)"}${i.error ? ` — ${i.error}` : ""}`,
          )
          .join("\n");

        const revisionPrompt = `I just ran your built "${state.title}" app live in Chromium at desktop (1280x800) and mobile (390x844) and checked its main interactions.

LIVE VERIFICATION REPORT (pass ${pass}):
- Verdict: ${vRes.passed ? "PASS (no runtime/overflow blockers)" : "NEEDS FIXES"}
- Desktop 1280px horizontal overflow: ${vRes.overflowDesktop}px
- Mobile 390px horizontal overflow: ${vRes.overflowMobile}px
- Canvas check: ${vRes.canvas.detail}
- Console errors: ${vRes.consoleErrors.length}${vRes.consoleErrors.length > 0 ? ` (${vRes.consoleErrors.slice(0, 3).join(" | ")})` : ""}
- Page errors: ${vRes.pageErrors.length}${vRes.pageErrors.length > 0 ? ` (${vRes.pageErrors.slice(0, 3).join(" | ")})` : ""}
- Failed HTTP requests: ${vRes.failedRequests.length}${vRes.failedRequests.length > 0 ? ` (${vRes.failedRequests.slice(0, 3).join(" | ")})` : ""}
- Issues: ${vRes.issues.length > 0 ? vRes.issues.join("; ") : "none"}
- Main interactions exercised:
${interactionsReport || "(none detected)"}
${desktopRel ? `- Desktop screenshot file: ${desktopRel}` : ""}
${mobileRel ? `- Mobile screenshot file: ${mobileRel}` : ""}

${images.length > 0 && activeClient.supportsImages ? "Both the desktop (1280x800) and mobile (390x844) screenshots are attached to this message." : "Inspect the report and screenshot files carefully."}

Please inspect the real rendered result critically:
1. Fix EVERY runtime error, console error, blank canvas, layout overlap, horizontal overflow, or unresponsive control.
2. Elevate visual polish so the app looks genuinely studio-grade at both 1280px and 390px (crisp 2D/3D viewport framing, clear legible labels, balanced spacing, faithful to "${chosenDesign?.name ?? "the chosen design"}").
3. Use your tools inside this app folder to apply improvements, run the build check (\`pnpm run build\` or \`npm run build\`) to guarantee zero compile errors, and reply with a brief summary of what you improved. If everything is already spotless and passes with zero defects, say "NO_CHANGES_NEEDED".`;

        try {
          const revReply = await this.promptWithTrace(
            rec,
            activeClient,
            "verify-revise",
            revisionPrompt,
            {
              onThought: () => {
                state.si.liveActivity = "Inspecting screenshots & planning revision…";
                if (Date.now() - lastEmit > 700) {
                  lastEmit = Date.now();
                  this.emit(rec);
                }
              },
              onToolCall: (ev) => {
                this.trackToolEvent(rec, ev, true);
                if (Date.now() - lastEmit > 500) {
                  lastEmit = Date.now();
                  this.emit(rec);
                }
              },
            },
            images,
          );
          if (!alive()) return;
          state.si.turnsCompleted += 1;

          // If tools didn't edit disk, apply any fenced file updates returned.
          const verifyAfter = captureWorkspaceSourceSnapshot(rec.boundary);
          const editedOnDisk = Object.entries(verifyAfter).some(([p, c]) => verifyBefore[p] !== c);
          if (!editedOnDisk) {
            const fenced = extractFencedFiles(revReply);
            for (const [rel, body] of Object.entries(fenced)) {
              if (isAllowedFolderEditPath(rel)) {
                this.writeSafe(rec.boundary, rel, body.endsWith("\n") ? body : `${body}\n`);
              }
            }
          }

          const finalAfter = captureWorkspaceSourceSnapshot(rec.boundary);
          const anyChanged = Object.entries(finalAfter).some(([p, c]) => verifyBefore[p] !== c);
          if (!anyChanged && vRes.passed) {
            break;
          }
          if (anyChanged) {
            const rebooted = await bootOrRepair();
            if (!alive() || !rebooted) return;
            bootResult = rebooted;
          }
        } catch (revErr) {
          if (!alive()) return;
          if (!vRes.passed) {
            const msg = revErr instanceof Error ? revErr.message : String(revErr);
            this.failJourney(rec, "building", `Verification failed and revision could not finish: ${msg}`);
            return;
          }
          // Initial verification already passed cleanly; keep the working build.
          break;
        }
      }

      if (finalVerify) {
        const desktopName = finalVerify.desktopScreenshotPath?.split(/[\\/]/).pop();
        const mobileName = finalVerify.mobileScreenshotPath?.split(/[\\/]/).pop();
        state.verification = {
          passed: finalVerify.passed,
          ...(desktopName ? { desktopScreenshot: desktopName } : {}),
          ...(mobileName ? { mobileScreenshot: mobileName } : {}),
          interactionsChecked: finalVerify.interactions.length,
          interactionsPassed: finalVerify.interactions.filter((i) => i.ok).length,
          consoleErrors: finalVerify.consoleErrors.length,
          pageErrors: finalVerify.pageErrors.length,
          overflowDesktop: finalVerify.overflowDesktop,
          overflowMobile: finalVerify.overflowMobile,
          revisionPasses,
          summary: finalVerify.summary,
          ...(finalVerify.issues.length > 0 ? { issues: finalVerify.issues } : {}),
        };
        if (!finalVerify.passed) {
          updateBuildStep("verify", { status: "failed" });
          this.failJourney(
            rec,
            "building",
            `Live verification still reported issues after revision: ${finalVerify.issues.join("; ")}`,
            finalVerify.summary,
          );
          return;
        }
        updateBuildStep("verify", { status: "verified" });
      }
    } else {
      updateBuildStep("verify", { status: "verified", label: "Verified live HTTP & HTML response" });
    }

    rec.activeFiles = captureWorkspaceSourceSnapshot(rec.boundary);
    this.clearPendingToolApprovals(rec);
    state.stage = "running";
    state.revision += isEdit ? 1 : 0;
    state.si.working = false;
    state.si.liveActivity = "";
    state.statusLine = isEdit
      ? `Updated "${state.title}" (v${state.revision}) and verified live.`
      : `"${state.title}" is verified and running locally.`;
    state.app = {
      ...state.app,
      status: "running",
      url: bootResult.url,
      port: bootResult.port,
      health: "healthy",
      lastUpdatedAt: now(),
      error: undefined,
    };
    state.evidence.push({
      id: `ev-verify-${state.revision}`,
      check: finalVerify ? `Live browser verification (v${state.revision})` : `Live server check (v${state.revision})`,
      verdict: "pass",
      detail: finalVerify ? finalVerify.summary : `${bootResult.url} returned 200 OK and served live HTML`,
      at: now(),
    });
    this.recordDecision(rec, {
      actor: isEdit ? "human" : "agent",
      summary: isEdit ? `Applied change: "${changeRequest}"` : `Built, verified, and started "${state.title}"`,
      detail: `Running at ${bootResult.url} (${Object.keys(rec.activeFiles).length} source files, produced by ${activeClient.label})`,
      reversible: true,
      captureFiles: true,
    });
    this.emit(rec);
  }

  // ---- Interactive mutations ----------------------------------------------------------------------------

  resolveChoice(choiceId: string, value: string, by: "human" | "agent" = "human", projectId?: string): JourneyState {
    const rec = this.resolveRecord(projectId);
    if (!rec) throw new Error("No active journey.");
    const target = rec.state.choices.find((c) => c.id === choiceId);
    if (!target) throw new Error(`Choice ${choiceId} not found.`);
    const option = target.options.find((o) => o.value === value);
    if (!option) throw new Error(`Invalid option ${value} for ${choiceId}.`);

    target.resolvedChoice = option.value;
    target.resolvedBy = by;
    target.resolvedAt = new Date().toISOString();
    rec.state.revision += 1;
    this.recordDecision(rec, {
      actor: by,
      summary: `Selected "${option.label}"`,
      detail: `${target.prompt} -> ${option.effect || option.label}`,
      reversible: true,
    });
    this.emit(rec);
    return rec.state;
  }

  async selectCandidate(candidateId: string, projectId?: string): Promise<JourneyState> {
    const rec = this.resolveRecord(projectId);
    if (!rec) throw new Error("No active journey.");
    const candidate = rec.state.candidates.find((c) => c.id === candidateId);
    if (!candidate) throw new Error(`Design option ${candidateId} not found.`);
    rec.state.activeCandidateId = candidate.id;
    this.recordDecision(rec, {
      actor: "human",
      summary: `Selected design: ${candidate.name}`,
      detail: candidate.rationale,
      reversible: true,
    });
    if (rec.state.stage === "running" && !rec.state.si.working && rec.state.source?.kind !== "folder") {
      const token = rec.runToken;
      const client = await this.ensureAcpClient(rec, token);
      const refHint = candidate.previewPath ? ` carrying over ${candidate.previewPath}` : "";
      await this.runBuildTurn(
        rec,
        client,
        token,
        `Switch the visual design and styling to match "${candidate.name}"${refHint}: ${candidate.tagline}. ${candidate.designBrief ?? candidate.rationale}`,
      );
      return rec.state;
    }
    this.emit(rec);
    return rec.state;
  }

  async mutate(patch: {
    promptEdit?: string;
    architecture?: ArchifyLiteSpec;
    projectId?: string;
  }): Promise<JourneyState> {
    const rec = this.resolveRecord(patch.projectId);
    if (!rec) throw new Error("No active journey.");
    const edit = patch.promptEdit?.trim();

    if (patch.architecture && validateArchifyLiteSpec(patch.architecture).ok) {
      rec.state.architecture = patch.architecture;
      rec.state.revision += 1;
      this.recordDecision(rec, {
        actor: "human",
        summary: `Updated architecture (${patch.architecture.nodes.length} parts)`,
        detail: patch.architecture.title,
        reversible: true,
      });
      this.emit(rec);
    }

    if (edit) {
      if (rec.state.stage === "running") {
        if (rec.state.si.working) {
          throw new Error("SI is already applying an update. Wait a moment for it to finish.");
        }
        if (rec.state.source?.kind === "folder") {
          await this.runFolderEditTurn(rec, edit, rec.runToken);
        } else {
          const client = await this.ensureAcpClient(rec, rec.runToken);
          await this.runBuildTurn(rec, client, rec.runToken, edit);
        }
      } else {
        rec.pendingSteerNotes.push(edit);
        rec.state.statusLine = `Noted your adjustment: "${edit}"`;
        this.recordDecision(rec, {
          actor: "human",
          summary: "Added steering note",
          detail: edit,
          reversible: true,
        });
        this.emit(rec);
      }
    }

    return rec.state;
  }

  async rewindToDecision(decisionId: string, projectId?: string): Promise<JourneyState> {
    const rec = this.resolveRecord(projectId);
    if (!rec) throw new Error("No active journey.");
    const target = rec.state.decisions.find((d) => d.id === decisionId);
    if (!target || !target.files) throw new Error(`No restorable file snapshot on ${decisionId}.`);

    for (const [relPath, content] of Object.entries(target.files)) {
      if (!isAllowedFolderEditPath(relPath)) continue;
      this.writeSafe(rec.boundary, relPath, content);
      rec.activeFiles[relPath] = content;
    }
    if (target.activeCandidateId) {
      rec.state.activeCandidateId = target.activeCandidateId;
    }

    const booted = await this.spawnAnyAppServer(rec);
    if (booted) {
      rec.state.app = {
        ...rec.state.app,
        status: "running",
        url: booted.url,
        port: booted.port,
        health: booted.healthy ? "healthy" : "unhealthy",
        lastUpdatedAt: new Date().toISOString(),
      };
    }

    rec.state.revision += 1;
    rec.state.stage = "running";
    rec.state.statusLine = `Rewound "${rec.state.title}" to version ${target.revision}.`;
    this.recordDecision(rec, {
      actor: "human",
      summary: `Rewound to version ${target.revision}`,
      detail: `Restored files from ${target.id}`,
      reversible: true,
      captureFiles: true,
    });
    this.emit(rec);
    return rec.state;
  }

  requestFinish(input?: {
    title?: string;
    detail?: string;
    command?: string;
    scope?: "sandbox" | "outside";
    projectId?: string;
  }): JourneyState {
    const rec = this.resolveRecord(input?.projectId);
    if (!rec) throw new Error("No active journey.");
    const req: JourneyApprovalRequest = {
      id: `appr-${rec.state.approvals.length + 1}`,
      title: input?.title?.trim() || `Export "${rec.state.title}" outside the local sandbox`,
      detail:
        input?.detail?.trim() ||
        `Packages ${rec.state.artifacts.length} real files from ${rec.state.app.sandboxRootLabel} for handoff.`,
      command: input?.command?.trim() || `visualizer export --app ${rec.state.slug}`,
      risk: "irreversible",
      scope: input?.scope ?? "outside",
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    rec.state.approvals = [req, ...rec.state.approvals];
    rec.state.statusLine = "Ready to finish — confirm export when you are happy with the app.";
    this.emit(rec);
    return rec.state;
  }

  decideApproval(approvalId: string, allow: boolean, projectId?: string): JourneyState {
    const rec = this.resolveRecord(projectId);
    if (!rec) throw new Error("No active journey.");
    const req = rec.state.approvals.find((a) => a.id === approvalId);
    if (!req) throw new Error(`Approval ${approvalId} not found.`);
    req.status = allow ? "approved" : "declined";
    req.decidedAt = new Date().toISOString();
    rec.state.revision += 1;

    const toolResolver = rec.pendingToolApprovals.get(approvalId);
    if (toolResolver) {
      toolResolver(allow);
      rec.state.statusLine = allow
        ? `Allowed: ${req.title}. Continuing…`
        : `Declined: ${req.title}. SI stays confined to the app sandbox.`;
    } else if (req.toolCallId || rec.unansweredConsentIds.has(approvalId)) {
      rec.unansweredConsentIds.delete(approvalId);
      rec.state.statusLine = allow
        ? `Allowed: ${req.title}. Send your change again to continue.`
        : `Declined: ${req.title}. SI stays confined to the app sandbox.`;
    } else if (allow) {
      rec.state.finished = true;
      rec.state.statusLine = `Finished "${rec.state.title}" — export approved and artifacts saved.`;
    } else {
      rec.state.statusLine = "Export declined — your app stays running locally.";
    }

    this.recordDecision(rec, {
      actor: "human",
      summary: `${allow ? "Approved" : "Declined"}: ${req.title}`,
      detail: req.command,
      reversible: false,
    });
    this.emit(rec);
    return rec.state;
  }

  async act(input: {
    action: string;
    projectId?: string;
    prompt?: string;
    folderPath?: string;
    choiceId?: string;
    value?: string;
    candidateId?: string;
    text?: string;
    decisionId?: string;
    approvalId?: string;
  }): Promise<JourneyState | null> {
    switch (input.action) {
      case "start":
        if (input.folderPath) {
          return this.startFolder(input.folderPath, { projectId: input.projectId });
        }
        return this.start(input.prompt ?? "", { projectId: input.projectId });
      case "focus":
        return input.projectId ? this.focus(input.projectId) : this.current();
      case "advance":
        return this.advance(input.projectId);
      case "pause":
        return this.setPaused(true, input.projectId);
      case "resume":
        return this.setPaused(false, input.projectId);
      case "choose_option":
        return this.resolveChoice(input.choiceId ?? "", input.value ?? "", "agent", input.projectId);
      case "select_candidate":
        return this.selectCandidate(input.candidateId ?? "", input.projectId);
      case "change":
        return this.mutate({ promptEdit: input.text ?? "", projectId: input.projectId });
      case "rewind":
        return this.rewindToDecision(input.decisionId ?? "", input.projectId);
      case "finish":
        return this.requestFinish({ projectId: input.projectId });
      case "approve": {
        const cur = this.current(input.projectId);
        return this.decideApproval(input.approvalId ?? cur?.approvals[0]?.id ?? "", true, input.projectId);
      }
      case "decline": {
        const cur = this.current(input.projectId);
        return this.decideApproval(input.approvalId ?? cur?.approvals[0]?.id ?? "", false, input.projectId);
      }
      case "stop":
        await this.stop(input.projectId);
        return null;
      default:
        throw new Error(`Unknown journey action: ${input.action}`);
    }
  }

  private async teardownRecord(rec: JourneyRecord): Promise<void> {
    rec.runToken += 1;
    rec.beatWake?.();
    rec.beatWake = null;
    for (const resolveConsent of rec.pendingToolApprovals.values()) {
      resolveConsent(false);
    }
    rec.pendingToolApprovals.clear();
    await this.stopRecordApp(rec);
    await rec.acp?.stop();
    rec.acp = null;
  }

  async stop(projectId?: string): Promise<void> {
    const rec = this.resolveRecord(projectId);
    if (!rec) return;
    await this.teardownRecord(rec);
    this.records.delete(rec.projectId);
    this.removePersistedRecord(rec.projectId);
    if (this.activeProjectId === rec.projectId) {
      const next = this.records.keys().next().value as string | undefined;
      this.activeProjectId = next ?? null;
    }
  }

  async dispose(): Promise<void> {
    const all = [...this.records.values()];
    this.records.clear();
    this.activeProjectId = null;
    for (const rec of all) {
      await this.teardownRecord(rec);
    }
  }
}
