import {
  encodeAnswers,
  encodeGaps,
  questions,
  templateFor,
  type Answers,
  type DecisionId,
  type Gap,
  type QuestionId,
  type WhatKind,
} from "@visualizer/core";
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

function LiveFrame({ answers, gaps }: { answers: Answers; gaps: readonly Gap[] }) {
  const known = answers.what !== undefined;
  const template = known ? templateFor(answers.what as WhatKind) : undefined;
  const title = template?.title ?? "Waiting for a first answer.";
  const label = whatLabel(answers.what);
  return (
    <>
      <p className="micro">{label === "" ? "Live mockup" : `Live mockup · ${label}`}</p>
      <PreviewFrame
        chrome={template?.chrome ?? "empty"}
        url={template?.url ?? ""}
        wire={answers.what ?? "empty"}
        sprites={answers.what === "game"}
      >
        <AskMark answers={encodeAnswers(answers)} gaps={encodeGaps(gaps)}>
          {title}
        </AskMark>
        {template?.nodes.map((node, index) => (
          <FrameNodeView key={`${node.kind}-${index}`} node={node} />
        ))}
      </PreviewFrame>
    </>
  );
}

export function PreviewColumn({
  answers,
  gaps,
  onSettle,
}: {
  answers: Answers;
  gaps: readonly Gap[];
  onSettle: (id: DecisionId) => void;
}) {
  return (
    <>
      <LiveFrame answers={answers} gaps={gaps} />
      <GapCards gaps={gaps} answers={answers} onSettle={onSettle} />
    </>
  );
}

export function AskView({
  answers,
  gaps,
  onAnswer,
  onSettle,
}: {
  answers: Answers;
  gaps: readonly Gap[];
  onAnswer: (id: QuestionId, value: string) => void;
  onSettle: (id: DecisionId) => void;
}) {
  return (
    <div className="ask" data-ask="true">
      <div className="questions" data-questions="true">
        <p className="micro">Questions · {questions.length}</p>
        <QuestionStepper answers={answers} onAnswer={onAnswer} />
      </div>
      <div className="preview" data-preview={answers.what ?? "empty"}>
        <LiveFrame answers={answers} gaps={gaps} />
      </div>
      <div className="ask-gaps">
        <GapCards gaps={gaps} answers={answers} onSettle={onSettle} />
      </div>
    </div>
  );
}
