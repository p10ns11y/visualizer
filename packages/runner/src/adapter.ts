export const MODES = ["supervised", "autoEdits", "full"] as const;
export type Mode = (typeof MODES)[number];

export type Capabilities = {
  readonly modes: readonly Mode[];
  readonly label: string;
};

export type Sink = (raw: unknown) => void;

// A picture from the board, base64 without the data: prefix.
export type PromptImage = { mimeType: string; data: string };

export interface Adapter {
  readonly capabilities: Capabilities;
  start(sink: Sink): Promise<void>;
  prompt(text: string, images?: readonly PromptImage[]): Promise<void>;
  answer(requestId: string, allow: boolean): void;
  stop(): Promise<void>;
  // True while another prompt can continue this process and sessionId.
  continues?(): boolean;
}
