import { startPhase, type HandoffExtras } from "@p10ns11y/sdk";
import { Fragment } from "react";
import { useBoardSlice } from "@/features/board";
import { useJourneySlice } from "@/features/journey";
import { useRunnerSlice } from "@/features/runner";
import { useSettingsSlice } from "@/features/settings";
import { useDeviceRole } from "@/lib/media";
import { AppShell } from "@/shell/AppShell";
import { ErrorBoundary } from "@/shell/ErrorBoundary";
import { activeFeature, type AppContext } from "@/shell/registry";
import { OverlayHost } from "@/ui";

function AppContent() {
  const role = useDeviceRole();
  const settings = useSettingsSlice();
  const runner = useRunnerSlice();
  const board = useBoardSlice();
  const journey = useJourneySlice(board);

  const ctx: AppContext = {
    state: board.state,
    commit: board.commit,
    commitDataModel: board.commitDataModel,
    projects: board.projects,
    openProject: board.openProject,
    onBoard: board.onBoard,
    role,
    appearance: settings.appearance,
    openHarness: runner.openHarness,
    renderAgent: (p) =>
      runner.renderPanel(
        board.state,
        role,
        board.onBoard,
        p,
        {
          system: board.diagramSpecs.system,
          elyx: board.elyxFile ? { file: board.elyxFile, ...(board.elyxRef ? { ref: board.elyxRef } : {}) } : undefined,
        } satisfies HandoffExtras,
        {
          dataModels: board.state.dataModels ?? {},
          onDataModel: board.commitDataModel,
        },
      ),
    elyx: board.elyxFile ? { file: board.elyxFile, ...(board.elyxRef ? { ref: board.elyxRef } : {}) } : undefined,
  };

  const features = [runner.feature, journey.feature, board.feature, settings.feature].sort((a, b) => a.order - b.order);
  const phase = startPhase(board.state);
  const active = activeFeature(features, ctx);

  return (
    <>
      <AppShell
        phase={phase}
        flow={board.state.flow}
        uiState={board.state.flow === "composing" ? phase : board.state.flow}
        headerStart={(active?.headerStart ?? board.feature.headerStart)?.(ctx)}
        headerCenter={(active?.headerCenter ?? board.feature.headerCenter)?.(ctx)}
        headerEnd={features
          .filter((f) => active?.id !== "journey" || f.id === "journey" || f.id === "settings")
          .map((f) => (f.headerEnd ? <Fragment key={f.id}>{f.headerEnd(ctx)}</Fragment> : null))}
      >
        {active?.render?.(ctx)}
      </AppShell>
      <OverlayHost />
    </>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
