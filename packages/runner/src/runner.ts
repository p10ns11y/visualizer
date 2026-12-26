import { admitDataModelUpdate, admitSurface, admitSurfacePatch } from "@p10ns11y/sdk";
import type { Adapter, Mode, PromptImage } from "./adapter";
import { admitApproval, classify, decisionInput, humanDecision, noTieBreak, type TieBreak } from "./decision";
import { parseEvent, type AgUiEvent, type Decision } from "./events";
import { isOpen, reduce, startSession, type Message, type Session } from "./session";

export type RunTurn = {
  index: number;
  prompt: string;
  messages: Message[];
  surfaces: Session["surfaces"];
};

export type Thread = "open" | "closed" | "once";

export type LogEntry = { level: "debug" | "info" | "warn"; msg: string; detail?: string };

export type UiEdit = {
  ref: string;
  component: string;
  label?: string;
  key: string;
  previous: unknown;
  value: unknown;
  reason: string;
  source: string;
};

export const MAX_UI_EDITS = 50;

export function formatUiEdits(edits: readonly UiEdit[]): string {
  const lines = edits.map((edit) => {
    const name = edit.label || edit.component || edit.ref;
    const prev = JSON.stringify(edit.previous);
    const next = JSON.stringify(edit.value);
    return `- ${name} (${edit.key}): ${prev} -> ${next} (${edit.source}/${edit.reason})`;
  });
  return `[Human UI edits since last turn]\n${lines.join("\n")}`;
}

export type RunnerOptions = { mode?: Mode; log?: (entry: LogEntry) => void; tieBreak?: TieBreak };

export class Runner {
  #session: Session;
  #rejected = 0;
  #turns: RunTurn[] = [];
  #uiEdits: UiEdit[] = [];
  #prompt = "";
  #kept = 0;
  #idleEnded = false;
  #queued = 0;
  #tail: Promise<void> = Promise.resolve();
  readonly #adapter: Adapter;
  readonly #listeners = new Set<(event: AgUiEvent, session: Session) => void>();
  readonly #log: (entry: LogEntry) => void;
  readonly #tieBreak: TieBreak;

  constructor(adapter: Adapter, options: RunnerOptions = {}) {
    this.#adapter = adapter;
    this.#log = options.log ?? (() => {});
    this.#tieBreak = options.tieBreak ?? noTieBreak;
    this.#session = startSession(adapter.capabilities, options.mode);
  }

  get session(): Session {
    return this.#session;
  }

  get rejected(): number {
    return this.#rejected;
  }

  /** The prompt of the turn in progress, or of the last turn when it has not been archived yet. */
  get currentPrompt(): string {
    return this.#prompt;
  }

  get label(): string {
    return this.#adapter.capabilities.label;
  }

  get turns(): readonly RunTurn[] {
    return this.#turns;
  }

  get uiEdits(): readonly UiEdit[] {
    return this.#uiEdits;
  }

