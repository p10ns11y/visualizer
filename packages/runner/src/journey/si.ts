// [SPIKE][journey] The journey's own SI session over ACP. One harness process per journey, started in the
// journey folder with the visualizer MCP server attached, kept for the whole journey so it remembers the plan
// when it reviews a build or answers a question later. Turns are serialized; each has a deadline so a slow
// or stuck harness fails that step with its reason; there is no template fallback.
// Thinking turns may read and call read-only MCP tools. Writing turns (build, fix, change) may also edit files
// inside the journey folder and run `node --test` there; nothing else. The runner checks every file afterwards.
import type { JourneySiState, JourneySiTurn } from "@p10ns11y/sdk";
import { realpathSync } from "node:fs";
import { AcpAdapter, type AcpAgent, type AcpUsage, type McpServer } from "../acp";
import type { Adapter } from "../adapter";

export type JourneyAdapter = Adapter & {
  setMode?(modeId: string): Promise<boolean>;
  readonly modes?: readonly string[];
};

/** Builds the harness for one journey. `undefined` when the named agent is unknown. */
export type JourneyAgentFactory = (
  cwd: string,
  onUsage: (usage: AcpUsage) => void,
) => { adapter: JourneyAdapter; label: string; mcp: string[] } | undefined;

export type JourneyPermission = { title: string; kind: string; allow: boolean; reason: string };

export type JourneySiOptions = {
  setupTimeoutMs?: number;
  onChange?: () => void;
  onPermission?: (p: JourneyPermission) => void;
};

