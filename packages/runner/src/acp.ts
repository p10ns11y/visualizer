import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import { createAcpTranslator, type Permission } from "./acp-translate";
import type { Adapter, Capabilities, PromptImage, Sink } from "./adapter";

export type AcpAgent = { label: string; command: string; args: readonly string[] };

export const ACP_AGENTS = {
  claude: { label: "Claude (ACP)", command: "npx", args: ["-y", "@agentclientprotocol/claude-agent-acp@0.114.0"] },
  grok: { label: "Grok Build", command: "grok", args: ["agent", "stdio"] },
  gemini: { label: "Gemini (ACP)", command: "npx", args: ["-y", "@google/gemini-cli@0.74.0", "--acp"] },
} as const satisfies Record<string, AcpAgent>;

type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void };

const SETUP_TIMEOUT_MS = 30_000;

const STOP_REASON: Record<string, "done" | "stopped"> = { cancelled: "stopped" };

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
  #takesImages = false;
  readonly #setupTimeoutMs: number;

  constructor(agent: AcpAgent, cwd: string, options: { setupTimeoutMs?: number } = {}) {
    this.#agent = agent;
    this.#cwd = cwd;
    this.#setupTimeoutMs = options.setupTimeoutMs ?? SETUP_TIMEOUT_MS;
    this.capabilities = { label: agent.label, modes: ["supervised", "autoEdits", "full"] };
  }

  async start(sink: Sink): Promise<void> {
    this.#sink = sink;
    const child = spawn(this.#agent.command, [...this.#agent.args], { cwd: this.#cwd, stdio: ["pipe", "pipe", "pipe"] });
    this.#child = child;
    // Ignore async EPIPE/broken-pipe errors when writing to a child whose stdin just closed; exit is handled below.
    child.stdin.on("error", () => {});
    createInterface({ input: child.stdout }).on("line", (line) => this.#onLine(line));
    child.on("exit", () => this.#onExit());
    child.on("error", (error) => {
      this.#emit([{ type: "RUN_ERROR", message: `Could not start ${this.#agent.command}: ${error.message}` }]);
      this.#onExit();
    });
    const init = await this.#call("initialize", { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false } } }, this.#setupTimeoutMs);
    this.#takesImages = (init as { agentCapabilities?: { promptCapabilities?: { image?: unknown } } })?.agentCapabilities?.promptCapabilities?.image === true;
    const session = await this.#call("session/new", { cwd: this.#cwd, mcpServers: [] }, this.#setupTimeoutMs).catch((error: unknown) => {
      const message = `${this.#agent.label} did not start a session: ${error instanceof Error ? error.message : String(error)}`;
      this.#emit([{ type: "RUN_ERROR", message }]);
      throw new Error(message);
    });
    const sessionId = (session as { sessionId?: unknown })?.sessionId;
    if (typeof sessionId !== "string") throw new Error("ACP agent returned no sessionId");
    this.#sessionId = sessionId;
  }

  async prompt(text: string, images: readonly PromptImage[] = []): Promise<void> {
    this.#emit(this.#translator.started());
    try {
      const result = await this.#call("session/prompt", { sessionId: this.#sessionId, prompt: this.#blocks(text, images) });
      const reason = (result as { stopReason?: unknown })?.stopReason;
      this.#emit(this.#translator.finished(typeof reason === "string" ? (STOP_REASON[reason] ?? "done") : "done"));
    } catch (error) {
      if (this.#stopping) return;
      this.#emit([{ type: "RUN_ERROR", message: error instanceof Error ? error.message : "prompt failed" }]);
      if (!this.#exited) this.#emit(this.#translator.finished("done"));
    }
  }

  // Pictures go as ACP image blocks when the agent says it reads them; otherwise the text says they were left out.
  #blocks(text: string, images: readonly PromptImage[]): unknown[] {
    if (images.length === 0) return [{ type: "text", text }];
    if (!this.#takesImages) {
      return [{ type: "text", text: `${text}\n\n(${images.length} picture${images.length === 1 ? "" : "s"} on the board were not sent: this agent does not accept images.)` }];
    }
    return [{ type: "text", text }, ...images.map((image) => ({ type: "image", mimeType: image.mimeType, data: image.data }))];
  }

  answer(requestId: string, allow: boolean): void {
    const permission = this.#permissions.get(requestId);
    if (!permission) return;
    this.#permissions.delete(requestId);
    const optionId = allow ? permission.allowId : permission.rejectId;
    const outcome = optionId ? { outcome: "selected", optionId } : { outcome: "cancelled" };
    this.#send({ jsonrpc: "2.0", id: permission.rpcId, result: { outcome } });
  }

  async stop(): Promise<void> {
    if (this.#stopping) return;
    this.#stopping = true;
    if (this.#sessionId && !this.#exited) {
      this.#send({ jsonrpc: "2.0", method: "session/cancel", params: { sessionId: this.#sessionId } });
    }
    for (const requestId of [...this.#permissions.keys()]) this.answer(requestId, false);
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
    const rpc = message as { id?: unknown; method?: unknown; result?: unknown; error?: { message?: string } };
    if (typeof rpc.id === "number" && rpc.method === undefined) {
      const pending = this.#calls.get(rpc.id);
      if (!pending) return;
      this.#calls.delete(rpc.id);
      if (rpc.error) pending.reject(new Error(rpc.error.message ?? "ACP error"));
      else pending.resolve(rpc.result);
      return;
    }
    const { events, permission } = this.#translator.fromAgent(message);
    if (permission) this.#permissions.set(permission.requestId, permission);
    else if (rpc.method !== undefined && rpc.id !== undefined) {
      this.#send({ jsonrpc: "2.0", id: rpc.id, error: { code: -32601, message: "Not supported by this client" } });
    }
    this.#emit(events);
  }

  #onExit(): void {
    this.#exited = true;
    for (const pending of this.#calls.values()) pending.reject(new Error("agent exited"));
    this.#calls.clear();
    this.#permissions.clear();
    if (this.#child) this.#emit(this.#translator.finished(this.#stopping ? "stopped" : "exited"));
    this.#child = undefined;
  }

  #call(method: string, params: unknown, timeoutMs?: number): Promise<unknown> {
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const timer =
        timeoutMs === undefined
          ? undefined
          : setTimeout(() => {
              this.#calls.delete(id);
              reject(new Error(`${this.#agent.command} did not answer ${method} within ${timeoutMs / 1000} s`));
            }, timeoutMs);
      const settle = <T,>(fn: (value: T) => void) => (value: T) => {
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
