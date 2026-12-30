import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { recordSessionUpdate } from "./acp-record";
import { createActor } from "xstate";
import { createAcpTranslator, type Permission } from "./acp-translate";
import { acpProcessMachine } from "./acpProcessMachine";
import type { Adapter, Capabilities, PromptImage, Sink } from "./adapter";

export type AcpAgent = { label: string; command: string; args: readonly string[] };

export type McpEnvVar = { name: string; value: string };

export type McpServer = {
  name: string;
  command: string;
  args: readonly string[];
  env: readonly McpEnvVar[];
};

/** Token counts an ACP agent reports at the end of a turn (`session/prompt` result `usage`). */
export type AcpUsage = { inputTokens: number; outputTokens: number; totalTokens: number };

export type AcpAdapterOptions = {
  setupTimeoutMs?: number;
  mcpServers?: readonly McpServer[];
  /** Called once per finished turn when the agent reports usage. */
  onUsage?: (usage: AcpUsage) => void;
};

function readUsage(result: unknown): AcpUsage | undefined {
  const usage = (result as { usage?: Record<string, unknown> } | undefined)?.usage;
  if (!usage || typeof usage !== "object") return undefined;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);
  const inputTokens = n(usage.inputTokens) + n(usage.cachedReadTokens) + n(usage.cachedWriteTokens);
  const outputTokens = n(usage.outputTokens);
  return { inputTokens, outputTokens, totalTokens: n(usage.totalTokens) || inputTokens + outputTokens };
}

export const ACP_AGENTS = {
  claude: { label: "Claude (ACP)", command: "npx", args: ["-y", "@agentclientprotocol/claude-agent-acp@0.114.0"] },
  grok: { label: "Grok Build", command: "grok", args: ["agent", "stdio"] },
  gemini: { label: "Gemini (ACP)", command: "npx", args: ["-y", "@google/gemini-cli@0.74.0", "--acp"] },
} as const satisfies Record<string, AcpAgent>;

export function spawnCommand(agent: Pick<AcpAgent, "command" | "args">): string {
  return [agent.command, ...agent.args].join(" ");
}

type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void };

const SETUP_TIMEOUT_MS = 30_000;

export const AUTH_REQUIRED = -32000;

export class AcpError extends Error {
  readonly code: number | undefined;

  constructor(message: string, code?: number) {
    super(message);
    this.code = code;
  }
}

const STOP_REASON: Record<string, "done" | "stopped"> = { cancelled: "stopped" };

function permissionResult(
  permission: Permission,
  allow: boolean,
): { outcome: { outcome: "selected"; optionId: string } | { outcome: "cancelled" } } {
  const optionId = allow ? permission.allowId : permission.rejectId;
  return { outcome: optionId ? { outcome: "selected", optionId } : { outcome: "cancelled" } };
}

export class AcpAdapter implements Adapter {
  readonly capabilities: Capabilities;
  readonly #agent: AcpAgent;
  readonly #cwd: string;
  readonly #translator = createAcpTranslator(() => this.#sessionId ?? "acp");
  readonly #calls = new Map<number, Pending>();
  readonly #permissions = new Map<string, Permission>();
  #child?: ChildProcessWithoutNullStreams;
  #sink: Sink = () => {};
  #sessionId?: string;
  #nextId = 1;
  #exited = false;
  #stopping = false;
  #dead = false;
  #takesImages = false;
  #signInMethods = 0;
  #loadSession = false;
  #generation = 0;
  readonly #setupTimeoutMs: number;
  readonly #mcpServers: readonly McpServer[];
  readonly #onUsage: ((usage: AcpUsage) => void) | undefined;
  #modes: string[] = [];
  readonly #process = createActor(acpProcessMachine).start();

  constructor(agent: AcpAgent, cwd: string, options: AcpAdapterOptions = {}) {
    this.#agent = agent;
    this.#cwd = cwd;
    this.#setupTimeoutMs = options.setupTimeoutMs ?? SETUP_TIMEOUT_MS;
    this.#mcpServers = options.mcpServers ?? [];
    this.#onUsage = options.onUsage;
    this.capabilities = { label: agent.label, modes: ["supervised", "autoEdits", "full"] };
  }

