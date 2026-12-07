import { animateIn } from "@ui-sdk/core";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { routingCards, routingCardsVisible, type Answers, type CardSpec, type DecisionRecord } from "@visualizer/core";
import { useEffect, useRef } from "react";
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

/**
 * @internal The 7 routing cards, collapsed behind one trigger. Shown only when
 * `routingCardsVisible` says so (the single switch, in core). Adds no step to
 * the default path.
 */
export function RoutingDecisions({ answers }: { answers: Answers }) {
  const api = useDecisions();
  if (!routingCardsVisible(answers)) return null;
  const done = routingCards.filter((card) => api.records[card.id] !== undefined).length;
  return (
    <Collapsible className="routing" data-slot="routing-decisions">
      <CollapsibleTrigger className="routing-toggle">
        Routing decisions · {done > 0 ? `${done} of ${routingCards.length}` : routingCards.length}
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="routing-list" role="group" aria-label="Routing decisions" tabIndex={0}>
          {routingCards.map((card) => (
            <ConnectedDecisionCard spec={card} key={card.id} />
          ))}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