  recordUiEdits(edits: readonly UiEdit[]): number {
    if (edits.length === 0) return this.#uiEdits.length;
    const combined = [...this.#uiEdits, ...edits];
    this.#uiEdits = combined.length > MAX_UI_EDITS ? combined.slice(combined.length - MAX_UI_EDITS) : combined;
    this.#log({
      level: "info",
      msg: "ui.human_edit",
      detail: JSON.stringify({ count: edits.length, pending: this.#uiEdits.length }),
    });
    return this.#uiEdits.length;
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
    await this.settled();
  }

  noteRejection(detail: string): void {
    this.#rejected += 1;
    this.#log({ level: "warn", msg: "runner.rejected", detail });
  }

  settled(): Promise<void> {
    return this.#drain();
  }

  ingest(raw: unknown): void {
    if (this.#queued === 0 && !needsQueue(raw)) {
      this.#applyParsed(raw);
      return;
    }
    this.#queued += 1;
    this.#tail = this.#tail
      .then(() => this.#take(raw))
      .then(
        () => {
          this.#queued -= 1;
        },
        () => {
          this.#queued -= 1;
        },
      );
  }

  async prompt(text: string, images: readonly PromptImage[] = []): Promise<void> {
    this.#prompt = text;
    const pendingEdits = this.#uiEdits;
    this.#uiEdits = [];
    const payload = pendingEdits.length > 0 ? `${formatUiEdits(pendingEdits)}\n\n${text}` : text;
    await this.#adapter.prompt(payload, images);
    await this.settled();
  }

  answer(requestId: string, allow: boolean): boolean {
    const approval = this.#session.approvals.find((a) => a.requestId === requestId);
    if (approval?.state !== "pending") return false;
    const decision = humanDecision(allow);
    this.#logDecision(requestId, decision);
    this.#apply({ type: "APPROVAL_RESOLVED", requestId, outcome: allow ? "allowed" : "declined", decision });
    this.#adapter.answer(requestId, allow);
    return true;
  }

  mode(mode: Mode): boolean {
    return this.#session.mode === mode;
  }

  async stop(): Promise<void> {
    const wasOpen = isOpen(this.#session);
    await this.#adapter.stop();
    await this.settled();
    if (wasOpen && isOpen(this.#session)) this.#apply({ type: "RUN_FINISHED", runId: "stop", reason: "stopped" });
  }

  async #drain(): Promise<void> {
    let seen = this.#tail;
    do {
      seen = this.#tail;
      await seen;
    } while (seen !== this.#tail);
  }

  async #take(raw: unknown): Promise<void> {
    try {
      if (looksLikeApproval(raw)) {
        await this.#takeApproval(raw);
        return;
      }
      if (looksLikeSurface(raw)) {
        const admitted = await admitSurface(raw);
        if (!admitted.ok) {
          this.noteRejection(admitted.reason);
          return;
        }
        raw = admitted.value;
      } else if (looksLikeSurfacePatch(raw)) {
        const admitted = await admitSurfacePatch(raw);
        if (!admitted.ok) {
          this.noteRejection(admitted.reason);
          return;
        }
        raw = admitted.value;
      } else if (looksLikeDataModelUpdate(raw)) {
        const admitted = await admitDataModelUpdate(raw);
        if (!admitted.ok) {
          this.noteRejection(admitted.reason);
          return;
        }
        raw = admitted.value;
      }
      this.#applyParsed(raw);
    } catch (error) {
      this.noteRejection(error instanceof Error ? error.message : "Payload was rejected.");
    }
  }

  async #takeApproval(raw: unknown): Promise<void> {
    const admitted = await admitApproval(raw);
    if (!admitted.ok) {
      this.noteRejection(admitted.reason);
      return;
    }
    const request = admitted.request;
    if (!isOpen(this.#session) || this.#session.approvals.some((a) => a.requestId === request.requestId)) return;
    const decision = await classify(
      decisionInput(request, { agent: this.label, mode: this.#session.mode }),
      this.#tieBreak,
    );
    this.#logDecision(request.requestId, decision);
    this.#apply({ ...request, decision });
    const approval = this.#session.approvals.find((a) => a.requestId === request.requestId);
    if (approval?.by !== "mode") return;
    if (approval.state === "allowed") this.#adapter.answer(request.requestId, true);
    else if (approval.state === "declined") this.#adapter.answer(request.requestId, false);
  }

  #logDecision(requestId: string, decision: Decision): void {
    this.#log({
      level: "info",
      msg: "decision",
      detail: JSON.stringify({ requestId, verdict: decision.verdict, lane: decision.lane, reason: decision.reason }),
    });
  }

  #applyParsed(raw: unknown): void {
    const result = parseEvent(raw);
    if (!result.ok) {
      this.noteRejection(result.reason);
      return;
    }
    const event = result.event;
    if (event.type === "ACP_DEBUG") {
      this.#log({ level: "debug", msg: event.message });
      return;
    }
    if (event.type === "RUN_ERROR" && this.#session.status === "stopped") return;
    this.#apply(event);
  }

  #apply(event: AgUiEvent): void {
    this.#session = reduce(this.#session, event);
    for (const listener of this.#listeners) listener(event, this.#session);
  }
}

function looksLikeSurface(raw: unknown): boolean {
  return typeof raw === "object" && raw !== null && (raw as { type?: unknown }).type === "A2UI_SURFACE";
}

function looksLikeSurfacePatch(raw: unknown): boolean {
  return typeof raw === "object" && raw !== null && (raw as { type?: unknown }).type === "A2UI_SURFACE_PATCH";
}

function looksLikeDataModelUpdate(raw: unknown): boolean {
  return typeof raw === "object" && raw !== null && (raw as { type?: unknown }).type === "A2UI_DATA_MODEL_UPDATE";
}

function looksLikeApproval(raw: unknown): boolean {
  return typeof raw === "object" && raw !== null && (raw as { type?: unknown }).type === "APPROVAL_REQUEST";
}

function needsQueue(raw: unknown): boolean {
  return looksLikeSurface(raw) || looksLikeSurfacePatch(raw) || looksLikeDataModelUpdate(raw) || looksLikeApproval(raw);
}
