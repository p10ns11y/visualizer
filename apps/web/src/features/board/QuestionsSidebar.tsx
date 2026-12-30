import * as S from "@p10ns11y/sdk";
import {
  BotIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  DownloadIcon,
  FileCodeIcon,
  FileTextIcon,
  PackageIcon,
  SparklesIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useBoardPredictions } from "@/lib/predictClient";
import { measureLogBlockHeight } from "@/lib/pretextLayout";
import { useWholeLines } from "@/lib/whole-lines";
import {
  Badge,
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

const SOURCE_LABEL: Record<S.PredictionSource, string> = {
  rule: "Rule",
  "decision-model": "Decision model",
  "si-acp": "SI · ACP",
  mcp: "MCP",
};

const Choices = (p: {
  label: string;
  value: string | null;
  predictedChoice?: string;
  options: { value: string; label: string }[];
  cols?: boolean;
  onChange: (v: string, by: By) => void;
}) => (
  <ChoiceGroup
    value={p.value}
    onChoose={p.onChange}
    aria-label={p.label}
    className={p.cols ? "grid-cols-2" : undefined}
  >
    {p.options.map((o) => {
      const isPredicted = !p.value && p.predictedChoice === o.value;
      return (
        <ChoiceItem
          key={o.value}
          value={o.value}
          className={isPredicted ? "border-dashed border-gem/65 bg-gem-wash/30" : undefined}
        >
          {o.label}
        </ChoiceItem>
      );
    })}
  </ChoiceGroup>
);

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
  const qId = state.flow === "composing" ? S.nextQuestion(state) : undefined;
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const toggleReveal = (id: string) =>
    setExpandedIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const predictions = useBoardPredictions(state);
  // Reflow-free height estimate via @chenglou/pretext for the prediction summary note.
  const prefillNoteMinHeight = useMemo(() => {
    const sample =
      predictions.unknownCards.length > 0
        ? `${predictions.prefilledCount} prefilled · ${predictions.unknownCards.length} real unknown awaiting your choice`
        : "Every open question is prefilled — override any choice or review right away.";
    return measureLogBlockHeight(sample, 280, '400 12px "Inter Variable", sans-serif', 16, 12).height;
  }, [predictions.prefilledCount, predictions.unknownCards.length]);
  const card =
    (qId && state.suggestions[qId] ? qId : undefined) ??
    S.QUESTION_IDS.find((id) => state.suggestions[id]) ??
    (state.suggestions.auth ? "auth" : Object.keys(state.suggestions)[0]);
  const pending = card ? state.suggestions[card] : undefined;
  const exported =
    state.flow === "reviewing" || state.flow === "handedOff" ? S.handoffOf(state, handoffExtras) : undefined;
  const decisionOf = (id: string) => state.decisions.find((d) => d.card === id)?.choice ?? null;
  const wordsDone = (id: S.QuestionId, t: string) => {
    const w = S.applyWords(state, id, t);
    commit(!w.state.answers[id] && t.trim() ? S.applyAnswer(w.state, id, "words", "human") : w);
  };
  // A line cut by the scroll edge or the icon footer shows whole or not at all (INV-023).
  const scroller = useRef<HTMLDivElement>(null);
  useWholeLines(scroller, [
    state.flow,
    qId,
    card,
    open.length,
    exported?.json,
    predictions.prefilledCount,
    expandedIds.length,
  ]);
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
          <section className="grid gap-4" data-slot="prefilled-questions">
            {predictions.prefilledCount > 0 || predictions.unknownCards.length > 0 ? (
              <div
                data-gem={predictions.unknownCards.length > 0 ? "peridot" : "aquamarine"}
                data-slot="prefill-summary"
                style={{ minHeight: prefillNoteMinHeight }}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gem/45 bg-gem-wash/40 px-3 py-2 text-xs text-foreground"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <SparklesIcon className="size-3.5 shrink-0 text-gem" aria-hidden="true" />
                  <span className="truncate">
                    {predictions.prefilledCount > 0
                      ? `${predictions.prefilledCount} prefilled`
                      : "All inferable answers settled"}
                    {predictions.unknownCards.length > 0
                      ? ` · ${predictions.unknownCards.length} real unknown`
                      : " · no waits"}
                  </span>
                </span>
                {predictions.prefilledCount > 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 rounded-lg px-2 text-xs"
                    onClick={() => {
                      const applied = S.applyHighConfidencePredictions(state, predictions);
                      if (applied.applied.length > 0) commit({ state: applied.state });
                    }}
                  >
                    <CheckIcon className="size-3" aria-hidden="true" />
                    Accept predicted
                  </Button>
                ) : null}
              </div>
            ) : null}
            <h2 className="type-display text-2xl" data-lcv="must-show">
              {qId ? "Prefilled questions" : "Settled"}
            </h2>
            {predictions.gaps.map((gapField) => {
              const g = S.gapById(gapField.card);
              if (!g) return null;
              const settledDecision = decisionOf(g.id);
              const isOpen = open.includes(g.id) || !settledDecision;
              const revealed = !qId || gapField.needsHuman || isOpen || expandedIds.includes(g.id);
              if (!revealed) return null;
              return (
                <section
                  key={g.id}
                  data-gem={gapField.needsHuman && isOpen ? "peridot" : "aquamarine"}
                  data-gap-id={g.id}
                  data-reveal={gapField.needsHuman && isOpen ? "unknown" : "expanded"}
                  data-needs-human={gapField.needsHuman && isOpen ? "true" : "false"}
                  className="grid gap-2.5 rounded-xl border border-dashed border-gem/60 bg-gem-wash/35 p-3.5 transition-colors duration-200 ease-(--ease-gem)"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-medium text-foreground" data-lcv="must-show">
                      {g.prompt}
                    </h3>
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-foreground">
                      <span className="size-1.5 rounded-full bg-gem" aria-hidden="true" />
                      {settledDecision
                        ? "Settled"
                        : gapField.needsHuman
                          ? "Needs input"
                          : `${gapField.choiceLabel} · ${SOURCE_LABEL[gapField.source]}`}
                    </span>
                  </div>
                  {!settledDecision ? <p className="text-xs text-muted-foreground">{gapField.reason}</p> : null}
                  <Choices
                    cols
                    label={g.prompt}
                    value={settledDecision}
                    predictedChoice={!gapField.needsHuman ? gapField.choice : undefined}
                    options={g.options}
                    onChange={(v, by) => commit(S.applyDecide(state, g.id, v, by))}
                  />
                  {isOpen && open.includes(g.id) ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="justify-self-start"
                      onClick={() => commit(S.applyAsk(state, g.id))}
                    >
                      Ask
                    </Button>
                  ) : null}
                </section>
              );
            })}
            {/* Progressive reveal (from PR 259): expand the active/unknown question immediately and keep
                remaining inferable or settled questions collapsed to calm 1-line override rows until needed. */}
            {S.QUESTION_IDS.map((id) => {
              const field = predictions.questions[id];
              const settledValue = state.answers[id]?.choice ?? null;
              const isActive = qId === id;
              const isExpanded = !qId || isActive || field.needsHuman || expandedIds.includes(id);

              if (!isExpanded) {
                return (
                  <div
                    key={id}
                    data-gem={settledValue ? "emerald" : "aquamarine"}
                    data-question-id={id}
                    data-reveal="collapsed"
                    data-needs-human="false"
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-background/60 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{S.QUESTIONS[id].prompt}</p>
                      <p className="truncate text-muted-foreground">
                        {settledValue
                          ? labelFor(id, settledValue)
                          : `${field.choiceLabel} · ${SOURCE_LABEL[field.source]}`}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 shrink-0 px-2 text-xs text-muted-foreground hover:text-foreground"
                      aria-expanded="false"
                      aria-label={`Override ${S.QUESTIONS[id].prompt}`}
                      onClick={() => toggleReveal(id)}
                    >
                      {settledValue ? "Edit" : "Override"}
                    </Button>
                  </div>
                );
              }

              return (
                <div
                  key={id}
                  data-gem={field.needsHuman ? "peridot" : "aquamarine"}
                  data-question-id={id}
                  data-reveal={isActive ? "active" : "expanded"}
                  data-needs-human={field.needsHuman ? "true" : "false"}
                  className="grid gap-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <h3 className="text-sm font-medium">{S.QUESTIONS[id].prompt}</h3>
                    {!settledValue ? (
                      <Badge variant="secondary" className="text-micro h-5 gap-1 px-1.5 font-mono" title={field.reason}>
                        {field.needsHuman ? "Needs input" : `${field.choiceLabel} · ${SOURCE_LABEL[field.source]}`}
                      </Badge>
                    ) : null}
                  </div>
                  <Choices
                    cols
                    label={S.QUESTIONS[id].prompt}
                    value={settledValue}
                    predictedChoice={!field.needsHuman ? field.choice : undefined}
                    options={S.QUESTIONS[id].options}
                    onChange={(c, by) => commit(S.applyAnswer(state, id, c, by))}
                  />
                </div>
              );
            })}
            <Words
              value={state.words[qId ?? "who"] ?? ""}
              onChange={(t) => commit(S.applyWords(state, qId ?? "who", t))}
              onDone={(t) => wordsDone(qId ?? "who", t)}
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
            onClick={() => commit(S.applyFlow(state, "REVIEW"))}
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
