import { spawn, type ChildProcess, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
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
  type JourneyState,
  type Surface,
} from "@p10ns11y/sdk";
import { ACP_AGENTS, type AcpAgent } from "./acp";
import { commandExists } from "./harness";
import { resolveDataDir } from "./history";
import { createSandboxBoundary, type SandboxBoundary } from "./sandboxBoundary";

// Real ACP-driven five-stage continuous journey engine.
// Every plan, architecture, candidate design, and runnable app file is produced by real ACP turns.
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
  #child?: ChildProcessWithoutNullStreams;
  #nextId = 1;
  #sessionId?: string;
  #calls = new Map<number, PendingRpc>();
  #turnText = "";
  #callbacks?: JourneyAcpTurnCallbacks;
  #stderr = "";
  #stopped = false;

  constructor(agent: AcpAgent & { id: string }, cwd: string, turnTimeoutMs = 120_000) {
    this.harness = agent.id;
    this.label = agent.label;
    this.#agent = agent;
    this.#cwd = cwd;
    this.#turnTimeoutMs = turnTimeoutMs;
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

function extractFencedFiles(text: string): Record<string, string> {
  const files: Record<string, string> = {};
  const fenceRe = /```[a-zA-Z0-9_-]*[^\n]*?(?:file=([^\s`]+))?\s*\n([\s\S]*?)```/g;
  for (const match of text.matchAll(fenceRe)) {
    const rawHeader = match[0].split("\n")[0] ?? "";
    const explicitPath = match[1]?.trim();
    const content = (match[2] ?? "").trim();
    if (!content) continue;
    if (explicitPath) {
      files[explicitPath.replace(/^\.?\//, "")] = content;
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

export class JourneyManager {
  private readonly options: JourneyOptions;
  private state: JourneyState | null = null;
  private boundary: SandboxBoundary | null = null;
  private appRoot: string | null = null;
  private child: ChildProcess | null = null;
  private acp: JourneyAcpClient | null = null;
  private seq = 0;
  private runToken = 0;
  private beatWake: (() => void) | null = null;
  private pendingSteerNotes: string[] = [];
  private activeFiles: Record<string, string> = {};
  private pipelineDone: Promise<void> = Promise.resolve();

  constructor(options: JourneyOptions = {}) {
    this.options = options;
  }

  current(): JourneyState | null {
    return this.state;
  }

  waitForSettled(): Promise<void> {
    return this.pipelineDone;
  }

  readArtifact(name: string): { content: string; contentType: string } | null {
    if (!this.state || !this.boundary) return null;
    const found = this.state.artifacts.find((a) => a.name === name);
    if (!found) return null;
    const checked = this.boundary.checkPath(found.path, { origin: "journey.artifact" });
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

  renderCandidatePreview(candidateId: string): string | null {
    if (!this.state) return null;
    const cand = this.state.candidates.find((c) => c.id === candidateId) ?? this.state.candidates[0];
    return cand?.previewHtml ?? null;
  }

  private writeSafe(relPath: string, content: string): number {
    if (!this.boundary) throw new Error("Sandbox boundary is not initialized.");
    const checked = this.boundary.checkPath(relPath, { origin: "journey.write" });
    if (!checked.ok) throw new Error(checked.error);
    mkdirSync(dirname(checked.resolvedPath), { recursive: true });
    writeFileSync(checked.resolvedPath, content, "utf8");
    return statSync(checked.resolvedPath).size;
  }

  private refreshDerived(state: JourneyState): void {
    state.path = buildJourneyPath(state.stage, state.failedAtStage);
    state.availableActions = computeAvailableJourneyActions(state);
    state.app.lastUpdatedAt = new Date().toISOString();
    this.syncArtifacts(state);
  }

  private syncArtifacts(state: JourneyState): void {
    if (!this.boundary) return;
    const artifacts: JourneyArtifactInfo[] = [];
    const add = (
      name: string,
      kind: JourneyArtifactInfo["kind"],
      path: string,
      content: string,
      description: string,
    ) => {
      const bytes = this.writeSafe(path, content);
      artifacts.push({ name, kind, path, bytes, description });
    };

    if (this.activeFiles["server.mjs"]) {
      add("server.mjs", "code", "server.mjs", this.activeFiles["server.mjs"], "Local application server");
    }
    if (this.activeFiles["public/index.html"]) {
      add(
        "index.html",
        "code",
        "public/index.html",
        this.activeFiles["public/index.html"],
        "Interactive app interface",
      );
    }
    if (this.activeFiles["package.json"]) {
      add("package.json", "code", "package.json", this.activeFiles["package.json"], "Package manifest");
    }
    if (state.plan.length > 0) {
      add(
        "plan.json",
        "graph",
        "artifacts/plan.json",
        JSON.stringify({ title: state.title, goalSummary: state.goalSummary, plan: state.plan }, null, 2) + "\n",
        "SI goal restatement and path",
      );
    }
    if (state.architecture) {
      add(
        "architecture.svg",
        "diagram",
        "artifacts/architecture.svg",
        projectToSvg(state.architecture, {
          preset: state.architecture.preset ?? "editorial",
          appearance: "light",
          standalone: true,
        }) + "\n",
        "Archify-Lite SVG architecture diagram",
      );
      add(
        "architecture.mmd",
        "diagram",
        "artifacts/architecture.mmd",
        projectToMermaid(state.architecture) + "\n",
        "Archify-Lite Mermaid projection",
      );
      add(
        "system-spec.json",
        "diagram",
        "artifacts/system-spec.json",
        JSON.stringify(state.architecture, null, 2) + "\n",
        "Archify-Lite v1 IR spec (<= 6 KB)",
      );
    }
    if (state.flowNodes.length > 0) {
      add(
        "flow-graph.json",
        "graph",
        "artifacts/flow-graph.json",
        JSON.stringify({ nodes: state.flowNodes, edges: state.flowEdges }, null, 2) + "\n",
        "Application flow graph",
      );
    }
    if (state.candidates.length > 0) {
      add(
        "design-candidates.json",
        "diagram",
        "artifacts/design-candidates.json",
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
      add("decisions.jsonl", "log", "artifacts/decisions.jsonl", jsonl, "Decision and revision history");
    }
    const handoff = {
      version: 1,
      id: state.id,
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
    add(
      "handoff.json",
      "handoff",
      "artifacts/handoff.json",
      JSON.stringify(handoff, null, 2) + "\n",
      "Project summary",
    );
    state.artifacts = artifacts;
  }

  private emit(): void {
    if (!this.state) return;
    this.refreshDerived(this.state);
    const surface = buildJourneyA2UiSurface(this.state);
    this.options.onUpdate?.(this.state, surface);
  }

  private recordDecision(
    state: JourneyState,
    entry: {
      actor: "human" | "agent" | "system";
      summary: string;
      detail: string;
      reversible?: boolean;
      captureFiles?: boolean;
    },
  ): JourneyDecisionRecord {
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
        files: Object.keys(this.activeFiles),
      }),
      ...(entry.captureFiles && Object.keys(this.activeFiles).length > 0 ? { files: { ...this.activeFiles } } : {}),
      ...(state.activeCandidateId ? { activeCandidateId: state.activeCandidateId } : {}),
    };
    state.decisions = [record, ...state.decisions];
    return record;
  }

  private async waitCalmBeat(token: number): Promise<void> {
    const ms = this.options.stageBeatMs ?? 2400;
    if (ms <= 0) return;
    await new Promise<void>((resolveWait) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        if (this.beatWake === finish) this.beatWake = null;
        clearTimeout(timer);
        resolveWait();
      };
      const timer = setTimeout(() => {
        if (!this.state?.paused || this.runToken !== token) finish();
      }, ms);
      this.beatWake = finish;
    });
    // If paused, hold until resumed or advanced or cancelled.
    while (this.runToken === token && this.state?.paused) {
      await new Promise<void>((resolvePause) => {
        this.beatWake = resolvePause;
      });
    }
  }

  advance(): JourneyState {
    if (!this.state) throw new Error("No active journey.");
    this.state.paused = false;
    this.beatWake?.();
    this.beatWake = null;
    this.emit();
    return this.state;
  }

  setPaused(paused: boolean): JourneyState {
    if (!this.state) throw new Error("No active journey.");
    this.state.paused = paused;
    if (paused) {
      this.state.statusLine =
        this.state.stage === "shaping"
          ? "Paused — review the architecture and designs, or build when ready."
          : "Paused — review the plan, or continue when ready.";
    } else {
      this.state.statusLine =
        this.state.stage === "shaping"
          ? "Architecture and design directions are ready. Building starts next…"
          : "Goal understood and plan mapped. Moving to shaping next…";
      this.beatWake?.();
      this.beatWake = null;
    }
    this.emit();
    return this.state;
  }

  async stopApp(): Promise<void> {
    const proc = this.child;
    this.child = null;
    if (proc && !proc.killed) {
      proc.kill("SIGTERM");
      await new Promise<void>((resolveDone) => {
        const timer = setTimeout(() => {
          try {
            proc.kill("SIGKILL");
          } catch {
            // already exited
          }
          resolveDone();
        }, 1500);
        proc.once("exit", () => {
          clearTimeout(timer);
          resolveDone();
        });
      });
    }
    if (this.state) {
      this.state.app.status = "stopped";
      this.state.app.health = "unknown";
      this.state.app.url = "";
      this.state.app.port = 0;
    }
  }

  private async spawnAndVerify(
    appRoot: string,
  ): Promise<{ url: string; port: number; healthy: boolean; htmlOk: boolean }> {
    await this.stopApp();
    return new Promise((resolveStart, rejectStart) => {
      const child = spawn(process.execPath, ["server.mjs"], {
        cwd: appRoot,
        stdio: ["ignore", "pipe", "pipe"],
        env: { PATH: process.env.PATH ?? "" },
      });
      this.child = child;
      let stdout = "";
      let stderr = "";
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        child.kill("SIGTERM");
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
        if (this.child === child) this.child = null;
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          rejectStart(new Error(`Generated app exited early (code ${code ?? "signal"}): ${stderr.trim()}`));
        }
      });
    });
  }

  private failJourney(state: JourneyState, atStage: JourneyPathStepId, reason: string): void {
    state.stage = "failed";
    state.failedAtStage = atStage;
    state.error = reason;
    state.statusLine = reason;
    state.si.working = false;
    state.si.error = reason;
    state.si.liveActivity = "";
    this.recordDecision(state, {
      actor: "system",
      summary: `Stopped during ${atStage}`,
      detail: reason,
      reversible: false,
    });
    this.emit();
  }

  async start(prompt: string, opts: { waitForComplete?: boolean } = {}): Promise<JourneyState> {
    const cleanPrompt = prompt.replace(/\s+/g, " ").trim();
    if (!cleanPrompt) throw new Error("Prompt is required to start a journey.");

    const token = ++this.runToken;
    this.beatWake?.();
    this.beatWake = null;
    await this.stopApp();
    await this.acp?.stop();
    this.acp = null;
    this.pendingSteerNotes = [];
    this.activeFiles = {};

    const id = `j-${++this.seq}-${Date.now().toString(36)}`;
    const slug = slugifyPrompt(cleanPrompt);
    const dataDir = this.options.dataDir ?? resolveDataDir(this.options.env);
    const appRoot = resolve(join(dataDir, "journey-apps", `${slug}-${id}`));
    mkdirSync(appRoot, { recursive: true });
    this.appRoot = appRoot;
    this.boundary = createSandboxBoundary(appRoot, { origin: "journey.workspace" });
    const sandboxRootLabel = `.visualizer/journey-apps/${slug}`;
    const now = new Date().toISOString();

    const resolvedAgent = this.options.acpFactory ? null : resolveJourneyAcpAgent(this.options);
    const acpClient = this.options.acpFactory
      ? this.options.acpFactory(appRoot)
      : resolvedAgent
        ? new StdioJourneyAcpClient(resolvedAgent, appRoot, this.options.turnTimeoutMs ?? 120_000)
        : null;

    const nextState: JourneyState = {
      id,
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

    this.state = nextState;

    if (!acpClient) {
      this.failJourney(
        nextState,
        "understanding",
        "SI could not connect: no signed-in local harness (opencode, grok, claude, or gemini) was found on PATH.",
      );
      return nextState;
    }

    this.acp = acpClient;
    this.emit();

    const run = this.runPipeline(nextState, acpClient, appRoot, token);
    this.pipelineDone = run;
    if (opts.waitForComplete) {
      await run;
    }
    return nextState;
  }

  private async runPipeline(
    state: JourneyState,
    client: JourneyAcpClient,
    appRoot: string,
    token: number,
  ): Promise<void> {
    const alive = () => this.runToken === token && this.state === state;

    // --- CONNECT REAL ACP ---
    try {
      await client.start();
    } catch (error) {
      if (!alive()) return;
      const msg = error instanceof Error ? error.message : String(error);
      this.failJourney(state, "understanding", `SI could not connect (${client.label}): ${msg}`);
      return;
    }
    if (!alive()) return;

    state.si.connected = true;
    state.si.sessionId = client.sessionId;
    state.statusLine = "Understanding your goal and mapping a short path…";
    state.si.liveActivity = "Reading prompt…";
    this.emit();

    // --- STAGE 2: UNDERSTANDING (Real ACP Turn 1) ---
    let lastEmit = Date.now();
    const throttleEmit = (activity: string) => {
      state.si.liveActivity = activity;
      const now = Date.now();
      if (now - lastEmit > 600) {
        lastEmit = now;
        this.emit();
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
      this.failJourney(state, "understanding", `SI stopped while understanding your request: ${msg}`);
      return;
    }
    if (!alive()) return;

    const turn1 = extractJsonObject(turn1Text);
    const plan = normalizePlan(turn1?.plan);
    const goalSummary = typeof turn1?.goalSummary === "string" ? turn1.goalSummary.trim() : "";
    const title = typeof turn1?.title === "string" && turn1.title.trim() ? turn1.title.trim().slice(0, 60) : "";
    if (!turn1 || !goalSummary || plan.length === 0) {
      this.failJourney(
        state,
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
    this.recordDecision(state, {
      actor: "agent",
      summary: `Restated goal and planned "${state.title}"`,
      detail: `${state.plan.length} steps planned by ${client.label}.`,
      reversible: true,
    });
    this.emit();

    await this.waitCalmBeat(token);
    if (!alive()) return;

    // --- STAGE 3: SHAPING (Real ACP Turn 2) ---
    state.stage = "shaping";
    state.si.working = true;
    state.si.liveActivity = "Drafting architecture and user flow…";
    state.statusLine = "Shaping the system architecture, flow, and design options…";
    if (state.plan[0]) state.plan[0].status = "done";
    if (state.plan[1]) state.plan[1].status = "active";
    this.emit();

    const settledChoices = state.choices
      .filter((c) => c.resolvedChoice)
      .map((c) => `- ${c.prompt} => ${c.resolvedChoice}`)
      .join("\n");
    const steerBlock =
      this.pendingSteerNotes.length > 0 ? `\nUser steering notes:\n- ${this.pendingSteerNotes.join("\n- ")}` : "";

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
      this.failJourney(state, "shaping", `SI stopped while shaping the design: ${msg}`);
      return;
    }
    if (!alive()) return;

    const turn2 = extractJsonObject(turn2Text);
    const arch = normalizeSiArchitecture(turn2?.architecture, state.title, state.slug);
    const flow = normalizeFlow(turn2?.flowNodes, turn2?.flowEdges);
    const candidates = normalizeCandidates(turn2?.candidates);
    if (!turn2 || !arch) {
      this.failJourney(
        state,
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
    this.recordDecision(state, {
      actor: "agent",
      summary: `Shaped architecture (${arch.nodes.length} parts) and ${candidates.length} design option${candidates.length === 1 ? "" : "s"}`,
      detail: candidates.map((c) => c.name).join(" vs ") || arch.title,
      reversible: true,
    });
    this.emit();

    await this.waitCalmBeat(token);
    if (!alive()) return;

    // --- STAGE 4: BUILDING (Real ACP Turn 3) ---
    await this.runBuildTurn(state, client, appRoot, token);
  }

  private async runBuildTurn(
    state: JourneyState,
    client: JourneyAcpClient,
    appRoot: string,
    token: number,
    changeRequest?: string,
  ): Promise<void> {
    const alive = () => this.runToken === token && this.state === state;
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
    this.emit();

    const chosenDesign = state.candidates.find((c) => c.id === state.activeCandidateId);
    const settledChoices = state.choices
      .filter((c) => c.resolvedChoice)
      .map((c) => `- ${c.prompt}: ${c.resolvedChoice}`)
      .join("\n");
    const steerBlock =
      this.pendingSteerNotes.length > 0 ? `\nAdditional instructions:\n- ${this.pendingSteerNotes.join("\n- ")}` : "";

    const buildPrompt = isEdit
      ? `Update the running "${state.title}" application with this user change:
"${changeRequest}"

Keep all existing working features and apply the requested change cleanly.
Do NOT use any tools. Output BOTH complete updated files in exactly two fenced blocks:
\`\`\`js file=server.mjs
...complete working Node server...
\`\`\`
\`\`\`html file=public/index.html
...complete working responsive HTML/CSS/JS UI...
\`\`\`
Remember: server.mjs must use Node built-ins only (node:http, node:fs, node:path, node:url), listen on 127.0.0.1 port 0, print "READY http://127.0.0.1:<port>\\n" to stdout, serve GET /health -> 200 {"ok":true}, serve GET / -> public/index.html, and persist data to data.json.`
      : `Now build the complete, working local Node.js web application for "${state.title}".
Goal: ${state.goalSummary}
${chosenDesign ? `Chosen design direction: ${chosenDesign.name} — ${chosenDesign.tagline} (${chosenDesign.rationale})` : ""}
${settledChoices ? `User choices:\n${settledChoices}` : ""}${steerBlock}

Do NOT use any tools. Output ONLY two fenced code blocks and nothing else:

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
  4. Keep it well-crafted, purposeful, and concise (~160-240 lines).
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
        includeExistingFiles && isEdit && this.activeFiles["server.mjs"] && this.activeFiles["public/index.html"]
          ? `${buildPrompt}\n\nCurrent server.mjs:\n\`\`\`js\n${this.activeFiles["server.mjs"].slice(0, 6000)}\n\`\`\`\nCurrent public/index.html:\n\`\`\`html\n${this.activeFiles["public/index.html"].slice(0, 8000)}\n\`\`\``
          : buildPrompt;
      return activeClient.prompt(promptToSend, {
        onThought: () => {
          state.si.liveActivity = "Drafting server and interface code…";
          if (Date.now() - lastEmit > 700) {
            lastEmit = Date.now();
            this.emit();
          }
        },
        onChunk: (chunk, total) => {
          streamAccum += chunk;
          if (!sawServer && /file=server\.mjs|createServer/.test(streamAccum)) {
            sawServer = true;
            state.statusLine = "Writing the local server (server.mjs)…";
            state.si.liveActivity = `Writing server.mjs (${total} chars)…`;
            lastEmit = Date.now();
            this.emit();
            return;
          }
          if (!sawHtml && /file=public\/index\.html|<!doctype html/i.test(streamAccum)) {
            sawHtml = true;
            updateBuildStep("srv", { status: "written" });
            updateBuildStep("ui", { status: "writing" });
            state.statusLine = "Writing the interactive interface (public/index.html)…";
            state.si.liveActivity = `Writing public/index.html (${total} chars)…`;
            lastEmit = Date.now();
            this.emit();
            return;
          }
          if (Date.now() - lastEmit > 700) {
            lastEmit = Date.now();
            state.si.liveActivity = sawHtml
              ? `Writing public/index.html (${total} chars)…`
              : `Writing application code (${total} chars)…`;
            this.emit();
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
      const canReconnect = /exited unexpectedly|not connected/i.test(firstMsg);
      if (!canReconnect) {
        this.failJourney(state, "building", `SI stopped while building the app: ${firstMsg}`);
        return;
      }
      state.statusLine = `Reconnecting to ${activeClient.label} to finish building…`;
      state.si.liveActivity = "Reconnecting…";
      this.emit();
      try {
        await activeClient.stop();
        const freshAgent = this.options.acpFactory ? null : resolveJourneyAcpAgent(this.options);
        const freshClient = this.options.acpFactory
          ? this.options.acpFactory(appRoot)
          : freshAgent
            ? new StdioJourneyAcpClient(freshAgent, appRoot, this.options.turnTimeoutMs ?? 120_000)
            : null;
        if (!freshClient) throw new Error("No signed-in SI harness available to reconnect.");
        await freshClient.start();
        if (!alive()) {
          await freshClient.stop();
          return;
        }
        this.acp = freshClient;
        activeClient = freshClient;
        state.si.sessionId = freshClient.sessionId;
        streamAccum = "";
        sawServer = false;
        sawHtml = false;
        state.statusLine = `Building "${state.title}" in place…`;
        this.emit();
        buildText = await runPrompt(activeClient, true);
      } catch (retryErr) {
        if (!alive()) return;
        const msg = retryErr instanceof Error ? retryErr.message : String(retryErr);
        this.failJourney(state, "building", `SI stopped while building the app: ${msg}`);
        return;
      }
    }
    if (!alive()) return;

    state.si.turnsCompleted += 1;
    let extracted = extractFencedFiles(buildText);
    let serverCode = extracted["server.mjs"] ?? (isEdit ? this.activeFiles["server.mjs"] : undefined);
    let htmlCode = extracted["public/index.html"] ?? (isEdit ? this.activeFiles["public/index.html"] : undefined);

    if (!serverCode || !htmlCode) {
      this.failJourney(
        state,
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
      this.activeFiles = {
        "package.json": pkgJson,
        "server.mjs": srvContent,
        "public/index.html": htmlContent,
      };
      const pkgBytes = this.writeSafe("package.json", pkgJson);
      const srvBytes = this.writeSafe("server.mjs", srvContent);
      const htmlBytes = this.writeSafe("public/index.html", htmlContent);
      updateBuildStep("pkg", { status: "written", bytes: pkgBytes });
      updateBuildStep("srv", { status: "written", bytes: srvBytes });
      updateBuildStep("ui", { status: "written", bytes: htmlBytes });
      updateBuildStep("run", { status: "writing" });
      state.statusLine = "Starting the local app server and checking health…";
      state.si.liveActivity = "Starting server…";
      this.emit();
      return this.spawnAndVerify(appRoot);
    };

    let bootResult: { url: string; port: number; healthy: boolean; htmlOk: boolean } | null = null;
    try {
      bootResult = await writeAndBoot(serverCode, htmlCode);
    } catch (firstErr) {
      if (!alive()) return;
      const errMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
      state.statusLine = "Server hit a startup error — asking SI to fix it…";
      state.si.liveActivity = "Repairing startup error…";
      this.emit();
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
        this.failJourney(state, "building", `Generated app could not start: ${msg}`);
        return;
      }
    }

    if (!alive() || !bootResult) return;

    if (!bootResult.healthy || !bootResult.htmlOk) {
      updateBuildStep("run", { status: "failed" });
      this.failJourney(
        state,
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
    this.recordDecision(state, {
      actor: isEdit ? "human" : "agent",
      summary: isEdit ? `Applied change: "${changeRequest}"` : `Built and started "${state.title}"`,
      detail: `Running at ${bootResult.url} (produced by ${client.label})`,
      reversible: true,
      captureFiles: true,
    });
    this.emit();
  }

  resolveChoice(choiceId: string, value: string, by: "human" | "agent" = "human"): JourneyState {
    if (!this.state) throw new Error("No active journey.");
    const target = this.state.choices.find((c) => c.id === choiceId);
    if (!target) throw new Error(`Choice ${choiceId} not found.`);
    const option = target.options.find((o) => o.value === value);
    if (!option) throw new Error(`Invalid option ${value} for ${choiceId}.`);

    target.resolvedChoice = option.value;
    target.resolvedBy = by;
    target.resolvedAt = new Date().toISOString();
    this.state.revision += 1;
    this.recordDecision(this.state, {
      actor: by,
      summary: `Selected "${option.label}"`,
      detail: `${target.prompt} -> ${option.effect || option.label}`,
      reversible: true,
    });
    this.emit();
    return this.state;
  }

  async selectCandidate(candidateId: string): Promise<JourneyState> {
    if (!this.state) throw new Error("No active journey.");
    const candidate = this.state.candidates.find((c) => c.id === candidateId);
    if (!candidate) throw new Error(`Design option ${candidateId} not found.`);
    this.state.activeCandidateId = candidate.id;
    this.recordDecision(this.state, {
      actor: "human",
      summary: `Selected design: ${candidate.name}`,
      detail: candidate.rationale,
      reversible: true,
    });
    if (this.state.stage === "running" && this.acp && this.appRoot && !this.state.si.working) {
      await this.runBuildTurn(
        this.state,
        this.acp,
        this.appRoot,
        this.runToken,
        `Switch the visual design and layout of public/index.html to match "${candidate.name}": ${candidate.tagline}. ${candidate.rationale}`,
      );
      return this.state;
    }
    this.emit();
    return this.state;
  }

  async mutate(patch: { promptEdit?: string; architecture?: ArchifyLiteSpec }): Promise<JourneyState> {
    if (!this.state) throw new Error("No active journey.");
    const edit = patch.promptEdit?.trim();

    if (patch.architecture && validateArchifyLiteSpec(patch.architecture).ok) {
      this.state.architecture = patch.architecture;
      this.state.revision += 1;
      this.recordDecision(this.state, {
        actor: "human",
        summary: `Updated architecture (${patch.architecture.nodes.length} parts)`,
        detail: patch.architecture.title,
        reversible: true,
      });
      this.emit();
    }

    if (edit) {
      if (this.state.stage === "running" && this.acp && this.appRoot) {
        if (this.state.si.working) {
          throw new Error("SI is already applying an update. Wait a moment for it to finish.");
        }
        await this.runBuildTurn(this.state, this.acp, this.appRoot, this.runToken, edit);
      } else {
        this.pendingSteerNotes.push(edit);
        this.state.statusLine = `Noted your adjustment: "${edit}"`;
        this.recordDecision(this.state, {
          actor: "human",
          summary: `Added steering note`,
          detail: edit,
          reversible: true,
        });
        this.emit();
      }
    }

    return this.state;
  }

  async rewindToDecision(decisionId: string): Promise<JourneyState> {
    if (!this.state || !this.appRoot) throw new Error("No active journey.");
    const target = this.state.decisions.find((d) => d.id === decisionId);
    if (!target || !target.files) throw new Error(`No restorable file snapshot on ${decisionId}.`);

    this.activeFiles = { ...target.files };
    for (const [relPath, content] of Object.entries(this.activeFiles)) {
      this.writeSafe(relPath, content);
    }
    if (target.activeCandidateId) {
      this.state.activeCandidateId = target.activeCandidateId;
    }
    const booted = await this.spawnAndVerify(this.appRoot);
    this.state.revision += 1;
    this.state.stage = "running";
    this.state.app = {
      ...this.state.app,
      status: "running",
      url: booted.url,
      port: booted.port,
      health: booted.healthy ? "healthy" : "unhealthy",
      lastUpdatedAt: new Date().toISOString(),
    };
    this.state.statusLine = `Rewound "${this.state.title}" to version ${target.revision}.`;
    this.recordDecision(this.state, {
      actor: "human",
      summary: `Rewound to version ${target.revision}`,
      detail: `Restored files from ${target.id}`,
      reversible: true,
      captureFiles: true,
    });
    this.emit();
    return this.state;
  }

  requestFinish(input?: {
    title?: string;
    detail?: string;
    command?: string;
    scope?: "sandbox" | "outside";
  }): JourneyState {
    if (!this.state) throw new Error("No active journey.");
    const req: JourneyApprovalRequest = {
      id: `appr-${this.state.approvals.length + 1}`,
      title: input?.title?.trim() || `Export "${this.state.title}" outside the local sandbox`,
      detail:
        input?.detail?.trim() ||
        `Packages ${this.state.artifacts.length} real files from ${this.state.app.sandboxRootLabel} for handoff.`,
      command: input?.command?.trim() || `visualizer export --app ${this.state.slug}`,
      risk: "irreversible",
      scope: input?.scope ?? "outside",
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    this.state.approvals = [req, ...this.state.approvals];
    this.state.statusLine = "Ready to finish — confirm export when you are happy with the app.";
    this.emit();
    return this.state;
  }

  decideApproval(approvalId: string, allow: boolean): JourneyState {
    if (!this.state) throw new Error("No active journey.");
    const req = this.state.approvals.find((a) => a.id === approvalId);
    if (!req) throw new Error(`Approval ${approvalId} not found.`);
    req.status = allow ? "approved" : "declined";
    req.decidedAt = new Date().toISOString();
    this.state.revision += 1;
    if (allow) {
      this.state.finished = true;
      this.state.statusLine = `Finished "${this.state.title}" — export approved and artifacts saved.`;
    } else {
      this.state.statusLine = "Export declined — your app stays running locally.";
    }
    this.recordDecision(this.state, {
      actor: "human",
      summary: `${allow ? "Approved" : "Declined"}: ${req.title}`,
      detail: req.command,
      reversible: false,
    });
    this.emit();
    return this.state;
  }

  async act(input: {
    action: string;
    prompt?: string;
    choiceId?: string;
    value?: string;
    candidateId?: string;
    text?: string;
    decisionId?: string;
    approvalId?: string;
  }): Promise<JourneyState | null> {
    switch (input.action) {
      case "start":
        return this.start(input.prompt ?? "");
      case "advance":
        return this.advance();
      case "pause":
        return this.setPaused(true);
      case "resume":
        return this.setPaused(false);
      case "choose_option":
        return this.resolveChoice(input.choiceId ?? "", input.value ?? "", "agent");
      case "select_candidate":
        return this.selectCandidate(input.candidateId ?? "");
      case "change":
        return this.mutate({ promptEdit: input.text ?? "" });
      case "rewind":
        return this.rewindToDecision(input.decisionId ?? "");
      case "finish":
        return this.requestFinish();
      case "approve":
        return this.decideApproval(input.approvalId ?? this.state?.approvals[0]?.id ?? "", true);
      case "decline":
        return this.decideApproval(input.approvalId ?? this.state?.approvals[0]?.id ?? "", false);
      case "stop":
        await this.dispose();
        return null;
      default:
        throw new Error(`Unknown journey action: ${input.action}`);
    }
  }

  async dispose(): Promise<void> {
    this.runToken += 1;
    this.beatWake?.();
    this.beatWake = null;
    await this.stopApp();
    await this.acp?.stop();
    this.acp = null;
    this.state = null;
    this.boundary = null;
    this.appRoot = null;
    this.activeFiles = {};
  }
}
