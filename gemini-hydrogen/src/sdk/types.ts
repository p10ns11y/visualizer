export const appTypes = ['website', 'webApp', 'saas', 'game', 'threejs', 'mobile'] as const;
export type AppType = (typeof appTypes)[number];

export type SheetKind = 'app' | 'system' | 'connections' | 'freehand';

export type SheetItemKind = 'box' | 'note' | 'arrow' | 'text' | 'stroke';

export interface SheetPoint {
  x: number;
  y: number;
}

export interface SheetItem {
  id: string;
  kind: SheetItemKind;
  label: string;
  at: SheetPoint;
  width?: number;
  height?: number;
  toId?: string;
  points?: SheetPoint[];
  linkedQuestionId?: QuestionId;
  gem?: string;
}

export interface Sheet {
  id: string;
  kind: SheetKind;
  title: string;
  items: SheetItem[];
}

export interface AttachmentMeta {
  id: string;
  name: string;
  type: string;
  size: number;
  status: 'attached' | 'lost';
}

export const questionIds = ['who', 'hold', 'reach'] as const;
export type QuestionId = (typeof questionIds)[number];

export interface QuestionOption {
  value: string;
  label: string;
  hint: string;
}

export interface QuestionDef {
  id: QuestionId;
  prompt: string;
  hint: string;
  linkedItemId?: string;
  options: readonly QuestionOption[];
}

export type ActorSource = 'human' | 'agent';

export interface DecisionRecord {
  card: string;
  choice: string;
  note: string;
  by: ActorSource;
  seq: number;
  confirmed: boolean;
}

export interface GapCard {
  id: string;
  title: string;
  description: string;
  questionId?: QuestionId;
  status: 'open' | 'settled';
  suggestedChoice?: string;
  suggestedNote?: string;
}

export type StartPhase = 'empty' | 'drafting' | 'picked' | 'refining';

export interface AssistOption {
  id: string;
  title: string;
  rationale: string;
  choiceValue: string;
}

export interface A2uiSurfaceNode {
  id: string;
  component: 'Text' | 'Button' | 'Card' | 'TextField' | 'Column';
  props: Record<string, unknown>;
}

export interface A2uiSurfacePayload {
  surfaceId: string;
  rootId: string;
  nodes: A2uiSurfaceNode[];
}

export interface AcpHarnessConfig {
  name: string;
  command: string;
  args: string[];
  reachable: boolean;
}

export interface VercelNodeStatus {
  nodeId: string;
  provider: 'vercel';
  state: 'READY' | 'BUILDING' | 'ERROR' | 'UNLINKED';
  url?: string;
  updatedAgo?: string;
}

export type FlowStateValue = 'composing' | 'reviewing' | 'handedOff';
export type AssistStateValue = 'idle' | 'asking' | 'options';
export type AcpStateValue = 'idle' | 'connecting' | 'sending' | 'sent' | 'failed';
export type AppViewMode = 'board' | 'code' | 'preview';

export interface VisualizerContext {
  model: string;
  themeOverride: 'system' | 'light' | 'dark';
  promptText: string;
  attachments: AttachmentMeta[];
  pickedType: AppType | null;
  rankedTypes: AppType[];
  answers: Partial<Record<QuestionId, string>>;
  words: Partial<Record<QuestionId, string>>;
  decisions: Record<string, DecisionRecord>;
  sheets: Sheet[];
  activeSheetId: string;
  appViewMode: AppViewMode;
  htmlOnCanvas: boolean;
  customPreviewHtml: string | null;
  focusedItemId: string | null;
  focusedQuestionId: QuestionId;
  seqCounter: number;
  lastActorMark: { by: ActorSource; at: number } | null;
  assistCardId: string | null;
  assistSurface: A2uiSurfacePayload | null;
  assistError: string | null;
  acpHarness: string;
  acpError: string | null;
  vercelStatuses: VercelNodeStatus[];
  log: Array<{ seq: number; event: string; by: ActorSource; detail: string }>;
}

export interface HandoffPayload {
  model: string;
  answers: Partial<Record<QuestionId, string>>;
  words?: Partial<Record<QuestionId, string>>;
  decisions?: Array<{
    card: string;
    choice: string;
    note: string;
    by: ActorSource;
    seq: number;
  }>;
  open: string[];
  design: {
    tokensVersion: string;
    theme: 'light' | 'dark' | 'system';
    palette: 'paper-teal-gems';
  };
  template: AppType | null;
  tools: string[];
  sheets?: Array<{
    id: string;
    kind: SheetKind;
    title: string;
    items: Array<{
      id: string;
      kind: SheetItemKind;
      label: string;
      at: SheetPoint;
      width?: number;
      height?: number;
      toId?: string;
    }>;
  }>;
}
