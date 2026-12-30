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
import { dirname, extname, join, resolve } from "node:path";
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
  type JourneyState,
  type PreviewScript,
  type Snapshot,
  type Surface,
} from "@p10ns11y/sdk";
import { ACP_AGENTS, type AcpAgent } from "./acp";
import { commandExists } from "./harness";
import { resolveDataDir } from "./history";
import { findPreviewUrl, inspectProjectFolder, packageManagerOf, resolveOpenFolder } from "./projectFolder";
import { createSandboxBoundary, type SandboxBoundary } from "./sandboxBoundary";

// Real ACP-driven five-stage continuous journey engine.
// Every plan, architecture, candidate design, codebase edit, and runnable app file is produced by real ACP turns.
// Journeys live in the runner keyed by projectId, persist to disk, and survive leaving to Start,
// returning, reloading, and switching projects.
// If SI cannot connect or fails, the journey stops cleanly and explains why — never simulates or templates.

export type JourneyAcpTurnCallbacks = {
  onChunk?: (text: string, totalChars: number) => void;
  onThought?: (text: string) => void;
};

export interface JourneyAcpClient {
  readonly harness: string;
  readonly label: string;
  readonly sessionId: string | undefined;
  start(): Promise<void>;
  prompt(text: string, callbacks?: JourneyAcpTurnCallbacks): Promise<string>;
  stop(): Promise<void>;
}

export type JourneyAcpFactory = (cwd: string) => JourneyAcpClient;

export type JourneyOptions = {
  dataDir?: string;
  env?: NodeJS.ProcessEnv;
  home?: string;
  acpAgent?: AcpAgent & { id: string };
  acpFactory?: JourneyAcpFactory;
  /** Calm visible pause between completed stages so a person can read or step in (0 in unit tests). */
  stageBeatMs?: number;
  /** Per-turn ACP timeout in ms (default 120_000). */
  turnTimeoutMs?: number;
  /** Dev server boot timeout for existing folders in ms (default 30_000). */
  previewTimeoutMs?: number;
  getLiveAgentLabel?: () => string | null;
  onUpdate?: (journey: JourneyState, surface: Surface | null) => void;
};

