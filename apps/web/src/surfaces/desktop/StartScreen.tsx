import * as S from "@p10ns11y/sdk";
import { ArrowRightIcon, SparklesIcon } from "lucide-react";
import type { BoardState } from "@/features/board";
import { BoardDock } from "@/features/board/BoardDock";
import { OpenFolderButton } from "@/features/folder/OpenFolder";
import * as C from "@/features/board/catalog";
import { GemDust, ProductFlow } from "@/features/board/Showcase";
import type { StartScreenFlow } from "@/flows/useStartScreenFlow";
import { TypePickBar } from "@/surfaces/TypePickBar";
import * as UI from "@/ui";

const FEATURED_EXAMPLES = C.WORKED_EXAMPLES.slice(0, 2);

export function DesktopStartScreen({ board, flow }: { board: BoardState; flow: StartScreenFlow }) {
  const { state, commit } = board;
  const sug = state.suggestions.type;
  const latest = flow.latestSession;
  const hasDraft = state.text.trim().length > 0;
  const preview = hasDraft && !flow.awaitingPick ? S.predictBoardAnswers(state) : undefined;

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
                <UI.Button
                  variant="outline"
                  size="sm"
                  data-gem={C.TYPE_GEM[latest.type as S.AppType] ?? "pearl"}
                  className="gem-halo group h-9 max-w-xs gap-2 rounded-full border-gem/45 bg-gem-wash/65 px-3.5 text-left transition-all duration-200 ease-(--ease-gem) hover:-translate-y-0.5 hover:border-gem/70 hover:bg-gem-wash [&_svg]:text-gem"
                  onClick={() => board.openProject(latest)}
                >
                  <span className="size-2 shrink-0 rounded-full bg-gem" aria-hidden="true" />
                  <UI.MonoLabel as="span" className="shrink-0 text-foreground">
                    Continue
                  </UI.MonoLabel>{" "}
                  <span className="truncate text-sm font-medium text-foreground">{latest.title}</span>
                  <ArrowRightIcon className="shrink-0 transition-transform duration-200 ease-(--ease-gem) group-hover:translate-x-0.5" />
                </UI.Button>
              ) : null}
            </div>
          </div>
          {flow.awaitingPick ? (
            <TypePickBar board={board} flow={flow} />
          ) : preview ? (
            <section
              aria-label="Predicted setup"
              data-slot="start-progressive-reveal"
              data-gem={preview.unknownCards.length > 0 ? "peridot" : "aquamarine"}
              className="flex w-full max-w-2xl flex-wrap items-center justify-between gap-2 rounded-2xl border border-gem/45 bg-card/95 px-4 py-3 text-xs shadow-xs"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <SparklesIcon className="size-3.5 shrink-0 text-gem" aria-hidden="true" />
                <span className="font-medium text-foreground">
                  {preview.type.choiceLabel} · {preview.questions.who.choiceLabel} ·{" "}
                  {preview.questions.hold.choiceLabel} · {preview.questions.reach.choiceLabel}
                </span>
                {preview.unknownCards.length > 0 ? (
                  <UI.Badge variant="secondary" className="text-micro h-5 px-1.5 font-mono">
                    {preview.unknownCards.length} real unknown
                  </UI.Badge>
                ) : null}
              </div>
              {S.isAppType(preview.type.choice) ? (
                <UI.Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 shrink-0 rounded-full px-3 text-xs"
                  onClick={() => {
                    if (S.isAppType(preview.type.choice)) flow.pickTemplate(preview.type.choice, "human");
                  }}
                >
                  <span>Start as {preview.type.choiceLabel}</span>
                  <ArrowRightIcon className="size-3" aria-hidden="true" />
                </UI.Button>
              ) : null}
            </section>
          ) : (
            <ProductFlow />
          )}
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
