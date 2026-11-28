import {
  answerQuestion,
  applyFlowEvent,
  createFlow,
  designAfterWhat,
  emptyDesign,
  emptyTools,
  recentLog,
  stageLine,
  type Answers,
  type Design,
  type FlowEvent,
  type FlowState,
  type QuestionId,
  type ToolChoices,
} from "@visualizer/core";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { connectModelContext } from "./agent.js";
import { StageView } from "./view.js";
import { ControlBar } from "./ui/control-bar.js";
import { LogStrip } from "./ui/log-strip.js";
import { QuestionStepBar, QuestionStepProvider } from "./ui/question-stepper.js";

const SettingsDialog = lazy(() => import("./settings-dialog.js"));
const GemSwatch = import.meta.env.DEV
  ? lazy(() => import("./ui/gem-swatch.js").then((mod) => ({ default: mod.GemSwatch })))
  : null;

function gemSwatchRequested(): boolean {
  return import.meta.env.DEV && new URLSearchParams(window.location.search).get("swatch") === "gems";
}

export function App() {
  if (GemSwatch !== null && gemSwatchRequested()) {
    return (
      <Suspense fallback={null}>
        <GemSwatch />
      </Suspense>
    );
  }
  return (
    <QuestionStepProvider>
      <FlowScreen />
    </QuestionStepProvider>
  );
}

function FlowScreen() {
  const [flow, setFlow] = useState<FlowState>(() => createFlow());
  const [answers, setAnswers] = useState<Answers>({});
  const [design, setDesign] = useState<Design>(() => emptyDesign);
  const [tools, setTools] = useState<ToolChoices>(() => emptyTools);
  const [modelId, setModelId] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pipSlot, setPipSlot] = useState<HTMLElement | null>(null);
  const stageRef = useRef<HTMLParagraphElement>(null);
  const stageFocus = useRef(false);

  function onDesign(update: (current: Design) => Design) {
    setDesign((current) => update(current));
  }

  function onAnswer(id: QuestionId, value: string) {
    const next = answerQuestion(answers, id, value);
    setAnswers(next);
    if (id === "what" && next.what !== answers.what) {
      setDesign((current) => designAfterWhat(current, next.what));
    }
  }

  useEffect(() => connectModelContext(document), []);

  useEffect(() => {
    if (!stageFocus.current) return;
    stageFocus.current = false;
    stageRef.current?.focus({ preventScroll: true });
  }, [flow.stage]);

  function send(event: FlowEvent) {
    const result = applyFlowEvent(flow, flow.stateVersion, event);
    if (!result.ok) return;
    if (result.state.stage !== flow.stage) stageFocus.current = true;
    setFlow(result.state);
    if (event.type === "RESET") {
      setDesign(emptyDesign);
      setTools(emptyTools);
      setModelId("");
    }
  }

  return (
    <main className="screen" data-screen="flow" data-scroll="false">
      <header className="topbar">
        <h1>Visualizer</h1>
        <span className="pip-slot" ref={setPipSlot} />
        <p
          className="stage"
          id="stage-line"
          tabIndex={-1}
          ref={stageRef}
          data-stage={flow.stage}
          data-motion={flow.motion}
          data-mode={flow.mode}
        >
          {stageLine(flow)}
        </p>
        <ControlBar flow={flow} onEvent={send} onOpenSettings={() => setSettingsOpen(true)} />
        {settingsOpen ? (
          <Suspense fallback={null}>
            <SettingsDialog
              open={settingsOpen}
              mode={flow.mode}
              onOpenChange={setSettingsOpen}
              onToggleMode={() => send({ type: "TOGGLE_MODE" })}
            />
          </Suspense>
        ) : null}
      </header>
      <StageView
        flow={flow}
        answers={answers}
        design={design}
        tools={tools}
        onAnswer={onAnswer}
        onDesign={onDesign}
        onTools={setTools}
        modelId={modelId}
        onModel={setModelId}
        pipSlot={pipSlot}
      />
      <LogStrip entries={recentLog(flow.eventLog)} />
      {flow.stage === "asking" ? <QuestionStepBar /> : null}
    </main>
  );
}
