import {
  answerQuestion,
  applyFlowEvent,
  clearStoredSession,
  createFlow,
  createVersionedSessionStorage,
  designAfterWhat,
  emptyDesign,
  emptyTools,
  eventLogLimit,
  eventLogWindow,
  isFreshSession,
  logLine,
  openGaps,
  questionIds,
  readStoredSession,
  recentLog,
  screenSnapshot,
  stageLine,
  transitionForFlow,
  writeStoredSession,
  type Answers,
  type Design,
  type FlowActor,
  type FlowEvent,
  type FlowState,
  type QuestionId,
  type SessionStorage,
  type StoredSession,
  type ToolChoices,
} from "@visualizer/core";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { connectModelContext } from "./agent.js";
import { readActor, trackAgentAct, watchAgentActs } from "./motion/agent-watch.js";
import { burst, clearBursts } from "./motion/burst.js";
import { HoldChrome } from "./motion/chrome.js";
import { commit } from "./motion/commit.js";
import { takeGapRect } from "./motion/gap-rect.js";
import { ScreenMark } from "./screen-mark.js";
import { StageView } from "./view.js";
import { ControlBar } from "./ui/control-bar.js";
import { GemLayer } from "./ui/gem-layer.js";
import { LogStrip, rememberActivity, shownActivity, type ActivityLine } from "./ui/log-strip.js";
import { QuestionStepBar, QuestionStepProvider, useStepIndex } from "./ui/question-stepper.js";

const SettingsDialog = lazy(() => import("./settings-dialog.js"));
const GemSwatch = import.meta.env.DEV
  ? lazy(() => import("./ui/gem-swatch.js").then((mod) => ({ default: mod.GemSwatch })))
  : null;

function gemSwatchRequested(): boolean {
  return import.meta.env.DEV && new URLSearchParams(window.location.search).get("swatch") === "gems";
}

function sessionStore(): SessionStorage {
  return createVersionedSessionStorage();
}

function loadStoredSession() {
  return readStoredSession(sessionStore());
}

export function App() {
  if (GemSwatch !== null && gemSwatchRequested()) {
    return (
      <Suspense fallback={null}>
        <GemSwatch />
      </Suspense>
    );
  }
  return <PersistentFlow />;
}

function PersistentFlow() {
  const [life, setLife] = useState(0);
  const [sessionCleared, setSessionCleared] = useState(false);
  const previous = useRef<StoredSession | null>(null);

  function startOver() {
    const storage = sessionStore();
    const current = readStoredSession(storage);
    previous.current = current;
    clearStoredSession(storage);
    setSessionCleared(current !== null);
    setLife((currentLife) => currentLife + 1);
  }

  function undoClear() {
    const storage = sessionStore();
    const session = previous.current;
    previous.current = null;
    if (session !== null) writeStoredSession(storage, session);
    setSessionCleared(false);
    setLife((currentLife) => currentLife + 1);
  }

  return (
    <QuestionStepProvider key={life}>
      <FlowScreen
        onStartOver={startOver}
        sessionCleared={sessionCleared}
        onUndoClear={undoClear}
        onWorkSaved={() => setSessionCleared(false)}
      />
    </QuestionStepProvider>
  );
}

