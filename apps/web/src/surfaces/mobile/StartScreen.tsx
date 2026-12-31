import * as S from "@p10ns11y/sdk";
import { ArrowRightIcon } from "lucide-react";
import type { BoardState } from "@/features/board";
import { BoardDock } from "@/features/board/BoardDock";
import { OpenFolderButton } from "@/features/folder/OpenFolder";
import * as C from "@/features/board/catalog";
import { GemDust } from "@/features/board/Showcase";
import type { StartScreenFlow } from "@/flows/useStartScreenFlow";
import { useJourneyState } from "@/lib/journeyClient";
import { ago } from "@/lib/storage";
import { TypePickBar } from "@/surfaces/TypePickBar";
import * as UI from "@/ui";

const MOBILE_STAGE: Record<S.JourneyStage, string> = {
  idle: "Start",
  understanding: "Understanding",
  shaping: "Shaping",
  designing: "Design",
  building: "Building",
  running: "Running",
  failed: "Stopped",
};

export function MobileStartScreen({ board, flow }: { board: BoardState; flow: StartScreenFlow }) {
  const latest = flow.latestSession;
  const { journeys } = useJourneyState();
  const latestJourney = latest ? journeys[latest.id] : undefined;
  const gem = latest ? (C.TYPE_GEM[latest.type as S.AppType] ?? "pearl") : "pearl";
  const typeLabel = latestJourney
    ? MOBILE_STAGE[latestJourney.stage]
    : latest
      ? (S.TYPE_LABEL[latest.type as S.AppType] ?? latest.type)
      : "";

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      data-surface-profile="mobile"
      data-can-enter-workspace="false"
      data-can-start-new-session="false"
    >
      <main className="studio-start @container relative -mx-3 flex min-h-0 flex-1 flex-col items-center overflow-x-hidden overflow-y-auto px-3">
        <GemDust />
        <div className="studio-center relative z-10 flex w-full max-w-md flex-col items-center gap-2.5 sm:gap-4">
          <div className="grid gap-1 text-center">
            <h1 className="type-display text-2xl text-balance">
              {flow.awaitingPick ? "What are you making?" : "Current session"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {flow.awaitingPick
                ? "Pick the type that matches this idea."
                : "Pick up the latest session right where you left off."}
            </p>
          </div>
          <div data-slot="primary-content" className="flex w-full flex-col gap-3">
            {flow.awaitingPick ? null : latest ? (
              <UI.SurfaceCard
                gem={gem}
                className="gem-halo"
                eyebrow={`${latestJourney ? MOBILE_STAGE[latestJourney.stage] : latest.done ? "Done" : "In progress"} · ${ago(latest.updatedAt, Date.now())}`}
                title={latestJourney?.title || latest.title}
                description="Check agent progress, review decisions, and send quick tweaks from your phone."
                badge={
                  <UI.StatusPill gem={gem} dot>
                    {typeLabel}
                  </UI.StatusPill>
                }
              >
                <UI.Button
                  variant="outline"
                  className="group min-h-11 w-full justify-between rounded-xl px-4"
                  onClick={() => board.openProject(latest)}
                >
                  <span>Resume session</span>
                  <ArrowRightIcon className="transition-transform duration-200 ease-(--ease-gem) group-hover:translate-x-0.5" />
                </UI.Button>
              </UI.SurfaceCard>
            ) : (
              <UI.Empty className="w-full rounded-2xl border border-border bg-card">
                <UI.EmptyHeader>
                  <UI.EmptyTitle className="type-display text-lg">No active session yet</UI.EmptyTitle>
                  <UI.EmptyDescription>
                    Describe an idea below, open a project folder, or resume a desktop session here.
                  </UI.EmptyDescription>
                </UI.EmptyHeader>
                <UI.EmptyContent>
                  <OpenFolderButton onOpened={board.openFolderProject} className="min-h-11 rounded-xl px-4" />
                </UI.EmptyContent>
              </UI.Empty>
            )}
            <BoardDock board={board} studio onAdvance={flow.advanceIdea} />
          </div>
          {flow.awaitingPick ? <TypePickBar board={board} flow={flow} /> : null}
        </div>
      </main>
    </div>
  );
}
