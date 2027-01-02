import type { ArchifyLiteSpec } from "./archify-lite";
import type { AppType, QuestionId } from "./catalog";
import type { FolderSource } from "./folder-source";

export type Actor = "human" | "agent" | "predicted";

export type Flow = "composing" | "reviewing" | "handedOff";

export type Assist = "idle" | "asking" | "options";

export type Acp = "idle" | "connecting" | "sending" | "sent" | "failed";

export type Phase = "empty" | "drafting" | "picked" | "refining";

export type Attachment = {
  name: string;
  type: string;
  size: number;
  lost: boolean;
};

export type Decision = {
  card: string;
  choice: string;
  note?: string;
  by: Actor;
  seq: number;
};

export type Suggestion = {
  choice: string;
  by: "agent";
};

export type SheetItem = {
  id: string;
  sheet: string;
  kind: "note" | "text" | "shape" | "arrow" | "stroke" | "frame" | "image";
  shape?: "rectangle" | "diamond" | "ellipse";
  text?: string;
  // The screen (frame) this item sits in.
  frame?: string;
  // For an image: the id of its file in `files`.
  file?: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
};

export type FreehandSheet = {
  id: string;
  title: string;
};

export type Snapshot = {
  version: 1;
  text: string;
  attachments: Attachment[];
  type?: AppType;
  answers: Partial<Record<QuestionId, { choice: string; by: Actor }>>;
  words: Partial<Record<QuestionId, string>>;
  decisions: Decision[];
  suggestions: Record<string, Suggestion>;
  items: SheetItem[];
  activeSheet: string;
  freehand: FreehandSheet[];
  model: string;
  flow: Flow;
  assist: Assist;
  acp: Acp;
  log: { event: string; seq: number }[];
  seq: number;
  revision: number;
  exampleKey?: string;
  // Pictures placed on the canvas, by file id, as data URLs.
  files: Record<string, BoardFile>;
  diagramSpecs?: Record<string, ArchifyLiteSpec>;
  dataModels?: Record<string, Record<string, unknown>>;
  // Set when the board came from Open folder (#203). Basename and relative facts only, never a host path.
  folder?: FolderSource;
  predicted?: string[];
};

export type BoardFile = { mimeType: string; dataURL: string };

export function emptySnapshot(): Snapshot {
  return {
    version: 1,
    text: "",
    attachments: [],
    answers: {},
    words: {},
    decisions: [],
    suggestions: {},
    items: [],
    activeSheet: "app",
    freehand: [],
    model: "unset",
    flow: "composing",
    assist: "idle",
    acp: "idle",
    log: [],
    seq: 0,
    revision: 0,
    files: {},
  };
}
