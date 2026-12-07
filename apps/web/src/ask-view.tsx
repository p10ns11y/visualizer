import {
  encodeAnswers,
  encodeGaps,
  questions,
  templateFor,
  type Answers,
  type DecisionId,
  type Gap,
  type ListedGap,
  type QuestionId,
  knownAnswer,
  exportWords,
} from "@visualizer/core";
import type { ReactNode } from "react";
import { FrameChrome } from "./motion/chrome.js";
import { AskMark } from "./ask-mark.js";
import { FitMockup } from "./ui/fit-mock.js";
import { GapCards } from "./ui/gap-card.js";
import { FrameNodeView, PreviewFrame } from "./ui/preview-frame.js";
import { RoutingPanel, RoutingShell, RoutingTrigger } from "./ui/decision-card.js";
import { QuestionStepper } from "./ui/question-stepper.js";

function whatLabel(value: string | undefined): string {
  if (value === undefined) return "";
  for (const question of questions) {
    if (question.id !== "what") continue;
    for (const option of question.options) {
      if (option.value === value) return option.label;
    }
  }
  return "";
}

export function QuestionColumn({
  answers,
  onAnswer,
  onWords,
}: {
  answers: Answers;
  onAnswer: (id: QuestionId, value: string) => void;
  onWords: (id: QuestionId, text: string) => void;
}) {
  return (
    <>
      <p className="micro">Questions · {questions.length}</p>
      <QuestionStepper answers={answers} onAnswer={onAnswer} onWords={onWords} />
    </>
  );
}

const quoteLabels: Record<QuestionId, string> = { what: "What", who: "Who", hold: "Hold", reach: "Reach" };

export function OwnQuotes({ answers }: { answers: Answers }) {
  const words = exportWords(answers);
  const ids = questions.map((question) => question.id).filter((id) => words[id] !== undefined);
  if (ids.length === 0) return null;
  return (
    <div data-slot="own-quotes">
      {ids.map((id) => (
        <figure data-quote={id} key={id}>
          <figcaption>{quoteLabels[id]}</figcaption>
          <blockquote tabIndex={0} aria-label={`Your words for ${quoteLabels[id]}`}>
            {words[id]}
          </blockquote>
        </figure>
      ))}
    </div>
  );
}

function LiveFrame({
  answers,
  gaps,
  loading = false,
  moment = "",
  fit = false,
}: {
  answers: Answers;
  gaps: readonly Gap[];
  loading?: boolean;
  moment?: string;
  fit?: boolean;
}) {
  const what = knownAnswer("what", answers.what?.choice);
  const template = what !== undefined ? templateFor(what) : undefined;
  const title = template?.title ?? "Waiting for a first answer.";
  const label = whatLabel(answers.what?.choice);
  return (
    <>
      <p className="micro">{label === "" ? "Live mockup" : `Live mockup · ${label}`}</p>
      <FrameBlock fit={fit} fitKey={what ?? (answers.what !== undefined ? "text" : "empty")}>
        <PreviewFrame
          chrome={template?.chrome ?? "empty"}
          url={template?.url ?? ""}
          wire={what ?? (answers.what !== undefined ? "text" : "empty")}
          sprites={what === "game"}
          loading={loading}
          moment={moment}
        >
          <AskMark answers={encodeAnswers(answers)} gaps={encodeGaps(gaps)}>
            {title}
          </AskMark>
          {template?.nodes.map((node, index) => (
            <FrameNodeView key={`${node.kind}-${index}`} node={node} />
          ))}
        </PreviewFrame>
      </FrameBlock>
      <OwnQuotes answers={answers} />
    </>
  );
}

function FrameBlock({ fit, fitKey, children }: { fit: boolean; fitKey: string; children: ReactNode }) {
  const frame = <FrameChrome>{children}</FrameChrome>;
  if (!fit) return frame;
  return <FitMockup key={fitKey}>{frame}</FitMockup>;
}

export function PreviewColumn({
  answers,
  gaps,
  cards,
  onSettle,
  loading = false,
  moment = "",
  fit = false,
}: {
  answers: Answers;
  gaps: readonly Gap[];
  cards: readonly ListedGap[];
  onSettle: (id: DecisionId) => void;
  loading?: boolean;
  moment?: string;
  fit?: boolean;
}) {
  return (
    <>
      <LiveFrame answers={answers} gaps={gaps} loading={loading} moment={moment} fit={fit} />
      <GapCards gaps={cards} answers={answers} onSettle={onSettle} />
    </>
  );
}

export function AskView({
  answers,
  chips = answers,
  gaps,
  cards,
  onAnswer,
  onWords,
  onSettle,
  loading = false,
  moment = "",
}: {
  answers: Answers;
  chips?: Answers;
  gaps: readonly Gap[];
  cards: readonly ListedGap[];
  onAnswer: (id: QuestionId, value: string) => void;
  onWords: (id: QuestionId, text: string) => void;
  onSettle: (id: DecisionId) => void;
  loading?: boolean;
  moment?: string;
}) {
  const what = knownAnswer("what", answers.what?.choice);
  const hasGaps = cards.length > 0;
  return (
    <RoutingShell answers={answers} hasGaps={hasGaps}>
      <div className="ask" data-ask="true">
        <div className="preview" data-preview={what ?? (answers.what !== undefined ? "text" : "empty")}>
          <LiveFrame answers={answers} gaps={gaps} loading={loading} moment={moment} />
        </div>
        <div className="ask-body">
          <div className="questions" data-questions="true">
            <p className="micro">Questions · {questions.length}</p>
            <QuestionStepper answers={chips} onAnswer={onAnswer} onWords={onWords} />
            {hasGaps ? null : (
              <div className="questions-foot">
                <RoutingTrigger place="chrome" />
              </div>
            )}
          </div>
          <div className="ask-gaps">
            <GapCards gaps={cards} answers={answers} onSettle={onSettle} />
            <RoutingTrigger place="inline" />
            <RoutingPanel />
          </div>
        </div>
      </div>
    </RoutingShell>
  );
}