export const JOURNEY_ACP_CANDIDATES: ReadonlyArray<AcpAgent & { id: string; checkBin: string }> = [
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

type PendingRpc = { resolve: (value: unknown) => void; reject: (error: Error) => void };

class StdioJourneyAcpClient implements JourneyAcpClient {
  readonly harness: string;
  readonly label: string;
  readonly #agent: AcpAgent & { id: string };
  readonly #cwd: string;
  readonly #turnTimeoutMs: number;
  readonly #model?: string;
  #child?: ChildProcessWithoutNullStreams;
  #nextId = 1;
  #sessionId?: string;
  #calls = new Map<number, PendingRpc>();
  #turnText = "";
  #callbacks?: JourneyAcpTurnCallbacks;
  #stderr = "";
  #stopped = false;

  constructor(agent: AcpAgent & { id: string }, cwd: string, turnTimeoutMs = 180_000, model?: string) {
    this.harness = agent.id;
    this.label = agent.label;
    this.#agent = agent;
    this.#cwd = cwd;
    this.#turnTimeoutMs = turnTimeoutMs;
    this.#model = model?.trim() || undefined;
  }

  get sessionId(): string | undefined {
    return this.#sessionId;
  }

  async start(): Promise<void> {
    this.#stopped = false;
    this.#stderr = "";
    const child = spawn(this.#agent.command, [...this.#agent.args], {
      cwd: this.#cwd,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.#child = child;
    child.stdin.on("error", () => {});
    child.stderr.on("data", (chunk: Buffer) => {
      this.#stderr = (this.#stderr + chunk.toString("utf8")).slice(-2000);
    });
    createInterface({ input: child.stdout }).on("line", (line) => this.#onLine(line));
    child.once("error", (err) => {
      this.#rejectAll(new Error(`Could not start ${this.#agent.label}: ${err.message}`));
    });
    child.once("exit", (code, signal) => {
      if (!this.#stopped) {
        const detail = this.#stderr.trim().split("\n").slice(-2).join(" ").trim();
        const why = code !== null ? `code ${code}` : `signal ${signal ?? "unknown"}`;
        this.#rejectAll(new Error(`${this.#agent.label} exited unexpectedly (${why})${detail ? `: ${detail}` : ""}`));
      }
      this.#child = undefined;
    });

    await this.#call(
      "initialize",
      {
        protocolVersion: 1,
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false } },
      },
      25_000,
    );
    const created = (await this.#call("session/new", { cwd: this.#cwd, mcpServers: [] }, 25_000)) as {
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
        15_000,
      );
    }
  }

  async prompt(text: string, callbacks?: JourneyAcpTurnCallbacks): Promise<string> {
    if (!this.#child || !this.#sessionId) {
      throw new Error(`${this.#agent.label} session is not connected.`);
    }
    this.#turnText = "";
    this.#callbacks = callbacks;
    try {
      await this.#call(
        "session/prompt",
        {
          sessionId: this.#sessionId,
          prompt: [{ type: "text", text }],
        },
        this.#turnTimeoutMs,
      );
      return this.#turnText;
    } finally {
      this.#callbacks = undefined;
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

  #onLine(line: string): void {
    let msg: unknown;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;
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
      // Journey turns synthesize text/code directly and write via createSandboxBoundary, so decline raw agent tool mutations.
      const options = Array.isArray(rpc.params?.options)
        ? (rpc.params.options as Array<{ optionId?: string; kind?: string }>)
        : [];
      const rejectOpt = options.find((o) => typeof o.kind === "string" && o.kind.startsWith("reject"))?.optionId;
      this.#send({
        jsonrpc: "2.0",
        id: rpc.id,
        result: { outcome: rejectOpt ? { outcome: "selected", optionId: rejectOpt } : { outcome: "cancelled" } },
      });
      return;
    }
    if (rpc.method === "session/update") {
      const update = (rpc.params?.update ?? null) as {
        sessionUpdate?: string;
        content?: { type?: string; text?: string };
      } | null;
      if (update?.sessionUpdate === "agent_message_chunk" && typeof update.content?.text === "string") {
        this.#turnText += update.content.text;
        this.#callbacks?.onChunk?.(update.content.text, this.#turnText.length);
      } else if (update?.sessionUpdate === "agent_thought_chunk" && typeof update.content?.text === "string") {
        this.#callbacks?.onThought?.(update.content.text);
      }
    }
  }

  #call(method: string, params: unknown, timeoutMs: number): Promise<unknown> {
    const id = this.#nextId++;
    return new Promise((resolveCall, rejectCall) => {
      const timer = setTimeout(() => {
        this.#calls.delete(id);
        rejectCall(
          new Error(`${this.#agent.label} did not respond to ${method} within ${Math.round(timeoutMs / 1000)}s.`),
        );
      }, timeoutMs);
      this.#calls.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolveCall(value);
        },
        reject: (err) => {
          clearTimeout(timer);
          rejectCall(err);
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

function extractJsonObject(text: string): Record<string, unknown> | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates: string[] = [];
  if (fenced?.[1]) candidates.push(fenced[1].trim());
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

function normalizePlan(raw: unknown): JourneyPlanStep[] {
  if (!Array.isArray(raw)) return [];
  const steps: JourneyPlanStep[] = [];
  for (let i = 0; i < Math.min(raw.length, 5); i++) {
    const item = raw[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const title = typeof rec.title === "string" ? rec.title.trim().slice(0, 64) : "";
    const detail = typeof rec.detail === "string" ? rec.detail.trim().slice(0, 160) : "";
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

function normalizeCandidates(raw: unknown): JourneyCandidateDesign[] {
  if (!Array.isArray(raw)) return [];
  const gems = ["topaz", "sapphire", "aquamarine"];
  const out: JourneyCandidateDesign[] = [];
  for (let i = 0; i < Math.min(raw.length, 2); i++) {
    const item = raw[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const c = item as Record<string, unknown>;
    const name = typeof c.name === "string" && c.name.trim() ? c.name.trim().slice(0, 48) : "";
    const tagline = typeof c.tagline === "string" && c.tagline.trim() ? c.tagline.trim().slice(0, 120) : "";
    const previewHtml = typeof c.previewHtml === "string" && c.previewHtml.trim() ? c.previewHtml.trim() : "";
    if (!name || !previewHtml) continue;
    out.push({
      id:
        typeof c.id === "string" && c.id.trim()
          ? c.id
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9_-]+/g, "-")
          : `design-${i + 1}`,
      name,
      tagline: tagline || name,
      rationale: typeof c.rationale === "string" && c.rationale.trim() ? c.rationale.trim().slice(0, 160) : tagline,
      accentGem: typeof c.accentGem === "string" && gems.includes(c.accentGem) ? c.accentGem : (gems[i] ?? "topaz"),
      layoutStyle: typeof c.layoutStyle === "string" && c.layoutStyle.trim() ? c.layoutStyle.trim() : "balanced",
      previewHtml,
    });
  }
  return out;
}

// ---- Sandboxed existing-folder codebase reader -----------------------------------------------------------

const CODEBASE_SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "out",
  ".next",
  ".turbo",
  "coverage",
  ".visualizer",
  ".cache",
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
  if (lower === "package.json") return 0;
  if (lower === "readme.md") return 1;
  if (/^(?:server|index|app|main)\.[cm]?[jt]sx?$/.test(lower)) return 2;
  if (/^(?:public|src|app)\/(?:index\.html|app\.[jt]sx?|main\.[jt]sx?|server\.[cm]?[jt]s)$/.test(lower)) return 3;
  if (/\.html?$/.test(lower)) return 4;
  if (/\.[cm]?[jt]sx?$/.test(lower)) return 5;
  if (lower.endsWith(".css")) return 6;
  return 7;
}

type CodebaseContext = {
  tree: string[];
  files: Array<{ path: string; content: string; lines: number }>;
  totalFilesScanned: number;
};

function readCodebaseContext(boundary: SandboxBoundary, maxFiles = 14, maxBytesTotal = 24_000): CodebaseContext {
  const tree: string[] = [];
  const walk = (rel: string, depth: number) => {
    if (depth > 5 || tree.length >= 80) return;
    const checked = boundary.checkPath(rel || ".", { origin: "journey.folder.scan", rejectSymlinks: true });
    if (!checked.ok) return;
    let entries;
    try {
      entries = readdirSync(checked.resolvedPath, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (tree.length >= 80) return;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (CODEBASE_SKIP_DIRS.has(entry.name) || entry.name.startsWith(".")) continue;
        walk(rel ? `${rel}/${entry.name}` : entry.name, depth + 1);
      } else if (entry.isFile()) {
        if (CODEBASE_SKIP_FILES.has(entry.name)) continue;
        tree.push(rel ? `${rel}/${entry.name}` : entry.name);
      }
    }
  };
  walk("", 0);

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
      if (!info.isFile() || info.size > 64 * 1024) continue;
      const raw = readFileSync(checked.resolvedPath, "utf8");
      if (raw.includes("\0")) continue;
      const slice = raw.slice(0, Math.min(4_500, maxBytesTotal - bytesUsed));
      bytesUsed += slice.length;
      files.push({ path: rel, content: slice, lines: raw.split("\n").length });
    } catch {
      // skip unreadable file
    }
  }
  return { tree, files, totalFilesScanned: tree.length };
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
  if (parts.some((p) => p === "" || p === "." || p === ".." || p === ".git" || p === "node_modules")) return false;
  return true;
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
      const payload: PersistedJourneyRecord = {
        version: 1,
        projectId: rec.projectId,
        appRoot: rec.appRoot,
        artifactRoot: rec.artifactRoot,
        state: rec.state,
        activeFiles: rec.activeFiles,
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

  readArtifact(name: string, projectId?: string): { content: string; contentType: string } | null {
    const rec = this.resolveRecord(projectId);
    if (!rec) return null;
    const found = rec.state.artifacts.find((a) => a.name === name);
    if (!found) return null;
    const boundary = found.kind === "code" ? rec.boundary : rec.artifactBoundary;
    const checked = boundary.checkPath(found.path, { origin: "journey.artifact", rejectSymlinks: true });
    if (!checked.ok || !existsSync(checked.resolvedPath)) return null;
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
    return cand?.previewHtml ?? null;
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
    const isFolder = state.source?.kind === "folder";
    const artifacts: JourneyArtifactInfo[] = [];

    const addArtifact = (
      name: string,
      kind: JourneyArtifactInfo["kind"],
      path: string,
      content: string,
      description: string,
    ) => {
      const targetBoundary = kind === "code" ? rec.boundary : rec.artifactBoundary;
      const bytes = this.writeSafe(targetBoundary, path, content);
      artifacts.push({ name, kind, path, bytes, description });
    };

    if (isFolder) {
      for (const [relPath, content] of Object.entries(rec.activeFiles)) {
        const checked = rec.boundary.checkPath(relPath, { origin: "journey.folder.stat", rejectSymlinks: true });
        if (checked.ok && existsSync(checked.resolvedPath)) {
          const bytes = statSync(checked.resolvedPath).size;
          artifacts.push({ name: relPath, kind: "code", path: relPath, bytes, description: "Folder source file" });
        } else {
          artifacts.push({
            name: relPath,
            kind: "code",
            path: relPath,
            bytes: Buffer.byteLength(content, "utf8"),
            description: "Folder source file",
          });
        }
      }
    } else {
      if (rec.activeFiles["server.mjs"]) {
        addArtifact("server.mjs", "code", "server.mjs", rec.activeFiles["server.mjs"], "Local application server");
      }
      if (rec.activeFiles["public/index.html"]) {
        addArtifact(
          "index.html",
          "code",
          "public/index.html",
          rec.activeFiles["public/index.html"],
          "Interactive app interface",
        );
      }
      if (rec.activeFiles["package.json"]) {
        addArtifact("package.json", "code", "package.json", rec.activeFiles["package.json"], "Package manifest");
      }
    }

    const artPrefix = rec.artifactRoot === rec.appRoot ? "artifacts/" : "";

    if (state.plan.length > 0) {
      addArtifact(
        "plan.json",
        "graph",
        `${artPrefix}plan.json`,
        JSON.stringify({ title: state.title, goalSummary: state.goalSummary, plan: state.plan }, null, 2) + "\n",
        "SI goal restatement and path",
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
        "Candidate design options",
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
      stage: state.stage,
      revision: state.revision,
      siHarness: state.si.label,
      siTurns: state.si.turnsCompleted,
      activeCandidateId: state.activeCandidateId,
      choices: state.choices.map((c) => ({ id: c.id, prompt: c.prompt, resolvedChoice: c.resolvedChoice ?? null })),
      sandboxRoot: state.app.sandboxRootLabel,
      liveUrl: state.app.url || null,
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

  private createAcpClient(cwd: string): JourneyAcpClient | null {
    if (this.options.acpFactory) return this.options.acpFactory(cwd);
    const resolvedAgent = resolveJourneyAcpAgent(this.options);
    if (!resolvedAgent) return null;
    const env = this.options.env ?? process.env;
    const model = env.VISUALIZER_JOURNEY_ACP_MODEL?.trim() || undefined;
    return new StdioJourneyAcpClient(resolvedAgent, cwd, this.options.turnTimeoutMs ?? 180_000, model);
  }

  private async ensureAcpClient(rec: JourneyRecord, token: number): Promise<JourneyAcpClient> {
    if (rec.acp && rec.state.si.connected) return rec.acp;
    const client = this.createAcpClient(rec.appRoot);
    if (!client) {
      throw new Error(
        "SI could not connect: no signed-in local harness (opencode, grok, claude, or gemini) was found on PATH.",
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

  async focus(projectId: string): Promise<JourneyState | null> {
    const rec = this.records.get(projectId);
    if (!rec) return null;
    this.activeProjectId = projectId;
    // If this journey was restored from disk while in Running and its server is stopped, revive the preview server.
    if (rec.state.stage === "running" && rec.state.app.status !== "running" && !rec.child && !rec.state.si.working) {
      try {
        if (rec.state.source?.kind === "folder") {
          const script = rec.state.source.previewScript;
          if (script && existsSync(rec.appRoot)) {
            const booted = await this.spawnFolderDevServer(rec, script);
            rec.state.app = {
              ...rec.state.app,
              status: "running",
              url: booted.url,
              port: booted.port,
              health: booted.htmlOk ? "healthy" : "unhealthy",
              lastUpdatedAt: new Date().toISOString(),
            };
          }
        } else if (existsSync(join(rec.appRoot, "server.mjs"))) {
          const booted = await this.spawnPromptServer(rec);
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
        // leave stopped with current state if auto-revive fails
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
    // Hydrated older session or restored paused journey: resume real SI pipeline from current stage!
    if (!rec.state.si.working && (rec.state.stage === "understanding" || rec.state.stage === "shaping")) {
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
        rec.state.stage === "shaping"
          ? "Paused — review the architecture and designs, or continue when ready."
          : "Paused — review the plan, or continue when ready.";
    } else {
      rec.state.statusLine =
        rec.state.stage === "shaping"
          ? rec.state.source?.kind === "folder"
            ? "Architecture is ready. Starting live preview next…"
            : "Architecture and design directions are ready. Building starts next…"
          : "Goal understood and plan mapped. Moving to shaping next…";
      if (rec.beatWake) {
        rec.beatWake();
        rec.beatWake = null;
      } else if (!rec.state.si.working && (rec.state.stage === "understanding" || rec.state.stage === "shaping")) {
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

  private async spawnFolderDevServer(
    rec: JourneyRecord,
    script: PreviewScript,
  ): Promise<{ url: string; port: number; htmlOk: boolean }> {
    await this.stopRecordApp(rec);
    const manager = packageManagerOf(rec.boundary);
    const timeoutMs = this.options.previewTimeoutMs ?? 30_000;
    return new Promise((resolveStart, rejectStart) => {
      const child = spawn(manager, ["run", script], {
        cwd: rec.appRoot,
        detached: process.platform !== "win32",
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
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
        const port = Number(parsed.port) || 80;
        // Poll briefly in case the server logged its URL right before accepting sockets.
        void (async () => {
          let htmlOk = false;
          for (let i = 0; i < 15; i++) {
            try {
              const res = await fetch(`${normalized}/`);
              if (res.ok) {
                htmlOk = true;
                break;
              }
            } catch {
              // retry shortly
            }
            await new Promise((r) => setTimeout(r, 150));
          }
          resolveStart({ url: normalized, port, htmlOk });
        })();
      };

      const onData = (chunk: Buffer) => {
        output = (output + chunk.toString("utf8")).slice(-12_000);
        const readyMatch = output.match(/READY\s+(http:\/\/(?:127\.0\.0\.1|localhost):(\d+))/);
        if (readyMatch?.[1]) {
          checkUrl(readyMatch[1]);
          return;
        }
        const previewUrl = findPreviewUrl(output);
        if (previewUrl) checkUrl(previewUrl);
      };

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        void killProcessTree(child);
        rejectStart(new Error(`The dev server (${manager} run ${script}) did not print a local URL in time.`));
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
            new Error(`The dev server exited early (code ${code ?? "signal"}): ${output.trim().slice(-400)}`),
          );
        }
      });
    });
  }

  private failJourney(rec: JourneyRecord, atStage: JourneyPathStepId, reason: string): void {
    const state = rec.state;
    state.stage = "failed";
    state.failedAtStage = atStage;
    state.error = reason;
    state.statusLine = reason;
    state.si.working = false;
    state.si.error = reason;
    state.si.liveActivity = "";
    this.recordDecision(rec, {
      actor: "system",
      summary: `Stopped during ${atStage}`,
      detail: reason,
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

    // Replace only an existing journey for the SAME projectId (never kill other projects!).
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

    const acpClient = this.createAcpClient(appRoot);

    const nextState: JourneyState = {
      id,
      projectId,
      source: { kind: "prompt" },
      prompt: cleanPrompt,
      stage: "understanding",
      statusLine: acpClient
        ? `Connecting to ${acpClient.label} and reading your request…`
        : "No signed-in SI harness is available on this machine.",
      path: buildJourneyPath("understanding"),
      availableActions: [],
      revision: 1,
      paused: false,
      si: {
        connected: false,
        harness: acpClient?.harness ?? "none",
        label: acpClient?.label ?? "Not connected",
        turnsCompleted: 0,
        working: Boolean(acpClient),
        liveActivity: acpClient ? "Connecting…" : "",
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
          check: "Isolated app folder",
          verdict: "pass",
          detail: `Contained strictly inside ${sandboxRootLabel}`,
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
      acp: acpClient,
      runToken: 1,
      beatWake: null,
      pendingSteerNotes: [],
      activeFiles: {},
      pipelineDone: Promise.resolve(),
    };

    this.records.set(projectId, rec);
    this.activeProjectId = projectId;

    if (!acpClient) {
      this.failJourney(
        rec,
        "understanding",
        "SI could not connect: no signed-in local harness (opencode, grok, claude, or gemini) was found on PATH.",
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

    const acpClient = this.createAcpClient(folderRoot);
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
      statusLine: acpClient
        ? `Connecting to ${acpClient.label} and reading ${inspection.name}…`
        : "No signed-in SI harness is available on this machine.",
      path: buildJourneyPath("understanding"),
      availableActions: [],
      revision: 1,
      paused: false,
      si: {
        connected: false,
        harness: acpClient?.harness ?? "none",
        label: acpClient?.label ?? "Not connected",
        turnsCompleted: 0,
        working: Boolean(acpClient),
        liveActivity: acpClient ? `Reading ${inspection.name}…` : "",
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
      acp: acpClient,
      runToken: 1,
      beatWake: null,
      pendingSteerNotes: [],
      activeFiles: {},
      pipelineDone: Promise.resolve(),
    };

    this.records.set(projectId, rec);
    this.activeProjectId = projectId;

    if (!acpClient) {
      this.failJourney(
        rec,
        "understanding",
        "SI could not connect: no signed-in local harness (opencode, grok, claude, or gemini) was found on PATH.",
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

    // If the saved session came from a folder that the runner still holds open, enter the real folder journey.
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
      {
        id: "step-1",
        title: "Saved goal loaded",
        detail: cleanText.slice(0, 140),
        status: "done",
      },
      {
        id: "step-2",
        title: savedArch ? "Architecture preserved" : "Shape architecture",
        detail: savedArch
          ? `${savedArch.title} (${savedArch.nodes.length} parts) ready to review or refine.`
          : "Have SI draw the system architecture and design choices.",
        status: savedArch ? "done" : "active",
      },
      {
        id: "step-3",
        title: "Build live app",
        detail: "Generate and start the runnable local app from this session.",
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
        ? "Saved session opened — review the architecture, add a note, or build this app."
        : "Saved session opened — review the goal, add a note, or shape the design.",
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
      pipelineDone: Promise.resolve(),
      hydratedFromSnapshot: true,
    };

    this.records.set(safeId, rec);
    this.activeProjectId = safeId;
    this.emit(rec);
    return nextState;
  }

  // ---- Resume a hydrated older session with real ACP SI -------------------------------------------------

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
      this.failJourney(rec, state.stage === "shaping" ? "shaping" : "understanding", msg);
      return;
    }
    if (!alive()) return;

    if (state.stage === "understanding") {
      await this.runShapingAndBuildForPrompt(rec, client, token);
    } else if (state.stage === "shaping") {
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
    state.statusLine = "Understanding your goal and mapping a short path…";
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
      turn1Text = await client.prompt(
        `You are helping a person turn one prompt into a real, working local web application.
Do NOT use any tools on this turn.
User prompt: "${state.prompt}"

Reply with ONLY a single fenced \`\`\`json block (no extra prose) matching this exact shape:
{
  "title": "short plain app name (2-4 words)",
  "slug": "kebab-case-slug",
  "goalSummary": "1-2 plain, friendly sentences restating what we are building for them",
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
          onThought: () => throttleEmit("Thinking through your goal…"),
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

    const turn1 = extractJsonObject(turn1Text);
    const plan = normalizePlan(turn1?.plan);
    const goalSummary = typeof turn1?.goalSummary === "string" ? turn1.goalSummary.trim() : "";
    const title = typeof turn1?.title === "string" && turn1.title.trim() ? turn1.title.trim().slice(0, 60) : "";
    if (!turn1 || !goalSummary || plan.length === 0) {
      this.failJourney(
        rec,
        "understanding",
        "SI replied without a structured plan. Try rephrasing the prompt or trying again.",
      );
      return;
    }

    state.title = title || state.slug;
    state.slug = typeof turn1.slug === "string" && turn1.slug.trim() ? slugifyPrompt(turn1.slug) : state.slug;
    state.goalSummary = goalSummary;
    state.plan = plan;
    state.choices = normalizeChoices(turn1.choices);
    state.si.turnsCompleted += 1;
    state.si.working = false;
    state.si.liveActivity = "";
    state.statusLine = "Goal understood and plan mapped. Moving to shaping next…";
    this.recordDecision(rec, {
      actor: "agent",
      summary: `Restated goal and planned "${state.title}"`,
      detail: `${state.plan.length} steps planned by ${client.label}.`,
      reversible: true,
    });
    this.emit(rec);

    await this.waitCalmBeat(rec, token);
    if (!alive()) return;

    await this.runShapingAndBuildForPrompt(rec, client, token);
  }

  private async runShapingAndBuildForPrompt(
    rec: JourneyRecord,
    client: JourneyAcpClient,
    token: number,
  ): Promise<void> {
    const state = rec.state;
    const alive = () => rec.runToken === token && this.records.get(rec.projectId) === rec;

    state.stage = "shaping";
    state.si.working = true;
    state.si.liveActivity = "Drafting architecture and user flow…";
    state.statusLine = "Shaping the system architecture, flow, and design options…";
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

    let turn2Text: string;
    try {
      turn2Text = await client.prompt(
        `Now shape the architecture, user flow, and candidate designs for "${state.title}".
Do NOT use any tools on this turn.
Goal: ${state.goalSummary}
${settledChoices ? `User choices so far:\n${settledChoices}` : ""}${steerBlock}

Follow the archify-lite IR contract for "architecture":
- Emit a complete ArchifyLiteSpec v1 JSON object (<= 6144 bytes) with "version": 1, "id", "title", "type": "architecture", and "preset" (choose one of: editorial, classic, signal-flow, blueprint, sketch, pastel, playbook, notebook).
- Use semantic "groups" (boundaries) and 4-6 "nodes" with roles from: frontend, backend, database, cloud, security, messagebus, external, each with a concise "sublabel" and plain "summary".
- Use directed "edges" with concise labels and kinds from: normal, emphasis, security, dashed, return.

Reply with ONLY a single fenced \`\`\`json block matching this exact shape:
{
  "architecture": {
    "version": 1,
    "id": "${state.slug || "app"}-architecture",
    "title": "${state.title} Architecture",
    "type": "architecture",
    "preset": "editorial",
    "groups": [
      {"id": "client", "label": "Interface", "role": "frontend"},
      {"id": "server", "label": "Local App Server", "role": "backend"}
    ],
    "nodes": [
      {"id": "main_ui", "label": "Main View", "sublabel": "short role", "role": "frontend", "group": "client", "summary": "what this surface owns", "rank": 0},
      {"id": "api", "label": "App API", "sublabel": "Node HTTP", "role": "backend", "group": "server", "summary": "handles actions and validation", "rank": 1},
      {"id": "store", "label": "Local Data", "sublabel": "data.json", "role": "database", "group": "server", "summary": "persists local state", "rank": 2}
    ],
    "edges": [
      {"id": "e1", "from": "main_ui", "to": "api", "label": "actions", "kind": "emphasis"},
      {"id": "e2", "from": "api", "to": "store", "label": "persist", "kind": "normal"}
    ]
  },
  "flowNodes": [
    {"id": "f1", "label": "short step", "sublabel": "what happens", "detail": "plain explanation", "dimensionLayer": "ui", "layer": "deterministic", "certainty": "known", "cost": "zero-spend", "risk": "safe"}
  ],
  "flowEdges": [{"from": "f1", "to": "f2", "label": "next", "kind": "emphasis"}],
  "candidates": [
    {
      "id": "option-a",
      "name": "Distinct Layout A (2-3 words)",
      "tagline": "one short line describing this visual/workflow approach",
      "rationale": "when this option is better",
      "accentGem": "topaz",
      "layoutStyle": "cards",
      "previewHtml": "<!doctype html><html><head><meta charset=utf-8><style>body{margin:0;font-family:system-ui;padding:16px;background:#faf8f4;color:#1c1917}...</style></head><body>...a crisp, domain-specific mini preview of Layout A...</body></html>"
    },
    {
      "id": "option-b",
      "name": "Distinct Layout B (2-3 words)",
      "tagline": "one short line describing a genuinely different layout/workflow",
      "rationale": "when this option is better",
      "accentGem": "sapphire",
      "layoutStyle": "split",
      "previewHtml": "<!doctype html><html><head><meta charset=utf-8><style>body{margin:0;font-family:system-ui;padding:16px;background:#f4f6fa;color:#111827}...</style></head><body>...a crisp, domain-specific mini preview of Layout B...</body></html>"
    }
  ]
}
Keep architecture nodes between 4 and 6, total architecture IR under 6 KB, and flowNodes between 4 and 5. Make the two candidate previewHtml strings concise (< 1600 chars each), specific to "${state.title}", and use block-level elements (<div>/<p>) with clear spacing so text never runs together.`,
        {
          onThought: () => throttleEmit("Designing system components and layout choices…"),
          onChunk: (_chunk, total) => throttleEmit(`Shaping architecture and designs (${total} chars)…`),
        },
      );
    } catch (error) {
      if (!alive()) return;
      const msg = error instanceof Error ? error.message : String(error);
      this.failJourney(rec, "shaping", `SI stopped while shaping the design: ${msg}`);
      return;
    }
    if (!alive()) return;

    const turn2 = extractJsonObject(turn2Text);
    const arch = normalizeSiArchitecture(turn2?.architecture, state.title, state.slug);
    const flow = normalizeFlow(turn2?.flowNodes, turn2?.flowEdges);
    const candidates = normalizeCandidates(turn2?.candidates);
    if (!turn2 || !arch) {
      this.failJourney(
        rec,
        "shaping",
        "SI did not return a valid archify-lite specification. Try again or refine the prompt.",
      );
      return;
    }

    const archCheck = validateArchifyLiteSpec(arch);
    state.architecture = arch;
    state.flowNodes = flow.nodes;
    state.flowEdges = flow.edges;
    state.candidates = candidates;
    state.activeCandidateId = candidates[0]?.id ?? "";
    state.si.turnsCompleted += 1;
    state.si.working = false;
    state.si.liveActivity = "";
    state.statusLine =
      candidates.length > 1
        ? `Architecture and ${candidates.length} design directions are ready. Building starts next…`
        : "Architecture and flow are ready. Building starts next…";
    state.evidence.push({
      id: "ev-arch",
      check: "Archify-Lite IR checked",
      verdict: archCheck.ok ? "pass" : "fail",
      detail: `${arch.nodes.length} components, ${arch.edges.length} connections, ${archCheck.bytes} B / 6144 B (${arch.preset ?? "editorial"})`,
      at: new Date().toISOString(),
    });
    this.recordDecision(rec, {
      actor: "agent",
      summary: `Shaped architecture (${arch.nodes.length} parts) and ${candidates.length} design option${candidates.length === 1 ? "" : "s"}`,
      detail: candidates.map((c) => c.name).join(" vs ") || arch.title,
      reversible: true,
    });
    this.emit(rec);

    await this.waitCalmBeat(rec, token);
    if (!alive()) return;

    await this.runBuildTurn(rec, client, token);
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

    // --- STAGE 2: UNDERSTANDING EXISTING CODEBASE (Real ACP Turn 1) ---
    let turn1Text: string;
    try {
      turn1Text = await client.prompt(
        `You are inspecting an existing local software project named "${inspection.name}".
Do NOT use any tools on this turn — the sandboxed codebase files are provided directly below.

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

    // --- STAGE 3: SHAPING ARCHITECTURE WITH ARCHIFY-LITE (Real ACP Turn 2) ---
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
      turn2Text = await client.prompt(
        `Now draw the real codebase architecture and user flow for "${state.title}" based on the files you just read.
Do NOT use any tools on this turn.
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

    // --- STAGE 4: BUILDING / STARTING FOLDER DEV SERVER ---
    await this.bootFolderPreview(rec, token);
  }

  private async bootFolderPreview(rec: JourneyRecord, token: number): Promise<void> {
    const state = rec.state;
    const alive = () => rec.runToken === token && this.records.get(rec.projectId) === rec;
    const now = () => new Date().toISOString();

    state.stage = "building";
    for (const step of state.plan) step.status = "done";
    state.si.working = true;

    const fresh = inspectProjectFolder(rec.appRoot);
    const preview = fresh.ok ? fresh.value.preview : null;
    if (state.source?.kind === "folder") {
      state.source.previewScript = preview?.script ?? null;
      state.source.previewCommand = preview?.command ?? null;
    }

    const updateStep = (id: string, patch: Partial<JourneyBuildStep>) => {
      state.buildSteps = state.buildSteps.map((s) => (s.id === id ? { ...s, ...patch, at: now() } : s));
    };

    if (!preview) {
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

    state.si.liveActivity = `Running ${preview.command}…`;
    state.statusLine = `Starting "${state.title}" with ${preview.command}…`;
    state.buildSteps = [
      { id: "scan", file: "package.json", label: "Inspect project & package.json", status: "written", at: now() },
      { id: "srv", file: preview.script, label: `Start dev server (${preview.command})`, status: "writing", at: now() },
      { id: "run", file: "preview", label: "Verify live preview response", status: "pending", at: now() },
    ];
    this.emit(rec);

    try {
      const booted = await this.spawnFolderDevServer(rec, preview.script);
      if (!alive()) {
        await this.stopRecordApp(rec);
        return;
      }
      updateStep("srv", { status: "written" });
      updateStep("run", { status: booted.htmlOk ? "verified" : "written" });
      state.stage = "running";
      state.si.working = false;
      state.si.liveActivity = "";
      state.statusLine = `"${state.title}" is running from your folder (${preview.command}).`;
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
        detail: `${preview.command} serving live at ${booted.url}`,
        at: now(),
      });
      this.recordDecision(rec, {
        actor: "system",
        summary: `Started folder preview (${preview.command})`,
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

    const codebase = readCodebaseContext(rec.boundary);
    const codebaseSummary = formatCodebaseForPrompt(codebase);
    let lastEmit = Date.now();

    const promptText = `IMPORTANT: Do NOT call any tools or edit files yourself. Reply ONLY with fenced code blocks for the modified/created files.
Apply this requested change directly to the existing project "${state.title}":
"${changeRequest}"

Current project files:
${codebaseSummary}

Return ONLY the complete updated or newly created files as fenced code blocks with file=<relative/path>, for example:
\`\`\`html file=public/index.html
...complete updated file content...
\`\`\`
Keep every existing feature working, keep edits minimal and clean, and ensure the dev server continues to start and serve cleanly.`;

    let replyText: string;
    try {
      replyText = await client.prompt(promptText, {
        onThought: () => {
          state.si.liveActivity = "Planning folder edits…";
          if (Date.now() - lastEmit > 700) {
            lastEmit = Date.now();
            this.emit(rec);
          }
        },
        onChunk: (_chunk, total) => {
          state.si.liveActivity = `Writing updated files (${total} chars)…`;
          if (Date.now() - lastEmit > 700) {
            lastEmit = Date.now();
            this.emit(rec);
          }
        },
      });
    } catch (firstErr) {
      if (!alive()) return;
      const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
      if (/exited unexpectedly|not connected|did not respond to session\/prompt/i.test(firstMsg)) {
        try {
          await client.stop();
          rec.acp = null;
          state.si.connected = false;
          client = await this.ensureAcpClient(rec, token);
          replyText = await client.prompt(promptText);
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
    const extracted = extractFencedFiles(replyText);
    const validEntries = Object.entries(extracted).filter(([rel]) => isAllowedFolderEditPath(rel));
    if (validEntries.length === 0) {
      state.si.working = false;
      state.si.liveActivity = "";
      state.statusLine = "SI replied without file updates. Try describing the change more specifically.";
      this.emit(rec);
      return;
    }

    // Capture pre-edit contents for any modified files so History & rewind can restore cleanly.
    const previousSnapshot: Record<string, string> = {};
    for (const [rel] of validEntries) {
      const checked = rec.boundary.checkPath(rel, { origin: "journey.folder.backup", rejectSymlinks: true });
      if (checked.ok && existsSync(checked.resolvedPath)) {
        try {
          previousSnapshot[rel] = readFileSync(checked.resolvedPath, "utf8");
        } catch {
          // skip
        }
      }
    }
    if (Object.keys(previousSnapshot).length > 0 && !state.decisions.some((d) => d.files)) {
      this.recordDecision(rec, {
        actor: "system",
        summary: `Saved original files before edit`,
        detail: Object.keys(previousSnapshot).join(", "),
        reversible: true,
        filesOverride: previousSnapshot,
      });
    }

    const updatedPaths: string[] = [];
    const newFilesSnapshot: Record<string, string> = { ...rec.activeFiles };
    for (const [rel, body] of validEntries) {
      const content = body.endsWith("\n") ? body : `${body}\n`;
      this.writeSafe(rec.boundary, rel, content);
      newFilesSnapshot[rel] = content;
      updatedPaths.push(rel);
    }
    rec.activeFiles = newFilesSnapshot;

    // Restart folder preview server so backend & frontend edits are live immediately.
    const fresh = inspectProjectFolder(rec.appRoot);
    const preview = fresh.ok ? fresh.value.preview : null;
    if (state.source?.kind === "folder") {
      state.source.previewScript = preview?.script ?? null;
      state.source.previewCommand = preview?.command ?? null;
    }
    if (preview) {
      state.statusLine = `Restarting ${preview.command} to load your change…`;
      state.si.liveActivity = "Reloading live preview…";
      this.emit(rec);
      try {
        const booted = await this.spawnFolderDevServer(rec, preview.script);
        if (!alive()) return;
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

    state.stage = "running";
    state.revision += 1;
    state.si.working = false;
    state.si.liveActivity = "";
    state.statusLine = `Updated ${updatedPaths.join(", ")} in "${state.title}" (v${state.revision}) and reloaded live.`;
    state.evidence.push({
      id: `ev-edit-${state.revision}`,
      check: `Folder edit applied (v${state.revision})`,
      verdict: "pass",
      detail: `Updated ${updatedPaths.join(", ")} inside ${state.app.sandboxRootLabel}`,
      at: now(),
    });
    this.recordDecision(rec, {
      actor: "human",
      summary: `Applied change: "${changeRequest}"`,
      detail: `Updated ${updatedPaths.join(", ")} (produced by ${client.label})`,
      reversible: true,
      filesOverride: { ...rec.activeFiles },
    });
    this.emit(rec);
  }

  // ---- Prompt-built app build/edit turn -----------------------------------------------------------------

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
    state.si.liveActivity = isEdit ? "Applying your change…" : "Writing application files…";
    state.statusLine = isEdit ? `Updating "${state.title}" with your change…` : `Building "${state.title}" in place…`;
    state.buildSteps = [
      { id: "pkg", file: "package.json", label: "Prepare package.json", status: "written", at: now() },
      { id: "srv", file: "server.mjs", label: "Write local server (server.mjs)", status: "writing", at: now() },
      {
        id: "ui",
        file: "public/index.html",
        label: "Write app interface (public/index.html)",
        status: "pending",
        at: now(),
      },
      { id: "run", file: "health", label: "Start server & verify live response", status: "pending", at: now() },
    ];
    this.emit(rec);

    const chosenDesign = state.candidates.find((c) => c.id === state.activeCandidateId);
    const settledChoices = state.choices
      .filter((c) => c.resolvedChoice)
      .map((c) => `- ${c.prompt}: ${c.resolvedChoice}`)
      .join("\n");
    const steerBlock =
      rec.pendingSteerNotes.length > 0 ? `\nAdditional instructions:\n- ${rec.pendingSteerNotes.join("\n- ")}` : "";

    const buildPrompt = isEdit
      ? `IMPORTANT: Do NOT call any tools or edit files yourself. Reply ONLY with the two fenced code blocks below.
Update the running "${state.title}" application with this user change:
"${changeRequest}"

Keep all existing working features and apply the requested change cleanly.
Output BOTH complete updated files in exactly two fenced blocks:
\`\`\`js file=server.mjs
...complete working Node server...
\`\`\`
\`\`\`html file=public/index.html
...complete working responsive HTML/CSS/JS UI...
\`\`\`
Remember: server.mjs must use Node built-ins only (node:http, node:fs, node:path, node:url), listen on 127.0.0.1 port 0, print "READY http://127.0.0.1:<port>\\n" to stdout, serve GET /health -> 200 {"ok":true}, serve GET / -> public/index.html, and persist data to data.json.`
      : `IMPORTANT: Do NOT call any tools or write files yourself. Reply ONLY with the two fenced code blocks below and nothing else.
Build the complete, working local Node.js web application for "${state.title}".
Goal: ${state.goalSummary}
${chosenDesign ? `Chosen design direction: ${chosenDesign.name} — ${chosenDesign.tagline} (${chosenDesign.rationale})` : ""}
${settledChoices ? `User choices:\n${settledChoices}` : ""}${steerBlock}

\`\`\`js file=server.mjs
// Requirements:
// 1. Node built-ins ONLY (node:http, node:fs, node:path, node:url). Zero npm dependencies.
// 2. Listen on port 0, host "127.0.0.1", and in listen callback call:
//    process.stdout.write("READY http://127.0.0.1:" + port + "\\n");
// 3. Handle SIGTERM/SIGINT cleanly: server.close(() => process.exit(0)).
// 4. GET /health -> 200 JSON {"ok": true}
// 5. GET / -> serve public/index.html (UTF-8, cache-control: no-store)
// 6. Real domain-specific JSON REST API routes (GET/POST/PATCH/DELETE as appropriate) persisting to data.json in process.cwd() with realistic starter seed data tailored to "${state.title}".
\`\`\`

\`\`\`html file=public/index.html
<!doctype html>
<!-- Requirements:
  1. Complete, clean, responsive UI that works smoothly at both 1280px desktop and 390px mobile with zero horizontal overflow.
  2. Respect URL query ?theme=dark or ?theme=light (and prefers-color-scheme) with high contrast in both light and dark modes.
  3. Wire every button and form to the real server.mjs API routes so creating/updating items actually persists and updates the screen.
  4. Keep it well-crafted, purposeful, and concise (~110-160 lines).
-->
\`\`\``;

    let streamAccum = "";
    let lastEmit = Date.now();
    let sawServer = false;
    let sawHtml = false;

    const updateBuildStep = (id: string, patch: Partial<JourneyBuildStep>) => {
      state.buildSteps = state.buildSteps.map((s) => (s.id === id ? { ...s, ...patch, at: now() } : s));
    };

    const runPrompt = async (activeClient: JourneyAcpClient, includeExistingFiles = false): Promise<string> => {
      const promptToSend =
        includeExistingFiles && isEdit && rec.activeFiles["server.mjs"] && rec.activeFiles["public/index.html"]
          ? `${buildPrompt}\n\nCurrent server.mjs:\n\`\`\`js\n${rec.activeFiles["server.mjs"].slice(0, 6000)}\n\`\`\`\nCurrent public/index.html:\n\`\`\`html\n${rec.activeFiles["public/index.html"].slice(0, 8000)}\n\`\`\``
          : buildPrompt;
      return activeClient.prompt(promptToSend, {
        onThought: () => {
          state.si.liveActivity = "Drafting server and interface code…";
          if (Date.now() - lastEmit > 700) {
            lastEmit = Date.now();
            this.emit(rec);
          }
        },
        onChunk: (chunk, total) => {
          streamAccum += chunk;
          if (!sawServer && /file=server\.mjs|createServer/.test(streamAccum)) {
            sawServer = true;
            state.statusLine = "Writing the local server (server.mjs)…";
            state.si.liveActivity = `Writing server.mjs (${total} chars)…`;
            lastEmit = Date.now();
            this.emit(rec);
            return;
          }
          if (!sawHtml && /file=public\/index\.html|<!doctype html/i.test(streamAccum)) {
            sawHtml = true;
            updateBuildStep("srv", { status: "written" });
            updateBuildStep("ui", { status: "writing" });
            state.statusLine = "Writing the interactive interface (public/index.html)…";
            state.si.liveActivity = `Writing public/index.html (${total} chars)…`;
            lastEmit = Date.now();
            this.emit(rec);
            return;
          }
          if (Date.now() - lastEmit > 700) {
            lastEmit = Date.now();
            state.si.liveActivity = sawHtml
              ? `Writing public/index.html (${total} chars)…`
              : `Writing application code (${total} chars)…`;
            this.emit(rec);
          }
        },
      });
    };

    let activeClient = client;
    let buildText: string;
    try {
      buildText = await runPrompt(activeClient);
    } catch (firstBuildError) {
      if (!alive()) return;
      const firstMsg = firstBuildError instanceof Error ? firstBuildError.message : String(firstBuildError);
      const canReconnect = /exited unexpectedly|not connected|did not respond to session\/prompt/i.test(firstMsg);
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
        streamAccum = "";
        sawServer = false;
        sawHtml = false;
        state.statusLine = `Building "${state.title}" in place…`;
        this.emit(rec);
        buildText = await runPrompt(activeClient, true);
      } catch (retryErr) {
        if (!alive()) return;
        const msg = retryErr instanceof Error ? retryErr.message : String(retryErr);
        this.failJourney(rec, "building", `SI stopped while building the app: ${msg}`);
        return;
      }
    }
    if (!alive()) return;

    state.si.turnsCompleted += 1;
    let extracted = extractFencedFiles(buildText);
    let serverCode = extracted["server.mjs"] ?? (isEdit ? rec.activeFiles["server.mjs"] : undefined);
    let htmlCode = extracted["public/index.html"] ?? (isEdit ? rec.activeFiles["public/index.html"] : undefined);

    if (!serverCode || !htmlCode) {
      this.failJourney(
        rec,
        "building",
        "SI did not produce both server.mjs and public/index.html. Try again with a clearer prompt.",
      );
      return;
    }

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

    const writeAndBoot = async (srv: string, html: string) => {
      const srvContent = `${srv}\n`;
      const htmlContent = `${html}\n`;
      rec.activeFiles = {
        "package.json": pkgJson,
        "server.mjs": srvContent,
        "public/index.html": htmlContent,
      };
      const pkgBytes = this.writeSafe(rec.boundary, "package.json", pkgJson);
      const srvBytes = this.writeSafe(rec.boundary, "server.mjs", srvContent);
      const htmlBytes = this.writeSafe(rec.boundary, "public/index.html", htmlContent);
      updateBuildStep("pkg", { status: "written", bytes: pkgBytes });
      updateBuildStep("srv", { status: "written", bytes: srvBytes });
      updateBuildStep("ui", { status: "written", bytes: htmlBytes });
      updateBuildStep("run", { status: "writing" });
      state.statusLine = "Starting the local app server and checking health…";
      state.si.liveActivity = "Starting server…";
      this.emit(rec);
      return this.spawnPromptServer(rec);
    };

    let bootResult: { url: string; port: number; healthy: boolean; htmlOk: boolean } | null = null;
    try {
      bootResult = await writeAndBoot(serverCode, htmlCode);
    } catch (firstErr) {
      if (!alive()) return;
      const errMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
      state.statusLine = "Server hit a startup error — asking SI to fix it…";
      state.si.liveActivity = "Repairing startup error…";
      this.emit(rec);
      try {
        const repairText = await activeClient.prompt(
          `The server.mjs you wrote failed to start with this error:
${errMsg}

Do NOT use any tools. Return the corrected \`\`\`js file=server.mjs (and \`\`\`html file=public/index.html if needed). Remember: Node built-ins only, listen on 127.0.0.1 port 0, print "READY http://127.0.0.1:<port>\\n", serve GET /health -> 200 {"ok":true}.`,
        );
        if (!alive()) return;
        state.si.turnsCompleted += 1;
        extracted = extractFencedFiles(repairText);
        if (extracted["server.mjs"]) serverCode = extracted["server.mjs"];
        if (extracted["public/index.html"]) htmlCode = extracted["public/index.html"];
        bootResult = await writeAndBoot(serverCode, htmlCode);
      } catch (secondErr) {
        if (!alive()) return;
        const msg = secondErr instanceof Error ? secondErr.message : String(secondErr);
        updateBuildStep("run", { status: "failed" });
        this.failJourney(rec, "building", `Generated app could not start: ${msg}`);
        return;
      }
    }

    if (!alive() || !bootResult) return;

    if (!bootResult.healthy || !bootResult.htmlOk) {
      updateBuildStep("run", { status: "failed" });
      this.failJourney(
        rec,
        "building",
        `Generated server started at ${bootResult.url} but failed health/HTML verification.`,
      );
      return;
    }

    updateBuildStep("run", { status: "verified" });
    state.stage = "running";
    state.revision += isEdit ? 1 : 0;
    state.si.working = false;
    state.si.liveActivity = "";
    state.statusLine = isEdit
      ? `Updated "${state.title}" (v${state.revision}) and reloaded live.`
      : `"${state.title}" is running locally.`;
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
      id: `ev-health-${state.revision}`,
      check: `Live server check (v${state.revision})`,
      verdict: "pass",
      detail: `${bootResult.url}/health returned 200 OK and / served live HTML`,
      at: now(),
    });
    this.recordDecision(rec, {
      actor: isEdit ? "human" : "agent",
      summary: isEdit ? `Applied change: "${changeRequest}"` : `Built and started "${state.title}"`,
      detail: `Running at ${bootResult.url} (produced by ${activeClient.label})`,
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
      await this.runBuildTurn(
        rec,
        client,
        token,
        `Switch the visual design and layout of public/index.html to match "${candidate.name}": ${candidate.tagline}. ${candidate.rationale}`,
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
          summary: `Added steering note`,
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
      if (rec.state.source?.kind === "folder" && !isAllowedFolderEditPath(relPath)) continue;
      this.writeSafe(rec.boundary, relPath, content);
      rec.activeFiles[relPath] = content;
    }
    if (target.activeCandidateId) {
      rec.state.activeCandidateId = target.activeCandidateId;
    }

    if (rec.state.source?.kind === "folder") {
      const script = rec.state.source.previewScript;
      if (script) {
        const booted = await this.spawnFolderDevServer(rec, script);
        rec.state.app = {
          ...rec.state.app,
          status: "running",
          url: booted.url,
          port: booted.port,
          health: booted.htmlOk ? "healthy" : "unhealthy",
          lastUpdatedAt: new Date().toISOString(),
        };
      }
    } else {
      const booted = await this.spawnPromptServer(rec);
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
    if (allow) {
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
