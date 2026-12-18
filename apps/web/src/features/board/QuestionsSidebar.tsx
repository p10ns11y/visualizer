import {
  GAP_RULES,
  QUESTION_IDS,
  QUESTIONS,
  TYPE_LABEL,
  activeGaps,
  handoffOf,
  isAppType,
  isQuestionId,
  nextQuestion,
  openIds,
  progress,
  type Handoff,
  type QuestionId,
  type Snapshot,
} from "@p10ns11y/sdk";
import { CopyIcon, DownloadIcon, FileCodeIcon, Trash2Icon, XIcon } from "lucide-react";
import { Button, ChoiceGroup, ChoiceItem, Field, FieldLabel, Separator, Textarea, type By } from "@/ui";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const labelFor = (card: string, choice: string) =>
  card === "type" && isAppType(choice)
    ? TYPE_LABEL[choice]
    : ((isQuestionId(card) ? QUESTIONS[card].options : (GAP_RULES.find((g) => g.id === card)?.options ?? [])).find(
        (o) => o.value === choice,
      )?.label ?? choice);

function ChoiceList({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | null;
  options: { value: string; label: string }[];
  onChange: (v: string, by: By) => void;
}) {
  return (
    <div className="grid gap-2">
      <h3 className="text-sm font-medium">{label}</h3>
      <ChoiceGroup value={value} onChoose={onChange} aria-label={label} className="grid-cols-2">
        {options.map((o) => (
          <ChoiceItem key={o.value} value={o.value}>
            {o.label}
          </ChoiceItem>
        ))}
      </ChoiceGroup>
    </div>
  );
}

const Words = ({
  value,
  onChange,
  onDone,
}: {
  value: string;
  onChange: (t: string) => void;
  onDone: (t: string) => void;
}) => (
  <Field>
    <FieldLabel>In my words</FieldLabel>
    <Textarea
      value={value}
      rows={2}
      onChange={(e) => onChange(e.target.value)}
      onBlur={(e) => onDone(e.target.value)}
    />
  </Field>
);

export function HandoffSummary({ handoff }: { handoff: Handoff }) {
  const rows: [string, string][] = [
    ["Type", isAppType(handoff.template) ? TYPE_LABEL[handoff.template] : "Not chosen"],
    ...Object.entries(handoff.answers)
      .filter(([id]) => id !== "what")
      .map(([id, c]): [string, string] => [isQuestionId(id) ? QUESTIONS[id].prompt : id, labelFor(id, c)]),
    ...(handoff.decisions ?? []).map((d): [string, string] => [
      GAP_RULES.find((g) => g.id === d.card)?.prompt ?? d.card,
      labelFor(d.card, d.choice),
    ]),
  ];
  const sheets = handoff.sheets ?? [];
  const screens = handoff.screens ?? [];
  return (
    <div className="grid gap-3 rounded-lg border p-3 text-sm" data-lcv="must-show">
      <dl className="cols-main-auto grid gap-x-3 gap-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <p>
        {sheets.length
          ? sheets.map((s) => `${s.title}: ${plural(s.items.length, "item")}`).join(" · ")
          : "Nothing drawn yet."}
        {screens.length ? ` ${plural(screens.length, "screen")}: ${screens.map((s) => s.title).join(", ")}.` : ""}
      </p>
      <p className={handoff.open.length ? "text-destructive" : "text-muted-foreground"}>
        {handoff.open.length
          ? `Still open: ${handoff.open.map((id) => GAP_RULES.find((g) => g.id === id)?.prompt ?? id).join(", ")}`
          : "Nothing left open."}
      </p>
    </div>
  );
}

const lcv = (event: string, from: string, to: string) => ({
  "data-lcv-event": event,
  "data-lcv-from": from,
  "data-lcv-to-success": to,
  "data-lcv-to-fail": from,
  "data-lcv-to-interrupted": from,
});

