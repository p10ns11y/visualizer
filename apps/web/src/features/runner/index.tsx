import { handoffOf, type HandoffExtras, type OpCall, type Snapshot } from "@p10ns11y/sdk";
import { useState } from "react";
import type { Role } from "@/lib/media";
import type { FeatureDef } from "@/shell/registry";
import { RunnerPanel } from "./RunnerPanel";

const boardImages = (s: Snapshot) =>
  Object.values(s.files)
    .filter((f) => f.mimeType !== "image/svg+xml")
    .map((f) => ({ mimeType: f.mimeType, data: f.dataURL.slice(f.dataURL.indexOf(",") + 1) }));

const panelFor = (
  s: Snapshot,
  role: Role,
  onBoard: (c: OpCall, k: "op" | "confirm") => string,
  p: { full: boolean; onFull: (v: boolean) => void; onClose?: () => void; backLabel?: string },
  extras?: HandoffExtras,
) => (
  <RunnerPanel
    handoff={handoffOf(s, extras).json}
    images={boardImages(s)}
    prompt={s.text}
    deviceRole={role}
    onBoard={onBoard}
    {...p}
  />
);

export function useRunnerSlice() {
  const [harnessOpen, setHarnessOpen] = useState(false);
  const feature: FeatureDef = {
    id: "runner",
    order: 20,
    matches: (ctx) => !ctx.state.type && harnessOpen,
    render: (ctx) => (
      <div className="flex min-h-0 flex-1">
        {panelFor(
          ctx.state,
          ctx.role,
          ctx.onBoard,
          {
            full: true,
            backLabel: "Back to the start",
            onFull: () => setHarnessOpen(false),
          },
          { system: ctx.state.diagramSpecs?.system },
        )}
      </div>
    ),
  };
  return { openHarness: () => setHarnessOpen(true), renderPanel: panelFor, feature };
}
