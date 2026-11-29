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
  type WhatKind,
} from "@visualizer/core";
import { FrameChrome } from "./motion/chrome.js";
import { AskMark } from "./ask-mark.js";
import { GapCards } from "./ui/gap-card.js";
import { FrameNodeView, PreviewFrame } from "./ui/preview-frame.js";
import { QuestionChip, QuestionChipGroup } from "./ui/question-chip.js";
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
}: {
  answers: Answers;
  onAnswer: (id: QuestionId, value: string) => void;
}) {
  return (
    <>
      <p className="micro">Questions · {questions.length}</p>
      {questions.map((question) => {
        const current = answers[question.id];
        return (
        <div className="question" key={question.id}>
          <p className="prompt" id={`${question.id}-prompt`}>
            {question.prompt}
          </p>
          <QuestionChipGroup
            aria-labelledby={`${question.id}-prompt`}
            value={current === undefined ? [] : [current]}
            onValueChange={(next) => {
              const picked = next[0];
              if (picked === undefined) return;
              onAnswer(question.id, picked);
            }}
          >
            {question.options.map((option) => (
              <QuestionChip key={option.value} value={option.value}>
                {option.label}
              </QuestionChip>
            ))}
          </QuestionChipGroup>
        </div>
        );
      })}
    </>
  );
}

function LiveFrame({
  answers,
  gaps,
  loading = false,
  moment = "",
}: {
  answers: Answers;
  gaps: readonly Gap[];
  loading?: boolean;
  moment?: string;
}) {
  const known = answers.what !== undefined;
  const template = known ? templateFor(answers.what as WhatKind) : undefined;
  const title = template?.title ?? "Waiting for a first answer.";
  const label = whatLabel(answers.what);
  return (
    <>
      <p className="micro">{label === "" ? "Live mockup" : `Live mockup · ${label}`}</p>
      <FrameChrome>
        <PreviewFrame
          chrome={template?.chrome ?? "empty"}
          url={template?.url ?? ""}
          wire={answers.what ?? "empty"}
          sprites={answers.what === "game"}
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
      </FrameChrome>
    </>
  );
}

export function PreviewColumn({
  answers,
  gaps,
  cards,
  onSettle,
  loading = false,
  moment = "",
}: {
  answers: Answers;
  gaps: readonly Gap[];
  cards: readonly ListedGap[];
  onSettle: (id: DecisionId) => void;
  loading?: boolean;
  moment?: string;
}) {
  return (
    <>
      <LiveFrame answers={answers} gaps={gaps} loading={loading} moment={moment} />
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
  onSettle,
  loading = false,
  moment = "",
}: {
  answers: Answers;
  chips?: Answers;
  gaps: readonly Gap[];
  cards: readonly ListedGap[];
  onAnswer: (id: QuestionId, value: string) => void;
  onSettle: (id: DecisionId) => void;
  loading?: boolean;
  moment?: string;
}) {
  return (
    <div className="ask" data-ask="true">
      <div className="questions" data-questions="true">
        <p className="micro">Questions · {questions.length}</p>
        <QuestionStepper answers={chips} onAnswer={onAnswer} />
      </div>
      <div className="preview" data-preview={answers.what ?? "empty"}>
        <LiveFrame answers={answers} gaps={gaps} loading={loading} moment={moment} />
      </div>
      <div className="ask-gaps">
        <GapCards gaps={cards} answers={answers} onSettle={onSettle} />
      </div>
    </div>
  );
}