  continues(): boolean {
    if (this.#stopping || this.#dead) return false;
    if (this.#child && !this.#exited) return true;
    return this.#loadSession && typeof this.#sessionId === "string";
  }

  async start(sink: Sink): Promise<void> {
    this.#sink = sink;
    this.#process.send({ type: "SPAWN" });
    this.#openChild();
    try {
      await this.#handshake();
    } catch (error) {
      if (this.#process.getSnapshot().can({ type: "SPAWN_ERROR" })) this.#process.send({ type: "SPAWN_ERROR" });
      throw error;
    }
    const session = await this.#call(
      "session/new",
      { cwd: this.#cwd, mcpServers: this.#mcpServers },
      this.#setupTimeoutMs,
    ).catch((error: unknown) => {
      const message = `${this.#agent.label} did not start a session: ${error instanceof Error ? error.message : String(error)}`;
      if (this.#process.getSnapshot().can({ type: "SPAWN_ERROR" })) this.#process.send({ type: "SPAWN_ERROR" });
      this.#emit([{ type: "RUN_ERROR", message }]);
      throw new AcpError(message, error instanceof AcpError ? error.code : undefined);
    });
    const sessionId = (session as { sessionId?: unknown })?.sessionId;
    if (typeof sessionId !== "string") throw new Error(`${this.#agent.label} returned no session.`);
    this.#sessionId = sessionId;
    const modes = (session as { modes?: { availableModes?: { id?: unknown }[] } }).modes?.availableModes ?? [];
    this.#modes = modes.map((m) => m.id).filter((id): id is string => typeof id === "string");
    this.#process.send({ type: "READY", pid: this.#child?.pid });
  }

  /** The session modes the agent offered at `session/new` (for example `default`, `plan`, `auto`). */
  get modes(): readonly string[] {
    return this.#modes;
  }

  /** Switch the session mode when the agent offers it. Resolves false when it does not. */
  async setMode(modeId: string): Promise<boolean> {
    if (!this.#sessionId || !this.#modes.includes(modeId)) return false;
    try {
      await this.#call("session/set_mode", { sessionId: this.#sessionId, modeId }, this.#setupTimeoutMs);
      return true;
    } catch {
      return false;
    }
  }

  get checksSignIn(): boolean {
    return this.#signInMethods > 0;
  }

  async prompt(text: string, images: readonly PromptImage[] = []): Promise<void> {
    if (this.#stopping) return;
    if (!(await this.#ensure())) {
      if (this.#stopping) return;
      this.#dead = true;
      this.#emit([{ type: "RUN_ERROR", message: "session ended, start new" }]);
      this.#emit(this.#translator.finished("exited"));
      return;
    }
    if (this.#process.getSnapshot().can({ type: "SEND_PROMPT" })) this.#process.send({ type: "SEND_PROMPT" });
    this.#emit(this.#translator.started());
    try {
      const result = await this.#call("session/prompt", {
        sessionId: this.#sessionId,
        prompt: this.#blocks(text, images),
      });
      const usage = readUsage(result);
      if (usage) this.#onUsage?.(usage);
      const reason = (result as { stopReason?: unknown })?.stopReason;
      this.#emit(this.#translator.finished(typeof reason === "string" ? (STOP_REASON[reason] ?? "done") : "done"));
      if (this.#process.getSnapshot().matches("prompting")) this.#process.send({ type: "TURN_DONE" });
    } catch (error) {
      if (this.#process.getSnapshot().matches("prompting")) this.#process.send({ type: "TURN_DONE" });
      if (this.#stopping) return;
      this.#emit([{ type: "RUN_ERROR", message: error instanceof Error ? error.message : "prompt failed" }]);
      if (!this.#exited) this.#emit(this.#translator.finished("done"));
    }
  }

  // Pictures go as ACP image blocks when the agent says it reads them; otherwise the text says they were left out.
  #blocks(text: string, images: readonly PromptImage[]): unknown[] {
    if (images.length === 0) return [{ type: "text", text }];
    if (!this.#takesImages) {
      return [
        {
          type: "text",
          text: `${text}\n\n(${images.length} picture${images.length === 1 ? "" : "s"} on the board were not sent: this agent does not accept images.)`,
        },
      ];
    }
    return [
      { type: "text", text },
      ...images.map((image) => ({ type: "image", mimeType: image.mimeType, data: image.data })),
    ];
  }

  answer(requestId: string, allow: boolean): void {
    const permission = this.#permissions.get(requestId);
    if (!permission) return;
    this.#permissions.delete(requestId);
    this.#send({ jsonrpc: "2.0", id: permission.rpcId, result: permissionResult(permission, allow) });
  }

  async stop(): Promise<void> {
    if (this.#stopping) return;
    this.#stopping = true;
    if (this.#process.getSnapshot().can({ type: "KILL" })) this.#process.send({ type: "KILL" });
    if (this.#sessionId && !this.#exited) {
      this.#send({ jsonrpc: "2.0", method: "session/cancel", params: { sessionId: this.#sessionId } });
    }
    for (const requestId of Array.from(this.#permissions.keys())) this.answer(requestId, false);
    this.#child?.kill();
  }

  #onLine(line: string): void {
    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    if (typeof message !== "object" || message === null) return;
    recordSessionUpdate(message);
    const rpc = message as {
      id?: unknown;
      method?: unknown;
      result?: unknown;
      error?: { message?: string; code?: number };
    };
    if (typeof rpc.id === "number" && rpc.method === undefined) {
      const pending = this.#calls.get(rpc.id);
      if (!pending) return;
      this.#calls.delete(rpc.id);
      if (rpc.error) pending.reject(new AcpError(rpc.error.message ?? "ACP error", rpc.error.code));
      else pending.resolve(rpc.result);
      return;
    }
    const translated = this.#translator.fromAgent(message);
    const permission = translated.permission
      ? { ...translated.permission, requestId: this.#scopedRequestId(translated.permission.requestId) }
      : undefined;
    const events = translated.events.map((event) =>
      permission &&
      typeof event === "object" &&
      event !== null &&
      (event as { type?: unknown }).type === "APPROVAL_REQUEST"
        ? { ...(event as Record<string, unknown>), requestId: permission.requestId }
        : event,
    );
    if (permission) this.#permissions.set(permission.requestId, permission);
    else if (rpc.method !== undefined && rpc.id !== undefined) {
      this.#send({ jsonrpc: "2.0", id: rpc.id, error: { code: -32601, message: "Not supported by this client" } });
    }
    this.#emit(events);
  }

  #scopedRequestId(requestId: string): string {
    return `g${this.#generation}-${requestId}`;
  }

  #openChild(): void {
    this.#generation += 1;
    const child = spawn(this.#agent.command, [...this.#agent.args], {
      cwd: this.#cwd,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.#child = child;
    this.#exited = false;
    // Ignore async EPIPE/broken-pipe errors when writing to a child whose stdin just closed; exit is handled below.
    child.stdin.on("error", () => {});
    createInterface({ input: child.stdout }).on("line", (line) => this.#onLine(line));
    child.on("exit", () => this.#onExit());
    child.on("error", (error) => {
      this.#emit([{ type: "RUN_ERROR", message: `Could not start ${this.#agent.command}: ${error.message}` }]);
      this.#onExit();
    });
  }

  async #handshake(): Promise<void> {
    const init = await this.#call(
      "initialize",
      { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false } } },
      this.#setupTimeoutMs,
    );
    const facts = init as
      | {
          agentCapabilities?: { loadSession?: unknown; promptCapabilities?: { image?: unknown } };
          authMethods?: unknown;
        }
      | undefined;
    const caps = facts?.agentCapabilities;
    this.#takesImages = caps?.promptCapabilities?.image === true;
    this.#loadSession = caps?.loadSession === true;
    this.#signInMethods = Array.isArray(facts?.authMethods) ? facts.authMethods.length : 0;
  }

  async #ensure(): Promise<boolean> {
    if (this.#stopping || this.#dead) return false;
    if (this.#child && !this.#exited) return true;
    if (!this.#loadSession || !this.#sessionId) return false;
    try {
      this.#openChild();
      await this.#handshake();
      await this.#call(
        "session/load",
        { sessionId: this.#sessionId, cwd: this.#cwd, mcpServers: this.#mcpServers },
        this.#setupTimeoutMs,
      );
      return true;
    } catch {
      this.#child?.kill();
      this.#dead = true;
      return false;
    }
  }

  #onExit(): void {
    const unexpected = !this.#stopping;
    this.#exited = true;
    const reason = this.#sessionId
      ? `${this.#agent.label} exited.`
      : `${this.#agent.label} exited before the run started.`;
    for (const pending of this.#calls.values()) pending.reject(new Error(reason));
    this.#calls.clear();
    this.#permissions.clear();
    if (this.#child) this.#emit(this.#translator.finished(this.#stopping ? "stopped" : "exited"));
    this.#child = undefined;
    if (this.#stopping && this.#process.getSnapshot().matches("stopping")) this.#process.send({ type: "EXIT" });
    else if (unexpected && this.#process.getSnapshot().can({ type: "CRASH" })) this.#process.send({ type: "CRASH" });
    if (unexpected && !this.#loadSession && this.#sessionId) {
      this.#dead = true;
      this.#emit([{ type: "RUN_ERROR", message: "session ended, start new" }]);
    }
  }

  #call(method: string, params: unknown, timeoutMs?: number): Promise<unknown> {
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const timer =
        timeoutMs === undefined
          ? undefined
          : setTimeout(() => {
              this.#calls.delete(id);
              reject(new Error(`${this.#agent.label} did not answer ${method} within ${timeoutMs / 1000} s`));
            }, timeoutMs);
      const settle =
        <T>(fn: (value: T) => void) =>
        (value: T) => {
          clearTimeout(timer);
          fn(value);
        };
      this.#calls.set(id, { resolve: settle(resolve), reject: settle(reject) });
      this.#send({ jsonrpc: "2.0", id, method, params });
    });
  }

  #send(message: unknown): void {
    const stdin = this.#child?.stdin;
    if (!stdin || stdin.destroyed || !stdin.writable) return;
    stdin.write(`${JSON.stringify(message)}\n`, () => {});
  }

  #emit(events: unknown[]): void {
    for (const event of events) this.#sink(event);
  }
}

export type SignIn = "signed-in" | "signed-out" | "unknown";

export async function checkSignIn(agent: AcpAgent, timeoutMs = 10_000): Promise<SignIn> {
  const cwd = mkdtempSync(join(tmpdir(), "visualizer-sign-in-"));
  const adapter = new AcpAdapter(agent, cwd, { setupTimeoutMs: timeoutMs });
  try {
    await adapter.start(() => {});
    return adapter.checksSignIn ? "signed-in" : "unknown";
  } catch (error) {
    return error instanceof AcpError && error.code === AUTH_REQUIRED ? "signed-out" : "unknown";
  } finally {
    await adapter.stop();
    rmSync(cwd, { recursive: true, force: true });
  }
}
