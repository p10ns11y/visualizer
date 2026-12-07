import { definePrimitive } from "@ui-sdk/core";
import { createParts } from "@ui-sdk/react/primitive";
import { gapCards, gapReason, type Answers, type DecisionId } from "@visualizer/core";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { GapMotion } from "../motion/chrome.js";
import { rememberGapRect } from "../motion/gap-rect.js";
import { reducedMotion } from "../motion/reduce.js";
import { ConnectedDecisionCard, RoutingDecisions, RoutingTrigger, useRoutingUi } from "./decision-card.js";

const washFullMs = 120;
const washReducedMs = 80;

function washMs(): number {
  return reducedMotion() ? washReducedMs : washFullMs;
}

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
  routingTrigger = true,
}: {
  gaps: readonly { id: DecisionId; label: string; settled: boolean }[];
  answers: Answers;
  onSettle: (id: DecisionId) => void;
  routingTrigger?: boolean;
}) {
  const [resolving, setResolving] = useState("");
  const after = useRef<{ next: string | null; from: string } | null>(null);
  useLayoutEffect(() => {
    const target = after.current;
    if (target === null || gaps.find((gap) => gap.id === target.from)?.settled !== true) return;
    after.current = null;
    const button = target.next === null ? null : document.querySelector(`[data-gap="${target.next}"] button`);
    if (button instanceof HTMLElement) {
      button.focus({ preventScroll: true });
      return;
    }
    const warning = document.querySelector("[data-open-warning]");
    const settled = document.querySelector(`[data-gap="${target.from}"] [role='radio']`);
    const place = warning instanceof HTMLElement ? warning : settled;
    if (place instanceof HTMLElement) place.focus({ preventScroll: true });
  }, [gaps]);
  const settledResolving = gaps.some((gap) => gap.id === resolving && gap.settled) ? resolving : "";
  useEffect(() => {
    if (settledResolving === "") return;
    const timer = window.setTimeout(() => {
      setResolving((current) => (current === settledResolving ? "" : current));
    }, washMs());
    return () => window.clearTimeout(timer);
  }, [settledResolving]);
  const open = gaps.filter((gap) => !gap.settled);
  const routing = useRoutingUi();
  const showHead = open.length > 0 || (routing?.visible === true && gaps.length > 0);
  return (
    <div className="gap-block">
      <div className="gap-head" hidden={!showHead}>
        <span>Open decisions</span>
        <span>{open.length}</span>
        {routingTrigger && routing?.visible === true && gaps.length > 0 ? <RoutingTrigger place="chrome" /> : null}
      </div>
      <ul className="gaps" data-gaps="true" aria-label="Open gaps">
      {gaps.map((gap) => (
        <GapMotion key={gap.id}>
          <GapCard
            decision={gap.id}
            label={gap.label}
            onSettle={() => onSettle(gap.id)}
            data-settled={gap.settled ? "true" : "false"}
            data-resolving={resolving === gap.id ? "true" : undefined}
          >
            <span className="gap-kicker"><span className="gap-pip" aria-hidden="true" />{gap.settled ? "Settled" : "Open"}</span>
            <span className="gap-title" id={`gap-title-${gap.id}`}>{gap.label}</span>
            {gap.settled ? <ConnectedDecisionCard spec={gapCards[gap.id]} /> : null}
            {gap.settled ? null : (
              <span className="gap-reason" id={`gap-reason-${gap.id}`}>
                {gapReason(gap.id, answers)}
              </span>
            )}
            {gap.settled ? null : (
              <button
                type="button"
                aria-describedby={`gap-title-${gap.id} gap-reason-${gap.id}`}
                onPointerDown={(event) => {
                  const card = event.currentTarget.closest("[data-gap]");
                  if (card instanceof HTMLElement) rememberGapRect(card);
                  setResolving(gap.id);
                }}
                onClick={() => {
                  const others = gaps.filter((item) => !item.settled && item.id !== gap.id);
                  const index = gaps.findIndex((item) => item.id === gap.id);
                  const next = others.find((item) => gaps.findIndex((entry) => entry.id === item.id) > index) ?? others[0];
                  after.current = { next: next?.id ?? null, from: gap.id };
                  onSettle(gap.id);
                }}
              >
                Decided
              </button>
            )}
          </GapCard>
        </GapMotion>
      ))}
      </ul>
      {routing === null ? <RoutingDecisions answers={answers} hasGaps={gaps.length > 0} /> : null}
    </div>
  );
}
