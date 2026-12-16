import type { Adapter, Mode, PromptImage } from "./adapter";
import { parseEvent, type AgUiEvent } from "./events";
import { isOpen, reduce, setMode, startSession, type Session } from "./session";

export type LogEntry = { level: "debug" | "info" | "warn"; msg: string; detail?: string };

export type RunnerOptions = { mode?: Mode; log?: (entry: LogEntry) => void };

export class Runner {
  #session: Session;
  #rejected = 0;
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
