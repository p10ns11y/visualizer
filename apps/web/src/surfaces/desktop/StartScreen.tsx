import * as S from "@p10ns11y/sdk";
import { ArrowRightIcon } from "lucide-react";
import type { BoardState } from "@/features/board";
import { BoardDock } from "@/features/board/BoardDock";
import * as C from "@/features/board/catalog";
import { FeatureFloats, GemDust, ProductFlow } from "@/features/board/Showcase";
import type { StartScreenFlow } from "@/flows/useStartScreenFlow";
import * as UI from "@/ui";

const FEATURED_EXAMPLES = C.WORKED_EXAMPLES.slice(0, 2);

export function DesktopStartScreen({ board, flow }: { board: BoardState; flow: StartScreenFlow }) {
  const { state, commit } = board;
  const sug = state.suggestions.type;
  const latest = flow.latestSession;

  return (
    <div
      className="flex min-h-0 flex-1 gap-3 max-md:flex-col"
      data-surface-profile="desktop"
      data-can-enter-workspace="true"
    >
      <main className="studio-start @container relative -mx-3 flex min-h-0 flex-1 flex-col items-center overflow-x-hidden overflow-y-auto px-3">
        <GemDust />
        <FeatureFloats />
        <div className="studio-center relative z-10 flex w-full max-w-3xl flex-col items-center gap-5">
          <div className="studio-hero flex w-full max-w-2xl flex-col items-center gap-4">
            <div className="grid gap-1 text-center">
              <h1 className="text-3xl tracking-tight text-balance sm:text-4xl">What are you making?</h1>
              <p className="studio-lead text-sm text-muted-foreground">
                Describe it in a sentence, or start from an example.
              </p>
            </div>
            <div data-slot="primary-content" className="flex w-full flex-col items-center gap-3">
              <BoardDock board={board} studio onAdvance={flow.advanceIdea} />
              <div className="studio-examples flex flex-wrap justify-center gap-1.5">
                {FEATURED_EXAMPLES.map((ex) => (
                  <UI.Button
                    key={ex.type}
                    variant="outline"
                    size="sm"
                    data-gem={C.TYPE_GEM[ex.type]}
                    className="rounded-full bg-card px-2.5 [&_svg]:text-gem"
                    title={`${ex.name} — ${ex.line}`}
                    onClick={() => flow.pickWorkedExample(ex.type)}
                  >
                    <C.TypeIcon type={ex.type} />
                    <span className="truncate text-sm font-medium">{ex.name}</span>
                  </UI.Button>
                ))}
              </div>
              {latest ? (
                <UI.Button
                  variant="outline"
                  size="sm"
                  aria-label={`Continue ${latest.title}`}
                  data-gem={C.TYPE_GEM[latest.type as S.AppType] ?? "pearl"}
                  className="h-9 max-w-md gap-2 rounded-full border-gem/40 bg-gem-wash/50 px-3.5 text-left hover:bg-gem-wash [&_svg]:text-gem"
                  onClick={() => board.openProject(latest)}
                >
                  <span className="size-2 shrink-0 rounded-full bg-gem" aria-hidden="true" />
                  <UI.MonoLabel as="span" className="shrink-0 text-gem">
                    Continue
                  </UI.MonoLabel>
                  <span className="truncate text-sm font-medium text-foreground">{latest.title}</span>
                  <ArrowRightIcon className="shrink-0" />
                </UI.Button>
              ) : null}
            </div>
          </div>
          <ProductFlow />
          {sug ? (
            <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
              <p>Agent suggested this. {S.isAppType(sug.choice) ? S.TYPE_LABEL[sug.choice] : sug.choice}</p>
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
