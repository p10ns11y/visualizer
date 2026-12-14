import {
  GAP_RULES,
  QUESTION_IDS,
  QUESTIONS,
  TYPE_LABEL,
  handoffOf,
  isAppType,
  isQuestionId,
  nextQuestion,
  activeGaps,
  openIds,
  progress,
  type Handoff,
  type QuestionId,
  type Snapshot,
} from "@p10ns11y/sdk";
import { CopyIcon, DownloadIcon, FileCodeIcon, Trash2Icon, XIcon } from "lucide-react";
import { ChoiceGroup, ChoiceItem } from "@/components/choice";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";

type Props = {
  state: Snapshot;
  onAnswer: (id: QuestionId, choice: string, by: "human" | "agent") => void;
  onWords: (id: QuestionId, text: string) => void;
  onWordsDone: (id: QuestionId, text: string) => void;
  onAsk: (card: string) => void;
  onConfirm: (card: string) => void;
  onDismiss: (card: string) => void;
  onDecide: (card: string, choice: string, by: "human" | "agent") => void;
  onBoard: (card: string, text: string) => void;
  onReview: () => void;
  onHandoff: () => void;
  onEdit: () => void;
  onClear: () => void;
  onCopy: (text: string) => void;
  onDownload: (filename: string, text: string) => void;
};

function readableJson(json: string): string {
  try {
    return JSON.stringify(JSON.parse(json) as unknown, null, 2);
  } catch {
    return json;
  }
}

function ChoiceList(props: {
  label: string;
  value: string | null;
  options: { value: string; label: string }[];
  onChange: (value: string, by: "human" | "agent") => void;
}) {
  return (
    <div className="grid gap-2">
      <h3 className="text-sm font-medium">{props.label}</h3>
      <ChoiceGroup value={props.value} onChoose={props.onChange} aria-label={props.label} className="grid-cols-2">
        {props.options.map((option) => (
          <ChoiceItem key={option.value} value={option.value}>
            {option.label}
          </ChoiceItem>
        ))}
      </ChoiceGroup>
    </div>
  );
}

