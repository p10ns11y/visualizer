import { definePrimitive } from "@ui-sdk/core";
import { createParts } from "@ui-sdk/react/primitive";
import { gapReason, type Answers, type DecisionId } from "@visualizer/core";
import { useState } from "react";
import { GapMotion } from "../motion/chrome.js";
import { rememberGapRect } from "../motion/gap-rect.js";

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
  answers,
  onSettle,
}: {
  gaps: readonly { id: DecisionId; label: string }[];
  answers: Answers;
  onSettle: (id: DecisionId) => void;
}) {
  const [resolving, setResolving] = useState("");
  return (
    <div className="gap-block">
      <div className="gap-head" hidden={gaps.length === 0}>
        <span>Open decisions</span>
        <span>{gaps.length}</span>
      </div>
      <ul className="gaps" data-gaps="true" aria-label="Open gaps">
      {gaps.map((gap) => (
        <GapMotion key={gap.id}>
          <GapCard decision={gap.id} label={gap.label} onSettle={() => onSettle(gap.id)} data-resolving={resolving === gap.id ? "true" : undefined}>
            <span className="gap-kicker"><span className="gap-pip" aria-hidden="true" />Open</span>
            <span className="gap-title">{gap.label}</span>
            <span className="gap-reason">{gapReason(gap.id, answers)}</span>
            <button
              type="button"
              onPointerDown={(event) => {
                const card = event.currentTarget.closest("[data-gap]");
                if (card instanceof HTMLElement) rememberGapRect(card);
                setResolving(gap.id);
              }}
              onClick={() => onSettle(gap.id)}
            >
              Decided
            </button>
          </GapCard>
        </GapMotion>
      ))}
      </ul>
    </div>
  );
}
