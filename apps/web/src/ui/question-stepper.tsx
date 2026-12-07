import { ownChoice, questions, wordsOf, type Answers, type QuestionId } from "@visualizer/core";
import { createContext, useContext, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { NoteField } from "./note-field.js";
import { QuestionChoices } from "./question-choice.js";

const ownPlaceholder: Record<QuestionId, string> = {
  what: "Describe it as fully as you like.",
  who: "Say who it is for.",
  hold: "Say what it has to hold.",
  reach: "Say how people reach it.",
};

const ownLabelFor: Record<QuestionId, string> = {
  what: "Describe what you are making",
  who: "Describe who it is for",
  hold: "Describe what it should hold",
  reach: "Describe how people open it",
};

type FocusEdge = "start" | "end" | "prev" | "next" | null;

type QuestionStepValue = {
  step: number;
  count: number;
  slide: "none" | "forward" | "back";
  move: (delta: number, focus?: FocusEdge) => void;
};

const QuestionStepContext = createContext<QuestionStepValue | null>(null);

function focusRadio(where: FocusEdge, radios: Element[]): Element | undefined {
  switch (where) {
    case "end":
      return radios[radios.length - 1];
    case "start":
    case "prev":
    case "next":
      return radios[0];
    case null:
      return undefined;
    default: {
      const unreachable: never = where;
      return unreachable;
    }
  }
}

function useQuestionStep(): QuestionStepValue {
  const value = useContext(QuestionStepContext);
  if (value === null) throw new Error("Question step is missing");
  return value;
}

function narrowScreen(): boolean {
  return window.matchMedia("(max-width: 720px)").matches;
}

export function useStepIndex(): number {
  return useContext(QuestionStepContext)?.step ?? 0;
}

export function useStepReset(): () => void {
  const value = useContext(QuestionStepContext);
  return () => value?.move(-value.count);
}

export function QuestionStepProvider({ children }: { children: ReactNode }) {
  const [step, setStep] = useState(0);
  const [slide, setSlide] = useState<"none" | "forward" | "back">("none");
  const stepRef = useRef(0);
  const pendingFocus = useRef<FocusEdge>(null);
  const count = questions.length;

  function move(delta: number, focus: FocusEdge = null) {
    const previous = stepRef.current;
    const next = Math.min(count - 1, Math.max(0, previous + delta));
    if (next === previous) return;
    pendingFocus.current = focus;
    stepRef.current = next;
    setSlide(next > previous ? "forward" : "back");
    setStep(next);
  }

  const value = { step, count, slide, move };
  return (
    <QuestionStepContext.Provider value={value}>
      <QuestionStepFocus step={step} pendingFocus={pendingFocus} />
      {children}
    </QuestionStepContext.Provider>
  );
}

function QuestionStepFocus({
  step,
  pendingFocus,
}: {
  step: number;
  pendingFocus: { current: FocusEdge };
}) {
  useEffect(() => {
    const where = pendingFocus.current;
    pendingFocus.current = null;
    if (where === null) return;
    const group = document.querySelector(`[data-slot="question-stepper"] [data-step-index="${step}"]`);
    if (where === "prev" || where === "next") {
      const tabbable = group?.querySelector("[role='radio'][tabindex='0']");
      const fallback = group?.querySelector("[role='radio']");
      const chip = tabbable ?? fallback;
      if (chip instanceof HTMLElement) {
        chip.focus();
        return;
      }
    }
    if (group === null) return;
    const radios = [...group.querySelectorAll("[role='radio']")];
    const target = focusRadio(where, radios);
    if (target instanceof HTMLElement) target.focus();
  }, [pendingFocus, step]);
  return null;
}

function swipeDelta(event: ReactPointerEvent<HTMLElement>, origin: { current: { x: number; y: number } | null }): number {
  const start = origin.current;
  origin.current = null;
  if (start === null || !narrowScreen()) return 0;
  const dx = event.clientX - start.x;
  const dy = event.clientY - start.y;
  if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

export function QuestionStepper({
  answers,
  onAnswer,
  onWords,
}: {
  answers: Answers;
  onAnswer: (id: QuestionId, value: string) => void;
  onWords: (id: QuestionId, text: string) => void;
}) {
  const { step, count, move, slide } = useQuestionStep();
  const [focusOwn, setFocusOwn] = useState<QuestionId | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);

  function onKeyDownCapture(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    if (!narrowScreen()) return;
    const current = event.currentTarget.querySelector("[data-current='true']");
    if (current === null) return;
    const radios = [...current.querySelectorAll("[role='radio']")];
    const active = document.activeElement;
    const index = radios.findIndex(
      (radio) => radio === active || (active instanceof Node && radio.contains(active)),
    );
    if (index < 0) return;
    const forward = event.key === "ArrowRight" && index === radios.length - 1;
    const back = event.key === "ArrowLeft" && index === 0;
    if (!forward && !back) return;
    event.preventDefault();
    event.stopPropagation();
    move(forward ? 1 : -1, forward ? "start" : "end");
  }

  function onPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (!narrowScreen()) return;
    const target = event.target;
    if (target instanceof Element && target.closest(".chip-scroller, [data-slot='note-field']") !== null) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    origin.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerUp(event: ReactPointerEvent<HTMLElement>) {
    const delta = swipeDelta(event, origin);
    if (delta !== 0) move(delta);
  }

  return (
    <div
      data-slot="question-stepper"
      data-step={step}
      data-steps={count}
      data-slide={slide}
      onKeyDownCapture={onKeyDownCapture}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
    >
      {questions.map((question, index) => {
        const current = answers[question.id]?.choice;
        return (
          <div
            className="question"
            data-current={index === step ? "true" : "false"}
            data-step-index={index}
            data-question={question.id}
            key={question.id}
          >
            <div className="question-line">
              <p className="prompt" id={`${question.id}-prompt`}>
                {question.prompt}
              </p>
              <div className="chip-scroller">
                <QuestionChoices
                  labelledBy={`${question.id}-prompt`}
                  value={current}
                  options={question.options}
                  onChoose={(picked, event) => {
                    if (picked === ownChoice && event?.type === "click") setFocusOwn(question.id);
                    onAnswer(question.id, picked);
                  }}
                />
              </div>
              {current === ownChoice ? (
                <NoteField
                  label={ownLabelFor[question.id]}
                  placeholder={ownPlaceholder[question.id]}
                  value={wordsOf(answers, question.id)}
                  onChange={(text) => onWords(question.id, text)}
                  focusOnMount={focusOwn === question.id}
                  onFocused={() => setFocusOwn(null)}
                  note={question.id}
                />
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function QuestionStepBar() {
  const { step, count, move } = useQuestionStep();
  const origin = useRef<{ x: number; y: number } | null>(null);

  function onKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      move(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      move(-1);
    }
  }

  function onPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (!narrowScreen()) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    origin.current = { x: event.clientX, y: event.clientY };
    const target = event.target;
    const button = target instanceof Element ? target.closest("button") : null;
    const cap = button instanceof HTMLElement ? button : event.currentTarget;
    cap.setPointerCapture(event.pointerId);
  }

  function onPointerUp(event: ReactPointerEvent<HTMLElement>) {
    const delta = swipeDelta(event, origin);
    if (delta === 0) return;
    event.preventDefault();
    move(delta);
  }

  return (
    <nav
      data-slot="step-bar"
      aria-label="Question steps"
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
    >
      <button type="button" data-dir="prev" disabled={step === 0} onClick={() => move(-1, "prev")}>
        <span aria-hidden="true">← </span>
        Prev
      </button>
      <p data-step-readout>
        <span data-step-count aria-label={`Step ${step + 1} of ${count}`}>
          {step + 1}/{count}
        </span>
        <span data-pips aria-hidden="true">
          {questions.map((question, index) => (
            <span data-pip="true" data-current={index === step ? "true" : "false"} key={question.id} />
          ))}
        </span>
      </p>
      <button type="button" data-dir="next" disabled={step === count - 1} onClick={() => move(1, "next")}>
        Next
        <span aria-hidden="true"> →</span>
      </button>
    </nav>
  );
}
