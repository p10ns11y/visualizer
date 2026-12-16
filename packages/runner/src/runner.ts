import type { Adapter, Mode, PromptImage } from "./adapter";
import { parseEvent, type AgUiEvent } from "./events";
import { isOpen, reduce, setMode, startSession, type Message, type Session } from "./session";

export type RunTurn = {
  index: number;
  prompt: string;
  messages: Message[];
  surfaces: Session["surfaces"];
};

export type Thread = "open" | "closed" | "once";

export type LogEntry = { level: "debug" | "info" | "warn"; msg: string; detail?: string };

export type RunnerOptions = { mode?: Mode; log?: (entry: LogEntry) => void };

export class Runner {
  #session: Session;
  #rejected = 0;
  #turns: RunTurn[] = [];
  #prompt = "";
  #kept = 0;
  #idleEnded = false;
  readonly #adapter: Adapter;
  readonly #listeners = new Set<(event: AgUiEvent, session: Session) => void>();
  readonly #log: (entry: LogEntry) => void;

  constructor(adapter: Adapter, options: RunnerOptions = {}) {
    this.#adapter = adapter;
    this.#log = options.log ?? (() => {});
    this.#session = startSession(adapter.capabilities, options.mode);
  }

  get session(): Session {
    return this.#session;
  }

  get rejected(): number {
    return this.#rejected;
  }

  get label(): string {
    return this.#adapter.capabilities.label;
  }

  get turns(): readonly RunTurn[] {
    return this.#turns;
  }

  continues(): boolean {
    if (this.#idleEnded) return false;
    return this.#adapter.continues?.() ?? false;
  }

  follow(): Thread {
    if (this.#idleEnded) return "closed";
    if (this.continues()) return "open";
    if (this.#session.errors.includes("session ended, start new")) return "closed";
    return "once";
  }

  noteIdle(): void {
    this.#idleEnded = true;
  }

  archive(): void {
    if (this.#session.messages.length === this.#kept && this.#session.surfaces.length === 0) return;
    this.#turns.push({
      index: this.#turns.length + 1,
      prompt: this.#prompt,
      messages: this.#session.messages.slice(this.#kept),
      surfaces: this.#session.surfaces,
    });
    this.#kept = this.#session.messages.length;
    this.#session = { ...this.#session, surfaces: [] };
  }

  subscribe(listener: (event: AgUiEvent, session: Session) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  async start(): Promise<void> {
    await this.#adapter.start((raw) => this.ingest(raw));
  }

  ingest(raw: unknown): void {
    const result = parseEvent(raw);
    if (!result.ok) {
      this.#rejected += 1;
      this.#log({ level: "warn", msg: "rejected agent event", detail: result.reason });
      return;
    }
    const event = result.event;
    if (event.type === "ACP_DEBUG") {
      this.#log({ level: "debug", msg: event.message });
      return;
    }
    const isNew = event.type === "APPROVAL_REQUEST" && !this.#session.approvals.some((a) => a.requestId === event.requestId);
    this.#apply(event);
    if (!isNew || event.type !== "APPROVAL_REQUEST") return;
    const approval = this.#session.approvals.find((a) => a.requestId === event.requestId);
    if (approval?.by === "mode" && approval.state === "allowed") this.#adapter.answer(event.requestId, true);
  }

  async prompt(text: string, images: readonly PromptImage[] = []): Promise<void> {
    this.#prompt = text;
    await this.#adapter.prompt(text, images);
  }

  answer(requestId: string, allow: boolean): boolean {
    const approval = this.#session.approvals.find((a) => a.requestId === requestId);
    if (approval?.state !== "pending") return false;
    this.#apply({ type: "APPROVAL_RESOLVED", requestId, outcome: allow ? "allowed" : "declined" });
    this.#adapter.answer(requestId, allow);
    return true;
  }

  mode(mode: Mode): boolean {
    const next = setMode(this.#session, mode);
    this.#session = next;
    return next.mode === mode;
  }

  async stop(): Promise<void> {
    const wasOpen = isOpen(this.#session);
    await this.#adapter.stop();
    if (wasOpen && isOpen(this.#session)) this.#apply({ type: "RUN_FINISHED", runId: "stop", reason: "stopped" });
  }

  #apply(event: AgUiEvent): void {
    this.#session = reduce(this.#session, event);
    for (const listener of this.#listeners) listener(event, this.#session);
  }
}
