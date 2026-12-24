import { createAcpTranslator, toolCallIdOf, type Permission } from "./acp-translate";
import type { Adapter, Capabilities, Sink } from "./adapter";

export class ReplayAdapter implements Adapter {
  readonly capabilities: Capabilities;
  readonly #script: unknown[];
  #sink: Sink = () => {};
  #cursor = 0;
  #busy = false;
  #finished = false;
  #waiting?: Permission;
  #declined = new Set<string>();
  readonly #translator = createAcpTranslator(() => "replay");

  constructor(
    script: unknown[],
    capabilities: Capabilities = { label: "Fixture", modes: ["supervised", "autoEdits", "full"] },
  ) {
    this.#script = script;
    this.capabilities = capabilities;
  }

  async start(sink: Sink): Promise<void> {
    this.#sink = sink;
  }

  async prompt(): Promise<void> {
    this.#finished = false;
    this.#emit(this.#translator.started());
    this.#advance();
  }

  answer(requestId: string, allow: boolean): void {
    if (this.#waiting?.requestId !== requestId) return;
    if (!allow) this.#declined.add(this.#waiting.toolCallId);
    this.#waiting = undefined;
    if (!this.#busy) this.#advance();
  }

  async stop(): Promise<void> {
    this.#cursor = this.#script.length;
    this.#waiting = undefined;
    if (this.#finished) return;
    this.#finished = true;
    this.#emit(this.#translator.finished("stopped"));
  }

  #advance(): void {
    this.#busy = true;
    while (!this.#waiting && this.#cursor < this.#script.length) {
      const message = this.#script[this.#cursor++];
      if (this.#skips(message)) continue;
      const { events, permission } = this.#translator.fromAgent(message);
      if (permission) this.#waiting = permission;
      this.#emit(events);
    }
    this.#busy = false;
    if (!this.#waiting && !this.#finished) {
      this.#finished = true;
      this.#emit(this.#translator.finished("done"));
    }
  }

  #skips(message: unknown): boolean {
    const toolCallId = toolCallIdOf(message);
    return toolCallId !== undefined && this.#declined.has(toolCallId);
  }

  #emit(events: unknown[]): void {
    for (const event of events) this.#sink(event);
  }
}
