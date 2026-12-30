import * as S from "@p10ns11y/sdk";
import type { BoardState } from "@/features/board";
import * as C from "@/features/board/catalog";
import type { StartScreenFlow } from "@/flows/useStartScreenFlow";
import { cn } from "@/lib/utils";
import * as UI from "@/ui";

const RADIO_CLS =
  "group/type flex h-auto min-h-11 shrink-0 items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-left text-sm text-foreground outline-none transition-colors duration-200 ease-(--ease-gem) hover:border-gem focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:border-gem data-checked:bg-gem-wash [&_svg]:text-gem";

export function TypePickBar({ board, flow }: { board: BoardState; flow: StartScreenFlow }) {
  const ranked = S.orderedTypes(board.state.text);
  const predicted = board.state.suggestions.type?.choice;
  const preferred = typeof predicted === "string" && S.isAppType(predicted) ? predicted : ranked[0];
  return (
    <section
      ref={flow.typesRef}
      aria-label="App type"
      data-slot="type-pick"
      className="studio-types relative z-10 flex w-full flex-col gap-2"
    >
      <UI.MonoLabel as="h2" tabIndex={-1} className="text-center outline-none">
        Pick a type
      </UI.MonoLabel>
      <UI.ChoiceGroup
        className="type-pick-rail gap-2 sm:mx-auto sm:grid sm:w-full sm:max-w-3xl sm:grid-cols-3"
        value={board.state.type ?? preferred ?? null}
        aria-label="What are you making?"
        onChoose={(value, by) => {
          if (S.isAppType(value)) flow.pickTemplate(value, by);
        }}
      >
        {ranked.map((type) => (
          <UI.Radio
            key={type}
            value={type}
            data-gem={C.TYPE_GEM[type]}
            aria-labelledby={`type-${type}-name`}
            aria-describedby={`type-${type}-line`}
            className={cn(RADIO_CLS, "type-pick-card")}
          >
            <C.TypeIcon type={type} />
            <span className="grid min-w-0 gap-0.5">
              <span className="font-medium whitespace-nowrap" id={`type-${type}-name`}>
                {S.TYPE_LABEL[type]}
              </span>
              <span className="type-pick-line truncate text-xs text-muted-foreground" id={`type-${type}-line`}>
                {C.TYPE_LINE[type]}
              </span>
            </span>
          </UI.Radio>
        ))}
      </UI.ChoiceGroup>
      {!board.state.type && preferred ? (
        <UI.Button
          type="button"
          variant="secondary"
          className="mx-auto w-fit"
          onClick={() => flow.pickTemplate(preferred, "human")}
        >
          Continue as {S.TYPE_LABEL[preferred]}
        </UI.Button>
      ) : null}
    </section>
  );
}
