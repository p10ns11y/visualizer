export const MODES = ["supervised", "autoEdits", "full"] as const;
export type Mode = (typeof MODES)[number];

export type Capabilities = {
  readonly modes: readonly Mode[];
  readonly label: string;
};

export type Sink = (raw: unknown) => void;

export interface Adapter {
  readonly capabilities: Capabilities;
  start(sink: Sink): Promise<void>;
  prompt(text: string): Promise<void>;
  answer(requestId: string, allow: boolean): void;
  stop(): Promise<void>;
}
