import * as S from "@p10ns11y/sdk";
import {
  BotIcon,
  ChevronDownIcon,
  CopyIcon,
  DownloadIcon,
  FileCodeIcon,
  FileTextIcon,
  PackageIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useRef } from "react";
import { useWholeLines } from "@/lib/whole-lines";
import { cn } from "@/lib/utils";
import {
  Button,
  ChoiceGroup,
  ChoiceItem,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Field,
  FieldLabel,
  Separator,
  Textarea,
  type By,
} from "@/ui";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const labelFor = (card: string, choice: string) =>
  card === "type" && S.isAppType(choice)
    ? S.TYPE_LABEL[choice]
    : ((S.isQuestionId(card)
        ? S.QUESTIONS[card].options
        : (S.GAP_RULES.find((g) => g.id === card)?.options ?? [])
      ).find((o) => o.value === choice)?.label ?? choice);

const Words = (p: { value: string; onChange: (t: string) => void; onDone: (t: string) => void }) => (
  <Field>
    <FieldLabel>In my words</FieldLabel>
    <Textarea
      value={p.value}
      rows={2}
      onChange={(e) => p.onChange(e.target.value)}
      onBlur={(e) => p.onDone(e.target.value)}
    />
  </Field>
);

export function HandoffSummary({ handoff }: { handoff: S.Handoff }) {
  const rows: [string, string][] = [
    ["Type", S.isAppType(handoff.template) ? S.TYPE_LABEL[handoff.template] : "Not chosen"],
    ...Object.entries(handoff.answers)
      .filter(([id]) => id !== "what")
      .map(([id, c]): [string, string] => [S.isQuestionId(id) ? S.QUESTIONS[id].prompt : id, labelFor(id, c)]),
    ...(handoff.decisions ?? []).map((d): [string, string] => [
      S.GAP_RULES.find((g) => g.id === d.card)?.prompt ?? d.card,
      labelFor(d.card, d.choice),
    ]),
  ];
  const [sheets, screens] = [handoff.sheets ?? [], handoff.screens ?? []];
  return (
    <div
      data-gem="emerald"
      className="grid gap-3 rounded-xl border border-gem/40 bg-gem-wash/35 p-3.5 text-sm"
      data-lcv="must-show"
    >
      <dl className="cols-main-auto grid gap-x-3 gap-y-1">
        {rows.map(([l, v]) => (
          <div key={l} className="contents">
            <dt className="text-muted-foreground">{l}</dt>
            <dd className="text-right font-medium">{v}</dd>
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
          ? `Still open: ${handoff.open.map((id) => S.GAP_RULES.find((g) => g.id === id)?.prompt ?? id).join(", ")}`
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
const pretty = (json: string) => {
  try {
    return JSON.stringify(JSON.parse(json) as unknown, null, 2);
  } catch {
    return json;
  }
};

type Props = {
  state: S.Snapshot;
  commit: (next: { state: S.Snapshot; error?: string }) => void;
  onClear: () => void;
  onCopy: (text: string) => void;
  onDownload: (filename: string, text: string, mimeType?: string) => void;
  onClose?: () => void;
  handoffExtras?: S.HandoffExtras;
  /** Flow 2 (VIS-10): stage the bundle for the Local agent and open it. Hidden when no agent is hosted. */
  onStartInAgent?: (bundle: S.HandoffBundle) => void;
};

export const BUNDLE_FILENAME = "handoff-bundle.json";

export function QuestionsSidebar({
  state,
  commit,
  onClear,
  onCopy,
  onDownload,
  onClose,
  handoffExtras,
  onStartInAgent,
}: Props) {
  const count = S.progress(state);
  const open = S.openIds(state);
  const decisionOf = (id: string) => state.decisions.find((d) => d.card === id)?.choice ?? null;
  const qId = state.flow === "composing" ? S.nextQuestion(state) : undefined;
  // [SPIKE] Every card at once, prefilled by the decision model. Only real unknowns ask the person.
  const guesses = S.predictBoard(state.text, state.type);
  const needs = state.type ? S.unknownCards(state) : [];
  const cards: {
    id: string;
    prompt: string;
    options: { value: string; label: string }[];
    settled: string | undefined;
    suggested: boolean;
    choose: (v: string, by: By) => { state: S.Snapshot; error?: string };
  }[] = [
    ...S.QUESTION_IDS.map((id) => ({
      id,
      prompt: S.QUESTIONS[id].prompt,
      options: S.QUESTIONS[id].options,
      settled: state.answers[id]?.choice,
      suggested: Boolean(state.suggestions[id]),
      choose: (v: string, by: By) => S.applyAnswer(state, id, v, by),
    })),
    ...S.activeGaps({
      type: state.type,
      answers: {
        ...state.answers,
        ...(!state.answers.hold && S.confident(guesses.hold)
          ? { hold: { choice: guesses.hold.choice, by: "human" as const } }
          : {}),
      },
    }).map((g) => ({
      id: g.id,
      prompt: g.prompt,
      options: g.options,
      settled: decisionOf(g.id) ?? undefined,
      suggested: Boolean(state.suggestions[g.id]),
      choose: (v: string, by: By) => S.applyDecide(state, g.id, v, by),
    })),
  ];
  const card =
    (qId && state.suggestions[qId] ? qId : undefined) ??
    S.QUESTION_IDS.find((id) => state.suggestions[id]) ??
    (state.suggestions.auth ? "auth" : Object.keys(state.suggestions)[0]);
  const pending = card ? state.suggestions[card] : undefined;
  const exported =
    state.flow === "reviewing" || state.flow === "handedOff" ? S.handoffOf(state, handoffExtras) : undefined;
  const wordsDone = (id: S.QuestionId, t: string) => {
    const w = S.applyWords(state, id, t);
    commit(!w.state.answers[id] && t.trim() ? S.applyAnswer(w.state, id, "words", "human") : w);
  };
  // A line cut by the scroll edge or the icon footer shows whole or not at all (INV-023).
  const scroller = useRef<HTMLDivElement>(null);
  useWholeLines(scroller, [state.flow, qId, card, open.length, needs.length, exported?.json]);
  const iconBtns: [boolean, string, typeof XIcon, () => void, Record<string, string>?][] = [
    [Boolean(pending && card), "Dismiss", XIcon, () => card && commit(S.applyDismiss(state, card))],
    [
      Boolean(exported),
      "Copy JSON",
      CopyIcon,
      () => exported && onCopy(exported.json),
      lcv("copy", state.flow, state.flow),
    ],
    [Boolean(exported), "Download JSON", DownloadIcon, () => exported && onDownload("handoff.json", exported.json)],
    [
      Boolean(exported),
      "Download skeleton",
      FileCodeIcon,
      () => exported && onDownload("skeleton.html", exported.skeleton),
    ],
    [
      Boolean(exported?.handoff.systemMermaid),
      "Download Mermaid",
      FileTextIcon,
      () => exported?.handoff.systemMermaid && onDownload("system.mmd", exported.handoff.systemMermaid),
    ],
    [
      state.flow === "handedOff",
      "Clear session",
      Trash2Icon,
      onClear,
      { "data-agent-confirm": "Clears the current session and returns to the start screen" },
    ],
  ];

  return (
    <aside
      className="flex h-full w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xl"
      aria-label="Questions"
    >
      <div
        ref={scroller}
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4"
        data-slot="questions-scroll"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="type-mono-num text-xs text-muted-foreground" data-lcv="must-show">
            {count.answered} of {count.total} answered
          </p>
          {onClose ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1.5 rounded-lg px-2 text-xs text-muted-foreground hover:text-foreground"
              aria-label="Esc, close questions"
              onClick={onClose}
            >
              <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono text-foreground">
                Esc
              </kbd>
              <XIcon className="size-3.5" aria-hidden="true" />
            </Button>
          ) : null}
        </div>
        {state.type && state.flow === "composing" ? (
          <section className="grid gap-4" data-name="all-questions">
            <h2 className="type-display text-2xl" data-lcv="must-show">
              {needs.length
                ? needs.length === 1
                  ? "One thing needs you"
                  : `${needs.length} things need you`
                : "All prefilled"}
            </h2>
            {cards.map((c) => {
              const predicted = !c.settled && !c.suggested && S.confident(guesses[c.id]) ? guesses[c.id] : undefined;
              const value = c.settled ?? predicted?.choice ?? null;
              const unknown = needs.includes(c.id);
              return (
                <div
                  key={c.id}
                  className="grid gap-2"
                  data-card={c.id}
                  data-card-state={
                    c.settled ? "settled" : c.suggested ? "suggested" : predicted ? "predicted" : "unknown"
                  }
                  {...(unknown ? { "data-gem": "peridot" } : {})}
                >
                  <div className="flex min-h-6 items-center justify-between gap-2">
                    <h3 className="text-sm font-medium" data-lcv="must-show">
                      {c.prompt}
                    </h3>
                    <span
                      className="type-mono-num flex min-w-0 items-center truncate text-xs text-muted-foreground"
                      data-slot="card-badge"
                    >
                      {unknown ? (
                        <span className="inline-flex items-center gap-1.5 text-foreground">
                          <span className="size-1.5 rounded-full bg-gem" aria-hidden="true" />
                          Needs you
                          {!S.isQuestionId(c.id) ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 px-2 text-xs"
                              onClick={() => commit(S.applyAsk(state, c.id))}
                            >
                              Ask
                            </Button>
                          ) : null}
                        </span>
                      ) : predicted ? (
                        predicted.cue.length ? (
                          `Predicted from "${predicted.cue[0]}"`
                        ) : (
                          "Predicted"
                        )
                      ) : c.suggested ? (
                        "Agent suggested"
                      ) : null}
                    </span>
                  </div>
                  <ChoiceGroup
                    value={value}
                    onChoose={(v, by) => commit(c.choose(v, by))}
                    aria-label={c.prompt}
                    className="flex flex-wrap gap-1.5"
                  >
                    {c.options.map((o) => (
                      <ChoiceItem
                        key={o.value}
                        value={o.value}
                        className={cn("w-auto min-h-9 py-1.5", predicted && "data-checked:border-dashed")}
                      >
                        {o.label}
                      </ChoiceItem>
                    ))}
                  </ChoiceGroup>
                </div>
              );
            })}
            <Words
              value={state.words.who ?? ""}
              onChange={(t) => commit(S.applyWords(state, "who", t))}
              onDone={(t) => wordsDone("who", t)}
            />
          </section>
        ) : null}
        {pending && card ? (
          <p
            data-gem="amethyst"
            className="flex items-center gap-2 rounded-xl border border-gem/40 bg-gem-wash/60 px-3 py-2 text-sm text-foreground"
          >
            <span className="size-2 shrink-0 rounded-full bg-gem" aria-hidden="true" />
            <span>Agent suggested this. {labelFor(card, pending.choice)}</span>
          </p>
        ) : null}
        {state.flow === "reviewing" ? (
          <section className="grid gap-4">
            <h2 className="type-display text-2xl">{open.length ? "Still open" : "Ready to hand off"}</h2>
            {open.length ? (
              <ul className="grid list-disc gap-1 pl-5 text-sm">
                {open.map((id) => (
                  <li key={id} data-lcv="must-show">
                    {S.GAP_RULES.find((g) => g.id === id)?.prompt ?? id}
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
          <section className="grid min-w-0 gap-4" aria-label="Handoff">
            <h2 className="type-display text-2xl">Handed off</h2>
            <HandoffSummary handoff={exported.handoff} />
            <div className="grid min-w-0 gap-2" data-slot="handoff-actions">
              {onStartInAgent ? (
                <Button
                  className="min-h-11 w-full gap-2"
                  data-agent-confirm="Stages the handoff bundle and opens the Local agent"
                  onClick={() => onStartInAgent(S.buildHandoffBundle(state, handoffExtras))}
                >
                  <BotIcon aria-hidden="true" />
                  Start in agent
                </Button>
              ) : null}
              <Button
                variant="outline"
                className="min-h-11 w-full gap-2"
                onClick={() =>
                  onDownload(
                    BUNDLE_FILENAME,
                    S.bundleArchive(S.buildHandoffBundle(state, handoffExtras, { images: true })),
                    "application/json",
                  )
                }
              >
                <PackageIcon aria-hidden="true" />
                Export handoff
              </Button>
              <p className="text-xs text-muted-foreground">
                One file with the IR JSON, questions and answers, system SVG and Mermaid, sheets, pictures, and prompt.
              </p>
            </div>
            <Collapsible className="min-w-0 text-sm">
              <CollapsibleTrigger className="flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-lg py-1.5 text-left font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
                <span>View JSON</span>
                <ChevronDownIcon
                  className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 in-data-open:rotate-180"
                  aria-hidden="true"
                />
              </CollapsibleTrigger>
              <CollapsibleContent className="min-w-0 pt-2">
                <pre className="max-h-80 w-full min-w-0 overflow-auto rounded-lg bg-muted p-3 font-mono text-xs leading-5 whitespace-pre-wrap break-words">
                  {pretty(exported.json)}
                </pre>
              </CollapsibleContent>
            </Collapsible>
          </section>
        ) : null}
      </div>
      <Separator />
      <div className="flex flex-wrap items-center justify-end gap-2 p-3">
        {iconBtns.map(([show, label, Icon, onClick, extra]) =>
          show ? (
            <Button
              key={label}
              variant="outline"
              size="icon"
              aria-label={label}
              title={label}
              {...extra}
              onClick={onClick}
            >
              <Icon />
            </Button>
          ) : null,
        )}
        {state.flow !== "composing" ? (
          <Button variant="outline" className="mr-auto" onClick={() => commit(S.applyFlow(state, "EDIT"))}>
            Back
          </Button>
        ) : null}
        {pending && card ? (
          <>
            <Button
              variant="outline"
              onClick={() =>
                commit(
                  S.applyDismiss(
                    S.applyAddItem(state, state.activeSheet, {
                      kind: "note",
                      text: labelFor(card, pending.choice),
                      at: { x: 48, y: 48 },
                    }).state,
                    card,
                  ),
                )
              }
            >
              On the board
            </Button>
            <Button {...lcv("confirm", "options", "idle")} onClick={() => commit(S.applyConfirm(state, card))}>
              Confirm
            </Button>
          </>
        ) : null}
        {state.flow === "composing" && state.type ? (
          <Button
            variant="outline"
            {...lcv("review", "composing", "reviewing")}
            onClick={() => commit(S.applyFlow(S.applyPredictions(state), "REVIEW"))}
          >
            Review
          </Button>
        ) : null}
        {state.flow === "reviewing" ? (
          <Button
            {...lcv("handoff", "reviewing", "handedOff")}
            data-agent-confirm="Hands off this specification to build the app"
            onClick={() => commit(S.applyFlow(state, "HANDOFF"))}
          >
            Hand off
          </Button>
        ) : null}
      </div>
    </aside>
  );
}
