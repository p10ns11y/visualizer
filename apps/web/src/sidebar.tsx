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
  type QuestionId,
  type Snapshot,
} from "@p10ns11y/sdk";
import type { ReactNode } from "react";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldControl, FieldLabel } from "@ui-sdk/react/field";
import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";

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
    <div className="tweak">
      <h3 className="tweak-prompt">{props.label}</h3>
      <RadioGroup
        value={props.value}
        onValueChange={(value, details) => {
          if (!value) return;
          props.onChange(value, details.source === "agent" ? "agent" : "human");
        }}
        aria-label={props.label}
      >
        <div className="choices">
          {props.options.map((option) => (
            <Radio key={option.value} value={option.value} className="choice">
              <RadioIndicator className="mark" />
              {option.label}
            </Radio>
          ))}
        </div>
      </RadioGroup>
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

export function Sidebar(props: Props) {
  const { state } = props;
  const count = progress(state);
  const open = openIds(state);
  const questionId = state.flow === "composing" ? nextQuestion(state) : undefined;
  const question = questionId ? QUESTIONS[questionId] : undefined;
  const suggestionCard = questionId && state.suggestions[questionId] ? questionId : state.suggestions.auth ? "auth" : undefined;
  const pending = suggestionCard ? state.suggestions[suggestionCard] : undefined;
  const exported = state.flow === "reviewing" || state.flow === "handedOff" ? handoffOf(state) : undefined;

  return (
    <aside className="sidebar" aria-label="Questions">
      <div className="sidebar-body">
      <p className="count" data-lcv="must-show">
        {count.answered} of {count.total} answered
      </p>
      {question ? (
        <section>
          <h2 className="question" data-lcv="must-show">
            {question.prompt}
          </h2>
          <RadioGroup
            value={state.answers[question.id]?.choice ?? null}
            onValueChange={(value, details) => {
              if (!value) return;
              props.onAnswer(question.id, value, details.source === "agent" ? "agent" : "human");
            }}
            aria-label={question.prompt}
          >
            <div className="choices">
              {question.options.map((option) => (
                <Radio key={option.value} value={option.value} className="choice">
                  <RadioIndicator className="mark" />
                  {option.label}
                </Radio>
              ))}
            </div>
          </RadioGroup>
          <Field>
            <FieldLabel>In my words</FieldLabel>
            <FieldControl
              render={
                <textarea
                  className="words"
                  value={state.words[question.id] ?? ""}
                  onChange={(event) => props.onWords(question.id, event.target.value)}
                  onBlur={(event) => props.onWordsDone(question.id, event.target.value)}
                />
              }
            />
          </Field>
        </section>
      ) : null}
      {!question && state.type && state.flow === "composing" ? (
        <section>
          <h2 className="question">Settled</h2>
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
          <Field>
            <FieldLabel>In my words</FieldLabel>
            <FieldControl
              render={
                <textarea
                  className="words"
                  value={state.words.who ?? ""}
                  onChange={(event) => props.onWords("who", event.target.value)}
                  onBlur={(event) => props.onWordsDone("who", event.target.value)}
                />
              }
            />
          </Field>
        </section>
      ) : null}
      {state.flow === "composing" && question
        ? GAP_RULES.filter((gap) => open.includes(gap.id)).map((gap) => (
            <section key={gap.id} className="gap">
              <h3 data-lcv="must-show">{gap.prompt}</h3>
              <p className="mono">Open</p>
              <RadioGroup
                value={state.decisions.find((decision) => decision.card === gap.id)?.choice ?? null}
                onValueChange={(value, details) => {
                  if (!value) return;
                  props.onDecide(gap.id, value, details.source === "agent" ? "agent" : "human");
                }}
                aria-label={gap.prompt}
              >
                <div className="choices">
                  {gap.options.map((option) => (
                    <Radio key={option.value} value={option.value} className="choice">
                      <RadioIndicator className="mark" />
                      {option.label}
                    </Radio>
                  ))}
                </div>
              </RadioGroup>
              <Button className="quiet" onClick={() => props.onAsk(gap.id)}>
                Ask
              </Button>
            </section>
          ))
        : null}
      {pending && suggestionCard ? (
        <p className="suggest">
          Agent suggested this. {labelFor(suggestionCard, pending.choice)}
        </p>
      ) : null}
      {state.flow === "reviewing" ? (
        <section>
          <h2 className="question">{open.length ? "Still open" : "Ready to hand off"}</h2>
          {open.length ? (
            <ul>
              {open.map((id) => (
                <li key={id} data-lcv="must-show">
                  {GAP_RULES.find((gap) => gap.id === id)?.prompt ?? id}
                </li>
              ))}
            </ul>
          ) : (
            <p className="status">Every question has an answer. Hand off, or go back to change something.</p>
          )}
        </section>
      ) : null}
      {state.flow === "handedOff" && exported ? (
        <section>
          <h2 className="question">Handoff</h2>
          <pre className="json" data-lcv="must-show">
            {readableJson(exported.json)}
          </pre>
        </section>
      ) : null}
      <div className="folds">
        <details>
          <summary>SDK</summary>
          <p>createVisualizer() from @p10ns11y/sdk</p>
        </details>
        <details>
          <summary>MCP</summary>
          <p>visualizer start mcp</p>
          <p>stdio, no port</p>
        </details>
        <details>
          <summary>ACP</summary>
          <p>A harness starts from this machine after you pick one.</p>
          <p>No harness is configured.</p>
          <p>127.0.0.1:4317</p>
        </details>
      </div>
      </div>
      <div className="row actions">
        {pending && suggestionCard ? (
          <Button className="icon-button" aria-label="Dismiss" title="Dismiss" onClick={() => props.onDismiss(suggestionCard)}>
            <DismissIcon />
          </Button>
        ) : null}
        {exported && state.flow !== "handedOff" ? (
          <Button
            className="icon-button"
            aria-label="Copy"
            title="Copy"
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
          <Button className="icon-button" aria-label="Download" title="Download" onClick={() => props.onDownload("handoff.json", exported.json)}>
            <DownloadIcon />
          </Button>
        ) : null}
        {exported ? (
          <Button className="icon-button" aria-label="Download skeleton" title="Download skeleton" onClick={() => props.onDownload("skeleton.html", exported.skeleton)}>
            <SkeletonIcon />
          </Button>
        ) : null}
        {state.flow === "handedOff" ? (
          <Button className="icon-button" aria-label="Clear session" title="Clear session" onClick={props.onClear}>
            <ClearIcon />
          </Button>
        ) : null}
        {state.flow !== "composing" ? (
          <Button className="quiet" onClick={props.onEdit}>
            Back
          </Button>
        ) : null}
        {pending && suggestionCard ? (
          <Button className="quiet" onClick={() => props.onBoard(suggestionCard, labelFor(suggestionCard, pending.choice))}>
            On the board
          </Button>
        ) : null}
        {pending && suggestionCard ? (
          <Button
            className="primary"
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
            className="primary"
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
            className="primary"
            data-lcv-event="handoff"
            data-lcv-from="reviewing"
            data-lcv-to-success="handedOff"
            data-lcv-to-fail="reviewing"
            data-lcv-to-interrupted="reviewing"
            onClick={props.onHandoff}
          >
            Handoff
          </Button>
        ) : null}
        {state.flow === "handedOff" && exported ? (
          <Button className="primary" onClick={() => props.onCopy(exported.json)}>
            Copy
          </Button>
        ) : null}
      </div>
    </aside>
  );
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

function DismissIcon() {
  return (
    <Icon>
      <path d="M6 6l12 12M18 6L6 18" />
    </Icon>
  );
}

function CopyIcon() {
  return (
    <Icon>
      <rect x="8" y="8" width="11" height="11" rx="2" />
      <path d="M5 15V5h10" />
    </Icon>
  );
}

function DownloadIcon() {
  return (
    <Icon>
      <path d="M12 4v10" />
      <path d="M8 10l4 4 4-4" />
      <path d="M5 19h14" />
    </Icon>
  );
}

function SkeletonIcon() {
  return (
    <Icon>
      <path d="M8 7h8M8 12h8M8 17h5" />
      <rect x="4" y="3" width="16" height="18" rx="2" />
    </Icon>
  );
}

function ClearIcon() {
  return (
    <Icon>
      <path d="M5 7h14" />
      <path d="M9 7V5h6v2" />
      <path d="M7 7l1 13h8l1-13" />
    </Icon>
  );
}
