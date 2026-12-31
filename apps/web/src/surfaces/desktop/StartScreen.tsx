import * as S from "@p10ns11y/sdk";
import { ArrowRightIcon, FolderOpenIcon, XIcon } from "lucide-react";
import { useState } from "react";
import type { BoardState } from "@/features/board";
import { BoardDock } from "@/features/board/BoardDock";
import { OpenFolderButton } from "@/features/folder/OpenFolder";
import * as C from "@/features/board/catalog";
import { GemDust, ProductFlow } from "@/features/board/Showcase";
import type { StartScreenFlow } from "@/flows/useStartScreenFlow";
import { useJourneyState } from "@/lib/journeyClient";
import { TypePickBar } from "@/surfaces/TypePickBar";
import * as UI from "@/ui";

const FEATURED_EXAMPLES = C.WORKED_EXAMPLES.slice(0, 2);
const STAGE_BADGE: Record<S.JourneyStage, string> = {
  idle: "Start",
  understanding: "Understanding",
  shaping: "Shaping",
  designing: "Design",
  building: "Building",
  running: "Running",
  failed: "Stopped",
};

export function DesktopStartScreen({ board, flow }: { board: BoardState; flow: StartScreenFlow }) {
  const { state, commit } = board;
  const sug = state.suggestions.type;
  const latest = flow.latestSession;
  const { journeys } = useJourneyState();
  const [projectsOpen, setProjectsOpen] = useState(false);
  const latestJourney = latest ? journeys[latest.id] : undefined;

  return (
    <div
      className="flex min-h-0 flex-1 gap-3 max-md:flex-col"
      data-surface-profile="desktop"
      data-can-enter-workspace="true"
    >
      <main className="studio-start @container relative -mx-3 flex min-h-0 flex-1 flex-col items-center overflow-x-hidden overflow-y-auto px-3">
        <GemDust />
        <div className="studio-center relative z-10 flex w-full max-w-3xl flex-col items-center gap-2.5 sm:gap-5">
          <div className="studio-hero flex w-full max-w-2xl flex-col items-center gap-2 sm:gap-4">
            <div className="grid gap-1.5 text-center">
              <h1 className="type-display text-2xl text-balance sm:text-4xl">What are you making?</h1>
              <p className="studio-lead hidden text-sm text-muted-foreground sm:block">
                Describe it in a sentence, or start from an example.
              </p>
            </div>
            <div data-slot="primary-content" className="flex w-full flex-col items-center gap-2 sm:gap-3">
              <BoardDock board={board} studio onAdvance={flow.advanceIdea} />
              <div className="studio-examples grid w-full grid-cols-3 gap-1.5 sm:flex sm:w-auto sm:flex-wrap sm:justify-center sm:gap-2">
                {FEATURED_EXAMPLES.map((ex) => (
                  <UI.Button
                    key={ex.type}
                    variant="outline"
                    size="sm"
                    data-gem={C.TYPE_GEM[ex.type]}
                    className="rounded-full border-border/90 bg-card/95 px-3 transition-all duration-200 ease-(--ease-gem) hover:-translate-y-0.5 hover:border-gem/55 hover:bg-gem-wash/65 hover:shadow-xs [&_svg]:text-gem"
                    title={`${ex.name} — ${ex.line}`}
                    onClick={() => flow.pickWorkedExample(ex.type)}
                  >
                    <C.TypeIcon type={ex.type} />
                    <span className="truncate text-sm font-medium text-foreground">{ex.name}</span>
                  </UI.Button>
                ))}
                <OpenFolderButton
                  onOpened={board.openFolderProject}
                  className="rounded-full border-border/90 bg-card/95 px-3 text-sm font-medium text-foreground transition-all duration-200 ease-(--ease-gem) hover:-translate-y-0.5 hover:border-ring/55 hover:shadow-xs [&_svg]:text-muted-foreground"
                />
              </div>
              {latest ? (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <UI.Button
                    variant="outline"
                    size="sm"
                    data-gem={C.TYPE_GEM[latest.type as S.AppType] ?? "pearl"}
                    className="gem-halo group h-9 max-w-sm gap-2 rounded-full border-gem/45 bg-gem-wash/65 px-3.5 text-left transition-all duration-200 ease-(--ease-gem) hover:-translate-y-0.5 hover:border-gem/70 hover:bg-gem-wash [&_svg]:text-gem"
                    onClick={() => board.openProject(latest)}
                  >
                    <span className="size-2 shrink-0 rounded-full bg-gem" aria-hidden="true" />
                    <UI.MonoLabel as="span" className="shrink-0 text-foreground">
                      Continue
                    </UI.MonoLabel>{" "}
                    {latestJourney ? (
                      <UI.Badge variant="secondary" className="shrink-0 font-mono text-xs">
                        {STAGE_BADGE[latestJourney.stage]}
                      </UI.Badge>
                    ) : null}
                    <span className="truncate text-sm font-medium text-foreground">
                      {latestJourney?.title || latest.title}
                    </span>
                    <ArrowRightIcon className="shrink-0 transition-transform duration-200 ease-(--ease-gem) group-hover:translate-x-0.5" />
                  </UI.Button>
                  {board.projects.length > 1 ? (
                    <UI.Popover open={projectsOpen} onOpenChange={setProjectsOpen}>
                      <UI.PopoverTrigger
                        render={
                          <UI.Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label="All projects"
                            aria-expanded={projectsOpen}
                            className="h-9 gap-1.5 rounded-full px-3 text-xs"
                          />
                        }
                      >
                        <FolderOpenIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                        <span>Projects ({board.projects.length})</span>
                      </UI.PopoverTrigger>
                      <UI.PopoverContent align="center" className="w-72 p-3">
                        <div className="grid gap-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="type-ui-label text-xs text-foreground">Recent projects</span>
                            <UI.Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 gap-1 rounded-lg px-2 text-xs text-muted-foreground"
                              aria-label="Esc, close projects"
                              onClick={() => setProjectsOpen(false)}
                            >
                              <kbd className="rounded border border-border bg-muted px-1 font-mono text-xs text-foreground">
                                Esc
                              </kbd>
                              <XIcon className="size-3.5" aria-hidden="true" />
                            </UI.Button>
                          </div>
                          <div className="grid max-h-60 gap-1 overflow-y-auto">
                            {board.projects.map((proj) => {
                              const live = journeys[proj.id];
                              const stageWord = live
                                ? STAGE_BADGE[live.stage]
                                : proj.snapshot.folder
                                  ? "Folder"
                                  : "Saved";
                              return (
                                <UI.Button
                                  key={proj.id}
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-auto min-h-9 justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs"
                                  onClick={() => {
                                    setProjectsOpen(false);
                                    board.openProject(proj);
                                  }}
                                >
                                  <span className="min-w-0 truncate">{live?.title || proj.title}</span>
                                  <UI.Badge variant="secondary" className="shrink-0 font-mono text-xs">
                                    {stageWord}
                                  </UI.Badge>
                                </UI.Button>
                              );
                            })}
                          </div>
                        </div>
                      </UI.PopoverContent>
                    </UI.Popover>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
          {flow.awaitingPick ? <TypePickBar board={board} flow={flow} /> : <ProductFlow />}
          {sug ? (
            <div
              data-gem="amethyst"
              className="gem-halo flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-gem/40 bg-gem-wash/60 px-3.5 py-2.5 text-sm transition-colors duration-200 ease-(--ease-gem)"
            >
              <p className="flex items-center gap-2 text-foreground">
                <span className="size-2 shrink-0 rounded-full bg-gem" aria-hidden="true" />
                <span>Agent suggested this. {S.isAppType(sug.choice) ? S.TYPE_LABEL[sug.choice] : sug.choice}</span>
              </p>
              <div className="flex items-center gap-2">
                <UI.Button variant="outline" size="sm" onClick={() => commit(S.applyDismiss(state, "type"))}>
                  Dismiss
                </UI.Button>
                <UI.Button size="sm" onClick={() => commit(S.applyConfirm(state, "type"))}>
                  Confirm
                </UI.Button>
              </div>
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}
