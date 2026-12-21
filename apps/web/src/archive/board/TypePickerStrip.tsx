import * as S from "@p10ns11y/sdk";
import * as C from "@/features/board/catalog";
import { cn } from "@/lib/utils";
import * as UI from "@/ui";

const RADIO_CLS =
  "group/type flex h-auto w-auto shrink-0 flex-col gap-2 rounded-xl border border-border bg-card p-2.5 text-left text-sm text-foreground outline-none transition-colors duration-200 ease-(--ease-gem) hover:border-gem focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:border-gem data-checked:bg-gem-wash [&_svg]:text-gem";

/** Archived Surface 2 top app-type strip (reclaimed vertical space for the full-viewport canvas). */
export function ArchivedTypePickerStrip({
  state,
  onPick,
}: {
  state: S.Snapshot;
  onPick: (type: S.AppType, by: S.Actor) => void;
}) {
  const list = S.orderedTypes(state.text);
  return (
    <section aria-label="App type" className="shrink-0">
      <UI.ChoiceGroup
        className="flex flex-row gap-2 overflow-x-auto pb-0.5"
        value={state.type ?? null}
        aria-label="What are you making?"
        onChoose={(v, by) => {
          if (S.isAppType(v)) onPick(v, by);
        }}
      >
        {list.map((type) => (
          <UI.Radio
            key={type}
            value={type}
            data-gem={C.TYPE_GEM[type]}
            aria-labelledby={`type-${type}-name`}
            aria-describedby={`type-${type}-line`}
            className={cn(RADIO_CLS, "h-9 items-center gap-2 rounded-full px-3")}
          >
            <C.TypeIcon type={type} />
            <span className="contents">
              <span className="font-medium whitespace-nowrap" id={`type-${type}-name`}>
                {S.TYPE_LABEL[type]}
              </span>
              <span className="sr-only" id={`type-${type}-line`}>
                {C.TYPE_LINE[type]}
              </span>
            </span>
          </UI.Radio>
        ))}
      </UI.ChoiceGroup>
    </section>
  );
}