export function QuestionsSidebar(props: {
  state: Snapshot;
  onAnswer: (id: QuestionId, choice: string, by: By) => void;
  onWords: (id: QuestionId, text: string) => void;
  onWordsDone: (id: QuestionId, text: string) => void;
  onAsk: (card: string) => void;
  onConfirm: (card: string) => void;
  onDismiss: (card: string) => void;
  onDecide: (card: string, choice: string, by: By) => void;
  onBoard: (card: string, text: string) => void;
  onReview: () => void;
  onHandoff: () => void;
  onEdit: () => void;
  onClear: () => void;
  onCopy: (text: string) => void;
  onDownload: (filename: string, text: string) => void;
}) {
  const { state } = props;
  const count = progress(state);
  const open = openIds(state);
  const qId = state.flow === "composing" ? nextQuestion(state) : undefined;
  const q = qId ? QUESTIONS[qId] : undefined;
  const card =
    (qId && state.suggestions[qId] ? qId : undefined) ??
    QUESTION_IDS.find((id) => state.suggestions[id]) ??
    (state.suggestions.auth ? "auth" : Object.keys(state.suggestions)[0]);
  const pending = card ? state.suggestions[card] : undefined;
  const exported = state.flow === "reviewing" || state.flow === "handedOff" ? handoffOf(state) : undefined;
  const pretty = (json: string) => {
    try {
      return JSON.stringify(JSON.parse(json) as unknown, null, 2);
    } catch {
      return json;
    }
  };
  const decisionOf = (id: string) => state.decisions.find((d) => d.card === id)?.choice ?? null;

  return (
    <aside
      className="flex h-full w-full min-w-0 flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10"
      aria-label="Questions"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
        <p className="text-xs text-muted-foreground tabular-nums" data-lcv="must-show">
          {count.answered} of {count.total} answered
        </p>
        {q ? (
          <section className="grid gap-4">
            <h2 className="text-2xl leading-tight tracking-tight" data-lcv="must-show">
              {q.prompt}
            </h2>
            <ChoiceGroup
              value={state.answers[q.id]?.choice ?? null}
              onChoose={(v, by) => props.onAnswer(q.id, v, by)}
              aria-label={q.prompt}
            >
              {q.options.map((o) => (
                <ChoiceItem key={o.value} value={o.value}>
                  {o.label}
                </ChoiceItem>
              ))}
            </ChoiceGroup>
            <Words
              value={state.words[q.id] ?? ""}
              onChange={(t) => props.onWords(q.id, t)}
              onDone={(t) => props.onWordsDone(q.id, t)}
            />
          </section>
        ) : null}
        {!q && state.type && state.flow === "composing" ? (
          <section className="grid gap-4">
            <h2 className="text-2xl leading-tight tracking-tight">Settled</h2>
            {QUESTION_IDS.map((id) => (
              <ChoiceList
                key={id}
                label={QUESTIONS[id].prompt}
                value={state.answers[id]?.choice ?? null}
                options={QUESTIONS[id].options}
                onChange={(c, by) => props.onAnswer(id, c, by)}
              />
            ))}
            {GAP_RULES.filter((g) => activeGaps(state).some((og) => og.id === g.id)).map((g) => (
              <ChoiceList
                key={g.id}
                label={g.prompt}
                value={decisionOf(g.id)}
                options={g.options}
                onChange={(c, by) => props.onDecide(g.id, c, by)}
              />
            ))}
            <Words
              value={state.words.who ?? ""}
              onChange={(t) => props.onWords("who", t)}
              onDone={(t) => props.onWordsDone("who", t)}
            />
          </section>
        ) : null}
        {state.flow === "composing" && q
          ? GAP_RULES.filter((g) => open.includes(g.id)).map((g) => (
              <section key={g.id} className="grid gap-2 rounded-lg border border-dashed p-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-medium" data-lcv="must-show">
                    {g.prompt}
                  </h3>
                  <span className="text-xs text-muted-foreground">Open</span>
                </div>
                <ChoiceGroup
                  value={decisionOf(g.id)}
                  onChoose={(v, by) => props.onDecide(g.id, v, by)}
                  aria-label={g.prompt}
                >
                  {g.options.map((o) => (
                    <ChoiceItem key={o.value} value={o.value}>
                      {o.label}
                    </ChoiceItem>
                  ))}
                </ChoiceGroup>
                <Button variant="outline" size="sm" className="justify-self-start" onClick={() => props.onAsk(g.id)}>
                  Ask
                </Button>
              </section>
            ))
          : null}
        {pending && card ? (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm">
            Agent suggested this. {labelFor(card, pending.choice)}
          </p>
        ) : null}
        {state.flow === "reviewing" ? (
          <section className="grid gap-4">
            <h2 className="text-2xl leading-tight tracking-tight">
              {open.length ? "Still open" : "Ready to hand off"}
            </h2>
            {open.length ? (
              <ul className="grid list-disc gap-1 pl-5 text-sm">
                {open.map((id) => (
                  <li key={id} data-lcv="must-show">
                    {GAP_RULES.find((g) => g.id === id)?.prompt ?? id}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                Every question has an answer. Hand off, or go back to change something.
              </p>
            )}
          </section>
        ) : null}
        {state.flow === "handedOff" && exported ? (
          <section className="grid gap-4" aria-label="Handoff">
            <h2 className="text-2xl leading-tight tracking-tight">Handed off</h2>
            <HandoffSummary handoff={exported.handoff} />
            <details className="text-sm">
              <summary className="cursor-pointer font-medium">View JSON</summary>
              <div className="pt-2">
                <pre className="max-h-80 overflow-auto rounded-lg bg-muted p-3 font-mono text-xs leading-5">
                  {pretty(exported.json)}
                </pre>
              </div>
            </details>
          </section>
        ) : null}
      </div>
      <Separator />
      <div className="flex flex-wrap items-center justify-end gap-2 p-3">
        {pending && card ? (
          <Button
            variant="outline"
            size="icon"
            aria-label="Dismiss"
            title="Dismiss"
            onClick={() => props.onDismiss(card)}
          >
            <XIcon />
          </Button>
        ) : null}
        {exported && state.flow !== "handedOff" ? (
          <Button
            variant="outline"
            size="icon"
            aria-label="Copy JSON"
            title="Copy JSON"
            {...lcv("copy", state.flow, state.flow)}
            onClick={() => props.onCopy(exported.json)}
          >
            <CopyIcon />
          </Button>
        ) : null}
        {exported ? (
          <>
            <Button
              variant="outline"
              size="icon"
              aria-label="Download JSON"
              title="Download JSON"
              onClick={() => props.onDownload("handoff.json", exported.json)}
            >
              <DownloadIcon />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Download skeleton"
              title="Download skeleton"
              onClick={() => props.onDownload("skeleton.html", exported.skeleton)}
            >
              <FileCodeIcon />
            </Button>
          </>
        ) : null}
        {state.flow === "handedOff" ? (
          <Button
            variant="outline"
            size="icon"
            aria-label="Clear session"
            title="Clear session"
            onClick={props.onClear}
          >
            <Trash2Icon />
          </Button>
        ) : null}
        {state.flow !== "composing" ? (
          <Button variant="outline" className="mr-auto" onClick={props.onEdit}>
            Back
          </Button>
        ) : null}
        {pending && card ? (
          <>
            <Button variant="outline" onClick={() => props.onBoard(card, labelFor(card, pending.choice))}>
              On the board
            </Button>
            <Button {...lcv("confirm", "options", "idle")} onClick={() => props.onConfirm(card)}>
              Confirm
            </Button>
          </>
        ) : null}
        {state.flow === "composing" && state.type ? (
          <Button {...lcv("review", "composing", "reviewing")} onClick={props.onReview}>
            Review
          </Button>
        ) : null}
        {state.flow === "reviewing" ? (
          <Button {...lcv("handoff", "reviewing", "handedOff")} onClick={props.onHandoff}>
            Hand off
          </Button>
        ) : null}
        {state.flow === "handedOff" && exported ? (
          <Button onClick={() => props.onCopy(exported.json)}>Copy JSON</Button>
        ) : null}
      </div>
    </aside>
  );
}