function labelFor(card: string, choice: string): string {
  if (card === "type" && isAppType(choice)) return TYPE_LABEL[choice];
  if (isQuestionId(card)) {
    return QUESTIONS[card].options.find((option) => option.value === choice)?.label ?? choice;
  }
  return GAP_RULES.find((gap) => gap.id === card)?.options.find((option) => option.value === choice)?.label ?? choice;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

// What a person checks before an agent builds from it: the plain words first, the JSON on request.
export function HandoffSummary({ handoff }: { handoff: Handoff }) {
  const answers = Object.entries(handoff.answers).filter(([id]) => id !== "what");
  const rows: [string, string][] = [
    ["Type", isAppType(handoff.template) ? TYPE_LABEL[handoff.template] : "Not chosen"],
    ...answers.map(([id, choice]): [string, string] => [isQuestionId(id) ? QUESTIONS[id].prompt : id, labelFor(id, choice)]),
    ...(handoff.decisions ?? []).map((decision): [string, string] => [
      GAP_RULES.find((gap) => gap.id === decision.card)?.prompt ?? decision.card,
      labelFor(decision.card, decision.choice),
    ]),
  ];
  const sheets = handoff.sheets ?? [];
  const screens = handoff.screens ?? [];
  return (
    <div className="grid gap-3 rounded-lg border p-3 text-sm" data-lcv="must-show">
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <p>
        {sheets.length ? sheets.map((sheet) => `${sheet.title}: ${plural(sheet.items.length, "item")}`).join(" · ") : "Nothing drawn yet."}
        {screens.length ? ` ${plural(screens.length, "screen")}: ${screens.map((screen) => screen.title).join(", ")}.` : ""}
      </p>
      <p className={handoff.open.length ? "text-destructive" : "text-muted-foreground"}>
        {handoff.open.length
          ? `Still open: ${handoff.open.map((id) => GAP_RULES.find((gap) => gap.id === id)?.prompt ?? id).join(", ")}`
          : "Nothing left open."}
      </p>
    </div>
  );
}

export function Sidebar(props: Props) {
  const { state } = props;
  const count = progress(state);
  const open = openIds(state);
  const questionId = state.flow === "composing" ? nextQuestion(state) : undefined;
  const question = questionId ? QUESTIONS[questionId] : undefined;
  const suggestionCard =
    (questionId && state.suggestions[questionId] ? questionId : undefined) ??
    QUESTION_IDS.find((id) => state.suggestions[id]) ??
    (state.suggestions.auth ? "auth" : undefined) ??
    Object.keys(state.suggestions)[0];
  const pending = suggestionCard ? state.suggestions[suggestionCard] : undefined;
  const exported = state.flow === "reviewing" || state.flow === "handedOff" ? handoffOf(state) : undefined;

  return (
    <aside className="flex h-full w-full min-w-0 flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10" aria-label="Questions">
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
      <p className="text-xs text-muted-foreground tabular-nums" data-lcv="must-show">
        {count.answered} of {count.total} answered
      </p>
      {question ? (
        <section className="grid gap-4">
          <h2 className="text-2xl leading-tight tracking-tight" data-lcv="must-show">
            {question.prompt}
          </h2>
          <ChoiceGroup
            value={state.answers[question.id]?.choice ?? null}
            onChoose={(value, by) => props.onAnswer(question.id, value, by)}
            aria-label={question.prompt}
          >
            {question.options.map((option) => (
              <ChoiceItem key={option.value} value={option.value}>
                {option.label}
              </ChoiceItem>
            ))}
          </ChoiceGroup>
          <Words id={`words-${question.id}`} value={state.words[question.id] ?? ""} onChange={(text) => props.onWords(question.id, text)} onDone={(text) => props.onWordsDone(question.id, text)} />
        </section>
      ) : null}
      {!question && state.type && state.flow === "composing" ? (
        <section className="grid gap-4">
          <h2 className="text-2xl leading-tight tracking-tight">Settled</h2>
          {QUESTION_IDS.map((id) => (
            <ChoiceList
              key={id}
              label={QUESTIONS[id].prompt}
              value={state.answers[id]?.choice ?? null}
              options={QUESTIONS[id].options}
              onChange={(choice, by) => props.onAnswer(id, choice, by)}
            />
          ))}
          {GAP_RULES.filter((gap) => activeGaps(state).some((openGap) => openGap.id === gap.id)).map((gap) => (
            <ChoiceList
              key={gap.id}
              label={gap.prompt}
              value={state.decisions.find((decision) => decision.card === gap.id)?.choice ?? null}
              options={gap.options}
              onChange={(choice, by) => props.onDecide(gap.id, choice, by)}
            />
          ))}
          <Words id="words-who" value={state.words.who ?? ""} onChange={(text) => props.onWords("who", text)} onDone={(text) => props.onWordsDone("who", text)} />
        </section>
      ) : null}
      {state.flow === "composing" && question
        ? GAP_RULES.filter((gap) => open.includes(gap.id)).map((gap) => (
            <section key={gap.id} className="grid gap-2 rounded-lg border border-dashed p-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium" data-lcv="must-show">
                  {gap.prompt}
                </h3>
                <span className="text-xs text-muted-foreground">Open</span>
              </div>
              <ChoiceGroup
                value={state.decisions.find((decision) => decision.card === gap.id)?.choice ?? null}
                onChoose={(value, by) => props.onDecide(gap.id, value, by)}
                aria-label={gap.prompt}
              >
                {gap.options.map((option) => (
                  <ChoiceItem key={option.value} value={option.value}>
                    {option.label}
                  </ChoiceItem>
                ))}
              </ChoiceGroup>
              <Button variant="outline" size="sm" className="justify-self-start" onClick={() => props.onAsk(gap.id)}>
                Ask
              </Button>
            </section>
          ))
        : null}
      {pending && suggestionCard ? (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm">
          Agent suggested this. {labelFor(suggestionCard, pending.choice)}
        </p>
      ) : null}
      {state.flow === "reviewing" ? (
        <section className="grid gap-4">
          <h2 className="text-2xl leading-tight tracking-tight">{open.length ? "Still open" : "Ready to hand off"}</h2>
          {open.length ? (
            <ul className="grid list-disc gap-1 pl-5 text-sm">
              {open.map((id) => (
                <li key={id} data-lcv="must-show">
                  {GAP_RULES.find((gap) => gap.id === id)?.prompt ?? id}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Every question has an answer. Hand off, or go back to change something.</p>
          )}
        </section>
      ) : null}
      {state.flow === "handedOff" && exported ? (
        <section className="grid gap-4" aria-label="Handoff">
          <h2 className="text-2xl leading-tight tracking-tight">Handed off</h2>
          <HandoffSummary handoff={exported.handoff} />
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">View JSON</summary>
            <pre className="mt-2 max-h-80 overflow-auto rounded-lg bg-muted p-3 font-mono text-xs leading-5">{readableJson(exported.json)}</pre>
          </details>
        </section>
      ) : null}
      </div>
      <Separator />
      <div className="flex flex-wrap items-center justify-end gap-2 p-3">
        {pending && suggestionCard ? (
          <Button variant="outline" size="icon" aria-label="Dismiss" title="Dismiss" onClick={() => props.onDismiss(suggestionCard)}>
            <XIcon />
          </Button>
        ) : null}
        {exported && state.flow !== "handedOff" ? (
          <Button
            variant="outline"
            size="icon"
            aria-label="Copy JSON"
            title="Copy JSON"
            data-lcv-event="copy"
            data-lcv-from={state.flow}
            data-lcv-to-success={state.flow}
            data-lcv-to-fail={state.flow}
            data-lcv-to-interrupted={state.flow}
            onClick={() => props.onCopy(exported.json)}
          >
            <CopyIcon />
          </Button>
        ) : null}
        {exported ? (
          <Button variant="outline" size="icon" aria-label="Download JSON" title="Download JSON" onClick={() => props.onDownload("handoff.json", exported.json)}>
            <DownloadIcon />
          </Button>
        ) : null}
        {exported ? (
          <Button variant="outline" size="icon" aria-label="Download skeleton" title="Download skeleton" onClick={() => props.onDownload("skeleton.html", exported.skeleton)}>
            <FileCodeIcon />
          </Button>
        ) : null}
        {state.flow === "handedOff" ? (
          <Button variant="outline" size="icon" aria-label="Clear session" title="Clear session" onClick={props.onClear}>
            <Trash2Icon />
          </Button>
        ) : null}
        {state.flow !== "composing" ? (
          <Button variant="outline" className="mr-auto" onClick={props.onEdit}>
            Back
          </Button>
        ) : null}
        {pending && suggestionCard ? (
          <Button variant="outline" onClick={() => props.onBoard(suggestionCard, labelFor(suggestionCard, pending.choice))}>
            On the board
          </Button>
        ) : null}
        {pending && suggestionCard ? (
          <Button
            data-lcv-event="confirm"
            data-lcv-from="options"
            data-lcv-to-success="idle"
            data-lcv-to-fail="options"
            data-lcv-to-interrupted="options"
            onClick={() => props.onConfirm(suggestionCard)}
          >
            Confirm
          </Button>
        ) : null}
        {state.flow === "composing" && state.type ? (
          <Button
            data-lcv-event="review"
            data-lcv-from="composing"
            data-lcv-to-success="reviewing"
            data-lcv-to-fail="composing"
            data-lcv-to-interrupted="composing"
            onClick={props.onReview}
          >
            Review
          </Button>
        ) : null}
        {state.flow === "reviewing" ? (
          <Button
            data-lcv-event="handoff"
            data-lcv-from="reviewing"
            data-lcv-to-success="handedOff"
            data-lcv-to-fail="reviewing"
            data-lcv-to-interrupted="reviewing"
            onClick={props.onHandoff}
          >
            Hand off
          </Button>
        ) : null}
        {state.flow === "handedOff" && exported ? (
          <Button onClick={() => props.onCopy(exported.json)}>
            Copy JSON
          </Button>
        ) : null}
      </div>
    </aside>
  );
}

function Words({ value, onChange, onDone }: { id?: string; value: string; onChange: (text: string) => void; onDone: (text: string) => void }) {
  return (
    <Field>
      <FieldLabel>In my words</FieldLabel>
      <Textarea value={value} rows={2} onChange={(event) => onChange(event.target.value)} onBlur={(event) => onDone(event.target.value)} />
    </Field>
  );
}
