import type { OpCall, Snapshot } from "@p10ns11y/sdk";
import type { ReactNode, RefObject } from "react";
import type { Project, ThemeChoice } from "@/lib/storage";
import type { Role } from "@/lib/media";

export type PanelMode = "none" | "questions" | "agent";
export type FeatureId = "board" | "history" | "runner" | "settings";

export type AppContext = {
  state: Snapshot;
  setState: React.Dispatch<React.SetStateAction<Snapshot>>;
  commit: (next: { state: Snapshot; error?: string }) => void;
  projects: Project[];
  openProject: (project: Project) => void;
  leaveProject: () => void;
  forgetProject: (project: Project) => void;
  theme: ThemeChoice;
  chooseTheme: (next: ThemeChoice) => void;
  panel: PanelMode;
  setPanel: React.Dispatch<React.SetStateAction<PanelMode>>;
  toggleRef: RefObject<HTMLButtonElement | null>;
  historyOn: boolean;
  openHistory: () => void;
  closeHistory: () => void;
  historyRef: RefObject<HTMLButtonElement | null>;
  harnessOpen: boolean;
  setHarnessOpen: (open: boolean) => void;
  role: Role;
  status: string;
  setStatus: (text: string) => void;
  undo: Snapshot | null;
  setUndo: (snap: Snapshot | null) => void;
  quietUndo: RefObject<boolean>;
  onBoard: (call: OpCall, kind: "op" | "confirm") => string;
  agentAsk: { sentence: string; answer: (yes: boolean) => void } | null;
  selection: string[];
  setSelection: (ids: string[]) => void;
  face: "board" | "code" | "preview";
  setFace: (face: "board" | "code" | "preview") => void;
  agentFull: boolean;
  setAgentFull: (full: boolean) => void;
  addOpen: boolean;
  setAddOpen: React.Dispatch<React.SetStateAction<boolean>>;
  voiceHoldRef: RefObject<((call: OpCall) => void) | null>;
  appearance: "light" | "dark";
};

export type FeatureDef = {
  id: FeatureId;
  order: number;
  matches?: (ctx: AppContext) => boolean;
  headerStart?: (ctx: AppContext) => ReactNode;
  headerEnd?: (ctx: AppContext) => ReactNode;
  render?: (ctx: AppContext) => ReactNode;
};

export const activeFeature = (features: readonly FeatureDef[], ctx: AppContext) =>
  features.find((f) => f.matches?.(ctx)) ?? features.find((f) => f.id === "board");
