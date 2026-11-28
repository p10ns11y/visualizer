import { definePrimitive } from "@ui-sdk/core";
import { createParts } from "@ui-sdk/react/primitive";
import type { DecisionId } from "@visualizer/core";

type GapCardOptions = {
  decision?: string;
  label?: string;
  onSettle?: () => void;
};

const gapCard = definePrimitive({
  name: "gap-card",
  options: { decision: "string", label: "string", onSettle: "callback" },
  state: (options: GapCardOptions) => ({
    decision: options.decision ?? "",
    label: options.label ?? "",
  }),
  api: (context) => ({
    settle() {
      context.options().onSettle?.();
    },
  }),
  agent: { actions: ["settle"] },
  slots: (slot) => ({
    root: slot<{}, { decision: string; label: string }>({
      state: (state) => ({ decision: state.decision, label: state.label }),
      attrs: (state) => ({
        "data-gap": state.decision,
        "aria-label": state.label,
      }),
    }),
  }),
});

const gapCardParts = createParts(gapCard, { root: "li" });

export const GapCard = gapCardParts.Root;

export function GapCards({
  gaps,
  onSettle,
}: {
  gaps: readonly { id: DecisionId; label: string }[];
  onSettle: (id: DecisionId) => void;
}) {
  return (
    <ul className="gaps" data-gaps="true" aria-label="Open gaps">
      {gaps.map((gap) => (
        <GapCard key={gap.id} decision={gap.id} label={gap.label} onSettle={() => onSettle(gap.id)}>
          {gap.label}
          <button type="button" onClick={() => onSettle(gap.id)}>
            Decided
          </button>
        </GapCard>
      ))}
    </ul>
  );
}
