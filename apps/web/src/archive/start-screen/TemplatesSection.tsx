import * as S from "@p10ns11y/sdk";
import type { BoardState } from "@/features/board";
import * as C from "@/features/board/catalog";
import type { StartScreenFlow } from "@/flows/useStartScreenFlow";
import * as UI from "@/ui";

const RADIO_CLS =
  "group/type flex h-auto w-auto shrink-0 flex-col gap-2 rounded-xl border border-border bg-card p-2.5 text-left text-sm text-foreground outline-none transition-colors duration-200 ease-(--ease-gem) hover:border-gem focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:border-gem data-checked:bg-gem-wash [&_svg]:text-gem";
const PLATE_CLS =
  "h-auto flex-col items-stretch gap-2 rounded-xl border bg-card p-2.5 text-left text-sm font-normal whitespace-normal transition-colors duration-200 ease-(--ease-gem) hover:border-gem hover:bg-card";

/** Archived Start Screen Templates & Boilerplates grid (temporarily hidden per Liturgy cleanup). */
export function ArchivedTemplatesSection({ board, flow }: { board: BoardState; flow: StartScreenFlow }) {
  const { state, commit } = board;
  const sug = state.suggestions.type;
  return (
    <section ref={flow.typesRef} aria-label="App type" className="studio-types grid w-full grid-cols-2 gap-4">
      <div className="grid content-start gap-2">
        <UI.MonoLabel as="h2">Templates</UI.MonoLabel>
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
        <UI.MonoLabel as="h2">Boilerplates</UI.MonoLabel>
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
  );
}
