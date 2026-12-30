import type { DataModel, HandoffElyx, OpCall, Snapshot } from "@p10ns11y/sdk";
import type { ReactNode } from "react";
import type { Role } from "@/lib/media";
import type { Project } from "@/lib/storage";

export type FeatureId = "board" | "history" | "journey" | "runner" | "settings";
export type AgentSlot = (p: {
  full: boolean;
  onFull: (v: boolean) => void;
  onClose?: () => void;
  backLabel?: string;
}) => ReactNode;

export type AppContext = {
  state: Snapshot;
  commit: (next: { state: Snapshot; error?: string }) => void;
  commitDataModel: (surfaceId: string, next: DataModel) => void;
  projects: Project[];
  openProject: (project: Project) => void;
  onBoard: (call: OpCall, kind: "op" | "confirm") => string;
  role: Role;
  appearance: "light" | "dark";
  openHarness: () => void;
  renderAgent: AgentSlot;
  elyx?: HandoffElyx;
};

export type FeatureDef = {
  id: FeatureId;
  order: number;
  matches?: (ctx: AppContext) => boolean;
  headerStart?: (ctx: AppContext) => ReactNode;
  headerCenter?: (ctx: AppContext) => ReactNode;
  headerEnd?: (ctx: AppContext) => ReactNode;
  render?: (ctx: AppContext) => ReactNode;
};

export const activeFeature = (features: readonly FeatureDef[], ctx: AppContext) =>
  features.find((f) => f.matches?.(ctx)) ?? features.find((f) => f.id === "board");
