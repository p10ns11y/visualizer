import { handoffOf, type Snapshot } from "@p10ns11y/sdk";
import type { FeatureDef } from "@/shell/registry";
import { RunnerPanel } from "./RunnerPanel";

export {
  RunnerPanel,
  agentSurfaces,
  endLine,
  runnerPhase,
  sessionSurface,
  type Phase,
  type RunnerSession,
} from "./RunnerPanel";
export {
  HarnessPicker,
  PULLS_URL,
  PromptBox,
  RunWorkspace,
  openHtml,
  type HarnessCard,
  type RunTurn,
} from "./RunWorkspace";
export { SurfaceView, type SurfaceAction, type SurfaceFlags } from "./SurfaceView";

export const boardImages = (snapshot: Snapshot) =>
  Object.values(snapshot.files)
    .filter((f) => f.mimeType !== "image/svg+xml")
    .map((f) => ({ mimeType: f.mimeType, data: f.dataURL.slice(f.dataURL.indexOf(",") + 1) }));

export const runnerFeature: FeatureDef = {
  id: "runner",
  order: 20,
  matches: (ctx) => !ctx.historyOn && !ctx.state.type && ctx.harnessOpen,
  render: (ctx) => (
    <div className="flex min-h-0 flex-1">
      <RunnerPanel
        handoff={handoffOf(ctx.state).json}
        images={boardImages(ctx.state)}
        prompt={ctx.state.text}
        full
        backLabel="Back to the start"
        deviceRole={ctx.role}
        onFull={() => ctx.setHarnessOpen(false)}
        onBoard={ctx.onBoard}
      />
    </div>
  ),
};
