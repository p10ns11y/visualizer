import {
  answerQuestion,
  applyFlowEvent,
  createFlow,
  createVersionedSessionStorage,
  designAfterWhat,
  emptyDesign,
  emptyTools,
  eventLogLimit,
  eventLogWindow,
  flowAtStage,
  flowStages,
  isFreshSession,
  logLine,
  openGaps,
  questionIds,
  readStoredSession,
  recentLog,
  screenSnapshot,
  stageLabel,
  stageLine,
  trailFor,
  transitionForFlow,
  writeStoredSession,
  createStepStack,
  type Answers,
  type Design,
  type FlowActor,
  type FlowEvent,
  type FlowStage,
  type FlowState,
  type QuestionId,
  type SessionStorage,
  type StepStack,
  type StoredSession,
  type ToolChoices,
} from "@visualizer/core";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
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
import { QuestionStepBar, QuestionStepProvider, useStepIndex, useStepReset } from "./ui/question-stepper.js";
import { SaveMark } from "./ui/save-mark.js";
import { SessionStatus } from "./ui/session-status.js";
import { StepTrail } from "./ui/step-trail.js";

const SettingsDialog = lazy(() => import("./settings-dialog.js"));
const GemSwatch = import.meta.env.DEV
  ? lazy(() => import("./ui/gem-swatch.js").then((mod) => ({ default: mod.GemSwatch })))
  : null;

function gemSwatchRequested(): boolean {
  return import.meta.env.DEV && new URLSearchParams(window.location.search).get("swatch") === "gems";
}

type SessionSnapshot = Omit<StoredSession, "version">;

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
  return (
    <QuestionStepProvider>
      <FlowScreen />
    </QuestionStepProvider>
  );
}

