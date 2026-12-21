import * as S from "@p10ns11y/sdk";
import type { BoardState } from "@/features/board";
import { BoardDock } from "@/features/board/BoardDock";
import * as C from "@/features/board/catalog";
import { ProjectsSidebar } from "@/features/board/ProjectsSidebar";
import { FeatureFloats, GemDust, ProductFlow } from "@/features/board/Showcase";
import type { StartScreenFlow } from "@/flows/useStartScreenFlow";
import * as UI from "@/ui";

const RADIO_CLS =
  "group/type flex h-auto w-auto shrink-0 flex-col gap-2 rounded-xl border border-border bg-card p-2.5 text-left text-sm text-foreground outline-none transition-colors duration-200 ease-(--ease-gem) hover:border-gem focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:border-gem data-checked:bg-gem-wash [&_svg]:text-gem";
const PLATE_CLS =
  "h-auto flex-col items-stretch gap-2 rounded-xl border bg-card p-2.5 text-left text-sm font-normal whitespace-normal transition-colors duration-200 ease-(--ease-gem) hover:border-gem hover:bg-card";

export function DesktopStartScreen({
  board,
  flow,
  openHarness,
}: {
  board: BoardState;
  flow: StartScreenFlow;
  openHarness: () => void;
}) {
  const { state, commit } = board;
  const sug = state.suggestions.type;

  return (
    <div
      className="flex min-h-0 flex-1 gap-3 max-md:flex-col"
      data-surface-profile="desktop"
      data-can-enter-workspace="true"
    >
      {board.projects.length > 0 ? (
        <ProjectsSidebar
          projects={board.projects}
          gem={(t) => C.TYPE_GEM[t as S.AppType] ?? "pearl"}
          onOpen={board.openProject}
          onNew={board.leaveProject}
          onRemove={board.forgetProject}
        />
      ) : null}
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
              <UI.Button variant="outline" className="bg-card" onClick={openHarness}>
                Run a harness
              </UI.Button>
              <div className="studio-examples flex flex-wrap justify-center gap-1.5">
                {C.WORKED_EXAMPLES.map((ex) => (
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
            </div>
          </div>
          <ProductFlow />
          <section ref={flow.typesRef} aria-label="App type" className="studio-types grid w-full grid-cols-2 gap-4">
            <div className="grid content-start gap-2">
              <h2 className="font-mono text-xs text-muted-foreground uppercase">Templates</h2>
              <UI.ChoiceGroup
                className="grid-cols-2"
                value={state.type ?? null}
                aria-label="What are you making?"
                onChoose={(v, by) => {
                  if (S.isAppType(v)) flow.pickTemplate(v, by);
                }}
              >
                {(["website", "webApp"] as const).map((type) => (
                  <UI.Radio
                    key={type}
                    value={type}
                    data-gem={C.TYPE_GEM[type]}
                    aria-labelledby={`type-${type}-name`}
                    aria-describedby={`type-${type}-line`}
                    className={RADIO_CLS}
                  >
                    <C.Thumb type={type} />
                    <span className="grid gap-0.5 px-1 pb-1">
                      <span className="font-medium whitespace-nowrap" id={`type-${type}-name`}>
                        {S.TYPE_LABEL[type]}
                      </span>
                      <span className="text-xs text-muted-foreground" id={`type-${type}-line`}>
                        {C.TYPE_LINE[type]}
                      </span>
                    </span>
                  </UI.Radio>
                ))}
              </UI.ChoiceGroup>
            </div>
            <div className="grid content-start gap-2">
              <h2 className="font-mono text-xs text-muted-foreground uppercase">Boilerplates</h2>
              <div className="grid grid-cols-2 gap-2">
                {C.BOILERPLATES.map((pl) => (
                  <UI.Button
                    key={pl.id}
                    type="button"
                    variant="outline"
                    data-gem={C.TYPE_GEM[pl.type]}
                    className={PLATE_CLS}
                    onClick={() => flow.pickBoilerplate(pl.name)}
                  >
                    <C.BoilerThumb id={pl.id} />
                    <span className="grid gap-0.5 px-1 pb-0.5">
                      <span className="studio-card-title truncate font-medium">{pl.name}</span>
                      <span className="studio-card-line truncate text-xs text-muted-foreground">{pl.line}</span>
                    </span>
                  </UI.Button>
                ))}
              </div>
            </div>
            {sug ? (
              <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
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
          </section>
        </div>
      </main>
    </div>
  );
}
