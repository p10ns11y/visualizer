import {
  answerQuestion,
  applyFlowEvent,
  createFlow,
  designAfterWhat,
  emptyDesign,
  emptyTools,
  flowCan,
  logLine,
  recentLog,
  stageLine,
  type Answers,
  type Design,
  type FlowEvent,
  type FlowState,
  type QuestionId,
  type ToolChoices,
} from "@visualizer/core";
import { lazy, Suspense, useEffect, useState } from "react";
import { connectModelContext } from "./agent.js";
import { StageView } from "./view.js";

const SettingsDialog = lazy(() => import("./settings-dialog.js"));

const controls: ReadonlyArray<{ type: FlowEvent["type"]; label: string }> = [
  { type: "START", label: "Start" },
  { type: "PAUSE", label: "Pause" },
  { type: "STOP", label: "Stop" },
];

export function App() {
  const [flow, setFlow] = useState<FlowState>(() => createFlow());
  const [answers, setAnswers] = useState<Answers>({});
  const [design, setDesign] = useState<Design>(() => emptyDesign);
  const [tools, setTools] = useState<ToolChoices>(() => emptyTools);
  const [modelId, setModelId] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);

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

  function send(event: FlowEvent) {
    const result = applyFlowEvent(flow, flow.stateVersion, event);
    if (!result.ok) return;
    setFlow(result.state);
    if (event.type === "RESET") {
      setDesign(emptyDesign);
      setTools(emptyTools);
      setModelId("");
    }
  }

  return (
    <main className="screen" data-screen="flow" data-scroll="false">
      <div className="readout">
        <h1>Visualizer</h1>
        <p className="stage" data-stage={flow.stage} data-motion={flow.motion} data-mode={flow.mode}>
          {stageLine(flow)}
        </p>
      </div>
      <div className="controls">
        {controls.map((control) => (
          <button
            key={control.type}
            type="button"
            disabled={!flowCan(flow, { type: control.type })}
            onClick={() => send({ type: control.type })}
          >
            {control.label}
          </button>
        ))}
        {flow.stage === "done" ? (
          <button type="button" onClick={() => send({ type: "RESET" })}>
            Reset
          </button>
        ) : null}
        <button type="button" onClick={() => setSettingsOpen(true)}>
          Settings
        </button>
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
      </div>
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
      />
      <h2 id="event-log-heading">Event log</h2>
      <ol className="log" data-log="true" aria-labelledby="event-log-heading">
        {recentLog(flow.eventLog).map((entry) => (
          <li key={entry.id} data-event={entry.type}>
            {logLine(entry)}
          </li>
        ))}
      </ol>
    </main>
  );
}