function FlowScreen() {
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
  const [cleared, setCleared] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [restored, setRestored] = useState(0);
  const [saved, setSaved] = useState(0);
  const snapshot = useRef<SessionSnapshot | null>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const toolsRef = useRef(tools);
  const modelRef = useRef(modelId);
  const stack = useRef<StepStack>(
    createStepStack(trailFor((stored.current?.flow ?? createFlow()).stage, stored.current?.steps)),
  );
  const step = useStepIndex();
  const resetStep = useStepReset();
  const chips = { ...answers, ...picked };
  const gaps = openGaps(answers, design);
  designRef.current = design;
  toolsRef.current = tools;
  modelRef.current = modelId;

  useEffect(() => connectModelContext(document, trackAgentAct), []);

  useLayoutEffect(() => {
    const session = { flow, answers, design, tools, modelId, steps: stack.current.trail() };
    const ok = writeStoredSession(sessionStore(), session);
    setUnsaved(!ok);
    if (ok && !isFreshSession(session)) setSaved((count) => count + 1);
  }, [flow, answers, design, tools, modelId]);

  useEffect(() => {
    if (cleared) undoRef.current?.focus({ preventScroll: true });
  }, [cleared]);

  useEffect(() => {
    if (restored > 0) stageRef.current?.focus({ preventScroll: true });
  }, [restored]);

  useEffect(() => {
    window.history.replaceState({ step: flowRef.current.stage }, "", `#${flowRef.current.stage}`);
    function onPop(event: PopStateEvent) {
      const target = (event.state as { step?: unknown } | null)?.step;
      const stage = flowStages.find((item) => item === target);
      if (stage !== undefined) goStep(stage, "human", false);
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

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

  const dismissNotice = useCallback(() => {
    snapshot.current = null;
    setCleared(false);
    const active = document.activeElement;
    if (active instanceof Element && active.closest("[data-slot='session-status']") !== null) {
      stageRef.current?.focus({ preventScroll: true });
    }
  }, []);

  function clearSession() {
    const live: SessionSnapshot = structuredClone({
      flow: flowRef.current,
      answers: answersRef.current,
      design: designRef.current,
      tools: toolsRef.current,
      modelId: modelRef.current,
      steps: stack.current.trail(),
    });
    if (isFreshSession(live)) return;
    snapshot.current = live;
    const fresh = createFlow();
    flowRef.current = fresh;
    answersRef.current = {};
    designRef.current = emptyDesign;
    sawAnswer.current = false;
    pendingDone.current = false;
    gapKey.current = "";
    lastSettled.current = "";
    stack.current.reset();
    window.history.replaceState({ step: "asking" }, "", "#asking");
    clearBursts();
    setFlow(fresh);
    setAnswers({});
    setPicked({});
    setDesign(emptyDesign);
    setTools(emptyTools);
    setModelId("");
    setActivity([]);
    setSettingsOpen(false);
    setMoment("");
    setSource("human");
    resetStep();
    setCleared(true);
  }

  function undoClear() {
    const saved = snapshot.current;
    snapshot.current = null;
    setCleared(false);
    if (saved === null) return;
    flowRef.current = saved.flow;
    answersRef.current = saved.answers;
    designRef.current = saved.design;
    stack.current = createStepStack(trailFor(saved.flow.stage, saved.steps));
    window.history.replaceState({ step: saved.flow.stage }, "", `#${saved.flow.stage}`);
    setFlow(saved.flow);
    setAnswers(saved.answers);
    setDesign(saved.design);
    setTools(saved.tools);
    setModelId(saved.modelId);
    setRestored((count) => count + 1);
  }

  function pushLine(actor: FlowActor, text: string, event: string) {
    activityKey.current += 1;
    const line: ActivityLine = { id: `line-${activityKey.current}`, actor, text, event };
    setActivity((current) => rememberActivity(current, line, eventLogLimit));
  }

  function send(event: FlowEvent, actor: FlowActor = readActor()) {
    const result = applyFlowEvent(flowRef.current, flowRef.current.stateVersion, event, actor);
    if (!result.ok) return;
    if (snapshot.current !== null) dismissNotice();
    const named = transitionForFlow(flowRef.current, result.state, event.type);
    const entry = result.state.eventLog.at(-1);
    if (result.state.stage !== flowRef.current.stage) {
      stageFocus.current = true;
      if (event.type === "RESET") stack.current.reset();
      else stack.current.advance(result.state.stage);
      window.history.pushState({ step: result.state.stage }, "", `#${result.state.stage}`);
    }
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

  function goStep(stage: FlowStage, actor: FlowActor, push = true) {
    const from = flowRef.current;
    if (stage === from.stage) return;
    const reached = stack.current.goTo(stage);
    if (reached === undefined) return;
    if (snapshot.current !== null) dismissNotice();
    const next = flowAtStage(from, reached);
    const backward = flowStages.indexOf(reached) < flowStages.indexOf(from.stage);
    stageFocus.current = true;
    flowRef.current = next;
    if (push) window.history.pushState({ step: reached }, "", `#${reached}`);
    commit(
      () => {
        setSource(actor);
        setFlow(next);
        pushLine(actor, `went to ${stageLabel(reached)}`, "step");
      },
      [backward ? "stageReset" : "stageForward"],
      "transparent",
    );
  }

  function onAnswer(id: QuestionId, value: string) {
    const actor = readActor();
    const current = answersRef.current;
    const next = answerQuestion(current, id, value);
    if (next === current) return;
    if (snapshot.current !== null) dismissNotice();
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
      <div className="subbar">
        <StepTrail current={flow.stage} line={stack.current.line()} onGo={goStep} />
        <SaveMark stamp={saved} />
      </div>
      <StageView
        flow={flow}
        answers={answers}
        chips={chips}
        design={design}
        tools={tools}
        onAnswer={onAnswer}
        onDesign={onDesign}
        onTools={onTools}
        onClearSession={flow.stage === "done" ? clearSession : undefined}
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
      <SessionStatus
        cleared={cleared}
        unsaved={unsaved}
        onUndo={undoClear}
        onDismiss={dismissNotice}
        undoRef={undoRef}
      />
      <GemLayer ref={layerRef} />
    </main>
  );
}