// MCP tools that change nothing. The journey's own SI may never start or act on a journey through MCP.
const READ_ONLY_TOOLS = /\b(journey_state|handoff|route_decision|stage_layout|stage_catalog)\b/;
// The one command a writing turn may run: the app's own tests, with nothing chained after them.
const TEST_COMMAND = /^`?node --test(?: [\w./*-]+)*`?$/;
const ABSOLUTE = /(?:^|[\s`'"(])(\/[^\s`'")]+)/g;

type Live = { text: string; tools: string[]; tokens: AcpUsage | undefined; error: string | undefined };

export class JourneySiSession {
  state: JourneySiState = "off";
  reason: string | undefined;
  label = "";
  mcp: string[] = [];
  readonly turns: JourneySiTurn[] = [];
  readonly tokens = { input: 0, output: 0, total: 0 };
  private adapter: JourneyAdapter | undefined;
  private live: Live | undefined;
  private chain: Promise<unknown> = Promise.resolve();
  private writing = false;
  private readonly roots: string[];

  constructor(
    private readonly factory: JourneyAgentFactory,
    private readonly cwd: string,
    private readonly options: JourneySiOptions = {},
  ) {
    const real = (() => {
      try {
        return realpathSync(cwd);
      } catch {
        return cwd;
      }
    })();
    this.roots = [...new Set([cwd, real])].map((r) => (r.endsWith("/") ? r : `${r}/`));
  }

  /**
   * Writing turns let SI edit files in the journey folder (ACP mode `acceptEdits` where offered); thinking
   * turns go back to `default`, where every change has to ask and is refused.
   */
  async setWriting(on: boolean) {
    this.writing = on;
    const adapter = this.adapter;
    if (!adapter?.modes) return;
    const mode = on ? "acceptEdits" : "default";
    if (adapter.modes.includes(mode)) await adapter.setMode?.(mode);
  }

  /** Every absolute path named in a permission title must sit inside the journey folder. */
  private inside(title: string): boolean {
    for (const m of title.matchAll(ABSOLUTE)) {
      const path = m[1] ?? "";
      if (path.includes("/../") || !this.roots.some((r) => path.startsWith(r))) return false;
    }
    return !/(^|[\s/])\.\.(\/|$)/.test(title);
  }

  private permit(kind: string, title: string): { allow: boolean; reason: string } {
    if (kind === "read" || READ_ONLY_TOOLS.test(title))
      return { allow: true, reason: "Rule: SI may read and call read-only tools." };
    if (this.writing && kind === "edit" && this.inside(title))
      return { allow: true, reason: "Rule: while writing the app, SI may edit files inside the journey folder." };
    if (this.writing && kind === "command" && TEST_COMMAND.test(title.trim()))
      return { allow: true, reason: "Rule: while writing the app, SI may run the app's own tests." };
    return {
      allow: false,
      reason: this.writing
        ? "Rule: only edits inside the journey folder and node --test are allowed; the runner starts the app."
        : "Rule: this turn is for thinking; changes happen in the build.",
    };
  }

  private changed() {
    this.options.onChange?.();
  }

  /** Start the harness. Resolves false, with `reason` set, when it cannot be reached or is not signed in. */
  async connect(): Promise<boolean> {
    const built = this.factory(this.cwd, (usage) => {
      if (this.live) this.live.tokens = usage;
      this.tokens.input += usage.inputTokens;
      this.tokens.output += usage.outputTokens;
      this.tokens.total += usage.totalTokens;
    });
    if (!built) {
      this.state = "unavailable";
      this.reason = "No ACP harness is configured for the journey.";
      this.changed();
      return false;
    }
    this.adapter = built.adapter;
    this.label = built.label;
    this.mcp = built.mcp;
    this.state = "connecting";
    this.changed();
    const deadline = this.options.setupTimeoutMs ?? 90_000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        built.adapter.start((event) => this.onEvent(event)),
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`${built.label} did not start a session within ${deadline / 1000} s.`)),
            deadline,
          );
        }),
      ]);
      // Ask before any change, so every write or command in a thinking turn comes through onEvent and is refused.
      if (built.adapter.modes?.includes("default")) await built.adapter.setMode?.("default");
      this.state = "ready";
      this.changed();
      return true;
    } catch (error) {
      this.state = "unavailable";
      this.reason = error instanceof Error ? error.message : String(error);
      await built.adapter.stop().catch(() => undefined);
      this.adapter = undefined;
      this.changed();
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  get ready(): boolean {
    return Boolean(this.adapter) && (this.state === "ready" || this.state === "busy");
  }

  private onEvent(raw: unknown) {
    const event = raw as { type?: string; delta?: unknown; title?: unknown; message?: unknown } & Record<
      string,
      unknown
    >;
    const live = this.live;
    switch (event.type) {
      case "TEXT_MESSAGE_CONTENT":
        if (live && typeof event.delta === "string") live.text += event.delta;
        return;
      case "TOOL_CALL_START":
        if (live && typeof event.title === "string") live.tools.push(event.title.slice(0, 80));
        return;
      case "RUN_ERROR":
        if (live && typeof event.message === "string") live.error = event.message;
        if (event.message === "session ended, start new") {
          this.state = "ended";
          this.reason = "The SI session ended.";
          this.changed();
        }
        return;
      case "APPROVAL_REQUEST": {
        const requestId = typeof event.requestId === "string" ? event.requestId : "";
        const title = typeof event.title === "string" ? event.title : "";
        const kind = typeof event.kind === "string" ? event.kind : "write";
        const { allow, reason } = this.permit(kind, title);
        this.adapter?.answer(requestId, allow);
        this.options.onPermission?.({ title, kind, allow, reason });
        return;
      }
      default:
    }
  }

  /**
   * One SI turn. Waits for earlier turns, then sends the prompt. Resolves by the deadline either way;
   * a reply that comes later is still recorded on its turn but no step waits for it.
   */
  turn(step: JourneySiTurn["step"], ask: string, timeoutMs = 120_000): Promise<JourneySiTurn> {
    const queuedAt = Date.now();
    const id = `t${this.turns.length + 1}`;
    const row: JourneySiTurn = {
      id,
      at: queuedAt,
      step,
      ask: ask.slice(0, 600),
      reply: "",
      ok: false,
      ms: 0,
      tokens: 0,
      tools: [],
    };
    this.turns.push(row);
    this.changed();
    let settle: (turn: JourneySiTurn) => void = () => undefined;
    const answered = new Promise<JourneySiTurn>((resolve) => (settle = resolve));
    const timer = setTimeout(() => {
      if (row.ok || row.error) return;
      row.error = `SI did not answer within ${Math.round(timeoutMs / 1000)} s.`;
      row.ms = Date.now() - queuedAt;
      this.changed();
      settle({ ...row });
    }, timeoutMs);
    const work = async () => {
      // Timed out while an earlier turn held the session: nobody waits for it, so it is never sent.
      if (row.error) return;
      const adapter = this.adapter;
      if (!adapter || !this.ready) {
        row.error = this.reason ?? "SI is not connected.";
        return;
      }
      this.live = { text: "", tools: [], tokens: undefined, error: undefined };
      this.state = "busy";
      this.changed();
      const started = Date.now();
      await adapter.prompt(ask);
      const live = this.live;
      this.live = undefined;
      row.reply = live.text.trim().slice(0, 8000);
      row.tools = live.tools.slice(0, 12);
      row.tokens = live.tokens?.totalTokens ?? 0;
      row.ms = Date.now() - started;
      if (live.error && !row.reply) row.error = live.error;
      else if (!row.reply) row.error = "SI replied with nothing.";
      // A turn that already timed out keeps its late reply for the record but stays failed for its step.
      if (!row.error) row.ok = true;
      if (this.state === "busy") this.state = "ready";
    };
    const run = this.chain.then(work, work).then(
      () => undefined,
      (error: unknown) => {
        row.error = error instanceof Error ? error.message : String(error);
        if (this.state === "busy") this.state = "ready";
      },
    );
    this.chain = run;
    void run.then(() => {
      clearTimeout(timer);
      this.changed();
      settle({ ...row });
    });
    return answered;
  }

  async stop() {
    const adapter = this.adapter;
    this.adapter = undefined;
    if (this.state !== "unavailable" && this.state !== "off") this.state = "ended";
    await adapter?.stop().catch(() => undefined);
  }
}

export type JourneySiChoice = { factory?: JourneyAgentFactory; off?: string };

/**
 * Which harness the journey uses: `VISUALIZER_JOURNEY_SI` names an ACP agent (`claude`, `grok`, `gemini`)
 * or `off`. Unset means `claude`, except under CI, where it means off so no run ever spends.
 */
export function journeySiFromEnv(
  env: Record<string, string | undefined>,
  agents: Record<string, AcpAgent>,
  mcpServers: readonly McpServer[] = [],
): JourneySiChoice {
  const raw = (env.VISUALIZER_JOURNEY_SI ?? (env.CI ? "off" : "claude")).trim().toLowerCase();
  if (raw === "off" || raw === "") return { off: "VISUALIZER_JOURNEY_SI=off" };
  const agent = agents[raw];
  if (!agent) return { off: `VISUALIZER_JOURNEY_SI=${raw} names no ACP agent (${Object.keys(agents).join(", ")})` };
  return {
    factory: (cwd, onUsage) => ({
      adapter: new AcpAdapter(agent, cwd, { mcpServers, onUsage, setupTimeoutMs: 90_000 }),
      label: agent.label.replace(/\s*\(ACP\)$/, ""),
      mcp: mcpServers.map((m) => m.name),
    }),
  };
}