function FlowScreen({
  onStartOver,
  sessionCleared,
  onUndoClear,
  onWorkSaved,
}: {
  onStartOver: () => void;
  sessionCleared: boolean;
  onUndoClear: () => void;
  onWorkSaved: () => void;
}) {
  const stored = useRef(loadStoredSession());
  const [flow, setFlow] = useState<FlowState>(() => stored.current?.flow ?? createFlow());
  const [answers, setAnswers] = useState<Answers>(() => stored.current?.answers ?? {});
  const [picked, setPicked] = useState<Answers>({});
  const [design, setDesign] = useState<Design>(() => stored.current?.design ?? emptyDesign);
  const [tools, setTools] = useState<ToolChoices>(() => stored.current?.tools ?? emptyTools);
  const [modelId, setModelId] = useState(() => stored.current?.modelId ?? "");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [source, setSource] = useState<FlowActor>("human");
  const [moment, setMoment] = useState("");
  const [pipSlot, setPipSlot] = useState<HTMLElement | null>(null);
  const [morphing, startMorph] = useTransition();
  const [showPulse, setShowPulse] = useState(false);
  const stageRef = useRef<HTMLHeadingElement>(null);
  const stageFocus = useRef(false);
  const layerRef = useRef<HTMLDivElement>(null);
  const designRef = useRef(design);
  const answersRef = useRef(answers);
  const flowRef = useRef(flow);
  const sawAnswer = useRef(questionIds.some((id) => answers[id] !== undefined));
  const pendingDone = useRef(false);
  const gapKey = useRef("");
  const lastSettled = useRef("");
  const activityKey = useRef(0);
  const [activity, setActivity] = useState<ActivityLine[]>([]);
  const step = useStepIndex();
  const chips = { ...answers, ...picked };
  const gaps = openGaps(answers, design);
  designRef.current = design;

  useEffect(() => connectModelContext(document, trackAgentAct), []);

  useLayoutEffect(() => {
    const session = { flow, answers, design, tools, modelId };
    writeStoredSession(sessionStore(), session);
    if (!isFreshSession(session)) onWorkSaved();
  }, [flow, answers, design, tools, modelId, onWorkSaved]);

  useEffect(() => watchAgentActs(() => layerRef.current), []);

  useEffect(() => {
    if (!morphing) {
      setShowPulse(false);
      return;
    }
    const id = window.setTimeout(() => setShowPulse(true), 100);
    return () => window.clearTimeout(id);
  }, [morphing]);

  useEffect(() => {
    if (!stageFocus.current) return;
    stageFocus.current = false;
    stageRef.current?.focus({ preventScroll: true });
  }, [flow.stage]);

  useEffect(() => {
    const filled = questionIds.some((id) => answers[id] !== undefined);
    if (!filled) {
      sawAnswer.current = false;
      return;
    }
    if (sawAnswer.current) return;
    sawAnswer.current = true;
    const layer = layerRef.current;
    const chip = document.querySelector("[data-choice][data-selected='true']");
    const frame = document.querySelector("[data-slot='preview-frame']");
    const from = chip instanceof HTMLElement ? chip : frame instanceof HTMLElement ? frame : null;
    if (layer === null || from === null) return;
    setMoment("citrine");
    burst(layer, from.getBoundingClientRect(), "firstAnswer");
  }, [answers]);

  useEffect(() => {
    const next = gaps.map((gap) => gap.id).join("\n");
    const previous = gapKey.current;
    gapKey.current = next;
    if (previous === "" || next !== "") return;
    const layer = layerRef.current;
    const card = document.querySelector(`[data-gap="${lastSettled.current}"]`);
    const frame = document.querySelector("[data-slot='preview-frame'], .board-card");
    const rect =
      (card instanceof HTMLElement ? card.getBoundingClientRect() : null) ??
      takeGapRect() ??
      (frame instanceof HTMLElement ? frame.getBoundingClientRect() : null);
    if (layer === null || rect === null) return;
    setMoment("peridot");
    burst(layer, rect, "lastGapClosed");
  }, [gaps]);

  useEffect(() => {
    if (!pendingDone.current) return;
    pendingDone.current = false;
    const card = document.querySelector(".handoff-card");
    const layer = layerRef.current;
    if (layer === null || !(card instanceof HTMLElement)) return;
    setMoment("pearl");
    burst(layer, card.getBoundingClientRect(), "done");
  }, [flow.stage]);

  useEffect(() => {
    if (moment === "") return;
    const id = window.setTimeout(() => setMoment(""), 600);
    return () => window.clearTimeout(id);
  }, [moment]);

  function pushLine(actor: FlowActor, text: string, event: string) {
    activityKey.current += 1;
    const line: ActivityLine = { id: `line-${activityKey.current}`, actor, text, event };
    setActivity((current) => rememberActivity(current, line, eventLogLimit));
  }

  function send(event: FlowEvent, actor: FlowActor = readActor()) {
    const result = applyFlowEvent(flowRef.current, flowRef.current.stateVersion, event, actor);
    if (!result.ok) return;
    const named = transitionForFlow(flowRef.current, result.state, event.type);
    const entry = result.state.eventLog.at(-1);
    if (result.state.stage !== flowRef.current.stage) stageFocus.current = true;
    if (named?.name === "stageDone") pendingDone.current = true;
    flowRef.current = result.state;
    if (event.type === "RESET") {
      designRef.current = emptyDesign;
      clearBursts();
      setMoment("");
    }
    commit(
      () => {
        setSource(actor);
        setFlow(result.state);
        if (entry !== undefined) pushLine(entry.actor ?? actor, logLine(entry), entry.type);
        if (event.type === "RESET") {
          setDesign(emptyDesign);
          setTools(emptyTools);
          setModelId("");
        }
      },
      named === null ? [] : [named.name],
      named?.gem == null ? "transparent" : `var(--gem-${named.gem}-glow)`,
    );
  }

  function onAnswer(id: QuestionId, value: string) {
    const actor = readActor();
    const current = answersRef.current;
    const next = answerQuestion(current, id, value);
    if (next === current) return;
    answersRef.current = next;
    const first = questionIds.every((key) => current[key] === undefined);
    const morph = id === "what" && next.what !== current.what;
    setSource(actor);
    setAnswers(next);
    setPicked({});
    pushLine(actor, `answered ${value}`, "answer");
    if (morph && next.what !== undefined) {
      const updated = designAfterWhat(designRef.current, next.what);
      designRef.current = updated;
      setDesign(updated);
    }
    if (first) setMoment("citrine");
    else if (morph) setMoment("rose");
  }

  function onDesign(update: (current: Design) => Design) {
    const current = designRef.current;
    const next = update(current);
    if (next === current) return;
    designRef.current = next;
    const actor = readActor();
    const added = next.settled.filter((id) => !current.settled.includes(id));
    const closing = added.at(-1);
    if (closing !== undefined) lastSettled.current = closing;
    const before = openGaps(answers, current);
    const after = openGaps(answers, next);
    const last = before.length > 0 && after.length === 0;
    const opened = (current.reading ?? "") === "" && (next.reading ?? "") !== "";
    const types = last ? ["gapClear"] : opened ? ["pageOpen"] : [];
    commit(
      () => {
        setSource(actor);
        setDesign(next);
        for (const id of added) pushLine(actor, `settled ${id}`, "settle");
      },
      types,
      last ? "var(--gem-peridot-glow)" : "transparent",
      startMorph,
    );
  }

  function onTools(next: ToolChoices) {
    commit(() => {
      setSource(readActor());
      setTools(next);
    }, [], "transparent", startMorph);
  }

  const snap = screenSnapshot({
    stage: flow.stage,
    mode: flow.mode,
    motion: flow.motion,
    step,
    answers,
    gaps: gaps.map((gap) => gap.id),
    selectedId: design.selected ?? "",
    settingsOpen,
    log: recentLog(flow.eventLog),
    source,
  });

  return (
    <main className="screen" data-screen="flow" data-scroll="false" data-loading={showPulse ? "true" : "false"}>
      <ScreenMark snapshot={JSON.stringify(snap)} />
      <header className="topbar">
        <HoldChrome name="title">
          <h1>Visualizer</h1>
        </HoldChrome>
        <span className="pip-slot" ref={setPipSlot} />
        <h2
          className="stage"
          id="stage-line"
          tabIndex={-1}
          ref={stageRef}
          data-stage={flow.stage}
          data-motion={flow.motion}
          data-mode={flow.mode}
        >
          {stageLine(flow)}
        </h2>
        <HoldChrome name="controls">
          <ControlBar
            flow={flow}
            onEvent={send}
            onOpenSettings={() => setSettingsOpen(true)}
            onStartOver={onStartOver}
            canStartOver={!isFreshSession({ flow, answers, design, tools, modelId })}
          />
        </HoldChrome>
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
      {sessionCleared ? (
        <p className="session-cleared" role="status" data-session-cleared="true">
          Session cleared,{" "}
          <button type="button" data-action="undo-clear" onClick={onUndoClear}>
            Undo
          </button>
        </p>
      ) : null}
      <StageView
        flow={flow}
        answers={answers}
        chips={chips}
        design={design}
        tools={tools}
        onAnswer={onAnswer}
        onDesign={onDesign}
        onTools={onTools}
        modelId={modelId}
        onModel={(next) => {
          commit(() => {
            setSource(readActor());
            setModelId(next);
          });
        }}
        pipSlot={pipSlot}
        loading={showPulse}
        moment={moment}
      />
      <HoldChrome name="log">
        <LogStrip entries={shownActivity(activity, eventLogWindow)} />
      </HoldChrome>
      {flow.stage === "asking" || flow.stage === "editing" || flow.stage === "choosingTools" ? (
        <QuestionStepBar />
      ) : null}
      <GemLayer ref={layerRef} />
    </main>
  );
}
