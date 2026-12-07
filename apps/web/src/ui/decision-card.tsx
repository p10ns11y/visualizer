import { animateIn } from "@ui-sdk/core";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { routingCards, routingCardsVisible, type Answers, type CardSpec, type DecisionRecord } from "@visualizer/core";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ChoiceCards } from "./choice-cards.js";
import { useDecisions } from "./decisions.js";
import { NoteField } from "./note-field.js";

/**
 * @internal A preset decision card: a question, 2-4 choice cards and an
 * optional note. It settles in with the SDK `animateIn` (160 ms, a short fade
 * under reduced motion) and never blocks input. An agent's pick shows as a
 * suggestion until a person presses Confirm. Workspace-private, not published.
 */
export function DecisionCard({
  spec,
  record,
  onChoose,
  onNote,
  onConfirm,
}: {
  spec: CardSpec;
  record: DecisionRecord | undefined;
  onChoose: (card: string, choice: string) => boolean;
  onNote: (card: string, text: string) => void;
  onConfirm: (card: string) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const questionId = `decision-${spec.id}-question`;
  useEffect(() => {
    const el = root.current;
    return el === null ? undefined : animateIn(el);
  }, []);
  return (
    <div
      data-slot="decision-card"
      data-card={spec.id}
      data-by={record?.by}
      data-decided={record === undefined ? "false" : "true"}
      role="group"
      aria-labelledby={questionId}
      ref={root}
    >
      <p className="decision-question" id={questionId}>
        {spec.question}
      </p>
      <ChoiceCards
        scope={spec.id}
        own={false}
        labelledBy={questionId}
        value={record?.choice}
        options={spec.choices}
        onChoose={(choice) => onChoose(spec.id, choice)}
      />
      {record?.by === "agent" ? (
        <p className="decision-proposal" data-slot="decision-proposal">
          <span>Agent suggested this.</span>
          <button type="button" data-slot="decision-confirm" onClick={() => onConfirm(spec.id)}>
            Confirm
          </button>
        </p>
      ) : null}
      {record === undefined ? null : (
        <NoteField optional label="Note" value={record.note ?? ""} onChange={(text) => onNote(spec.id, text)} note={spec.id} />
      )}
    </div>
  );
}

/** A decision card wired to the screen's decisions. */
export function ConnectedDecisionCard({ spec }: { spec: CardSpec }) {
  const api = useDecisions();
  return (
    <DecisionCard spec={spec} record={api.records[spec.id]} onChoose={api.choose} onNote={api.note} onConfirm={api.confirm} />
  );
}

type RoutingUi = {
  readonly visible: boolean;
  readonly hasGaps: boolean;
  readonly label: string;
};

const RoutingUiContext = createContext<RoutingUi | null>(null);

function routingLabel(records: { readonly [card: string]: unknown }): string {
  const done = routingCards.filter((card) => records[card.id] !== undefined).length;
  return `Routing decisions · ${done > 0 ? `${done} of ${routingCards.length}` : routingCards.length}`;
}

/**
 * @internal Wraps a screen so the routing trigger can live in existing chrome
 * at narrow widths, while the panel stays mounted (keepMounted) for a stable
 * aria-controls. Shown only when `routingCardsVisible` says so.
 */
export function RoutingShell({
  answers,
  hasGaps,
  children,
}: {
  answers: Answers;
  hasGaps: boolean;
  children: ReactNode;
}) {
  const visible = routingCardsVisible(answers);
  const api = useDecisions();
  const value: RoutingUi = { visible, hasGaps, label: routingLabel(api.records) };
  return (
    <RoutingUiContext.Provider value={value}>
      <Collapsible className="routing-shell" data-slot={visible ? "routing-decisions" : undefined}>
        {children}
      </Collapsible>
    </RoutingUiContext.Provider>
  );
}

export function useRoutingUi(): RoutingUi | null {
  return useContext(RoutingUiContext);
}

function narrowScreen(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 720px)").matches;
}

function useNarrowScreen(): boolean {
  const [narrow, setNarrow] = useState(narrowScreen);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(max-width: 720px)");
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return narrow;
}

/** The routing disclosure trigger. `chrome` folds into existing chrome at max-width 720; `inline` is the wide-row control. Only one is mounted, so aria-controls stays on a single trigger. */
export function RoutingTrigger({ place }: { place: "chrome" | "inline" }) {
  const ui = useRoutingUi();
  const narrow = useNarrowScreen();
  if (ui === null || !ui.visible) return null;
  if (place === "inline" ? narrow : !narrow) return null;
  return (
    <CollapsibleTrigger className="routing-toggle" data-place={place}>
      {ui.label}
    </CollapsibleTrigger>
  );
}

/** The 7 routing cards. Stays in the page while collapsed so aria-controls stays valid. */
export function RoutingPanel() {
  const ui = useRoutingUi();
  if (ui === null || !ui.visible) return null;
  return (
    <CollapsiblePanel className="routing" keepMounted>
      <div className="routing-list" role="group" aria-label="Routing decisions" tabIndex={0}>
        {routingCards.map((card) => (
          <ConnectedDecisionCard spec={card} key={card.id} />
        ))}
      </div>
    </CollapsiblePanel>
  );
}

/**
 * @internal The 7 routing cards, collapsed behind one trigger. Shown only when
 * `routingCardsVisible` says so (the single switch, in core). Adds no step to
 * the default path. Used when a screen does not already wrap in RoutingShell.
 */
export function RoutingDecisions({ answers, hasGaps = false }: { answers: Answers; hasGaps?: boolean }) {
  if (!routingCardsVisible(answers)) return null;
  return (
    <RoutingShell answers={answers} hasGaps={hasGaps}>
      <div className="routing">
        <RoutingTrigger place="inline" />
        <RoutingPanel />
      </div>
    </RoutingShell>
  );
}
