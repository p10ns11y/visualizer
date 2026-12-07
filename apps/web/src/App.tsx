import {
  answerQuestion,
  canStart,
  changedContext,
  confirmDecision,
  decide,
  emptyDecisions,
  noteDecision,
  restoredFocus,
  ownChoice,
  setWords,
  startReason,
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
  createEditStack,
  createStepStack,
  type Answers,
  type Decisions,
  type EditInputs,
  type EditStack,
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
import { lazy, useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { connectModelContext } from "./agent.js";
import { readActor, trackAgentAct, watchAgentActs } from "./motion/agent-watch.js";
import { burst, clearBursts } from "./motion/burst.js";
import { HoldChrome } from "./motion/chrome.js";
import { commit } from "./motion/commit.js";
import { takeGapRect } from "./motion/gap-rect.js";
import { ScreenMark } from "./screen-mark.js";
import { StageView } from "./view.js";
import { ControlBar } from "./ui/control-bar.js";
import { DecisionsProvider } from "./ui/decisions.js";
import { GemLayer } from "./ui/gem-layer.js";
import { LogStrip, rememberActivity, shownActivity, type ActivityLine } from "./ui/log-strip.js";
import { QuestionStepBar, QuestionStepProvider, useStepIndex, useStepReset } from "./ui/question-stepper.js";
import { SaveMark } from "./ui/save-mark.js";
import { SessionStatus, type Notice } from "./ui/session-status.js";
import { StepTrail } from "./ui/step-trail.js";
import { LazyBoundary } from "./error-boundary.js";
import { ForcedThrow, takeForceError } from "./force-error.js";

const savedDelay = 600;

function loadSettings() {
  if (takeForceError("import")) return Promise.reject(new Error("forced"));
  return import("./settings-dialog.js");
}

function loadGemSwatch() {
  if (takeForceError("import")) return Promise.reject(new Error("forced"));
  return import("./ui/gem-swatch.js").then((mod) => ({ default: mod.GemSwatch }));
}

const SettingsDialog = lazy(loadSettings);
const GemSwatchView = import.meta.env.DEV ? lazy(loadGemSwatch) : null;

function gemSwatchRequested(): boolean {
  return import.meta.env.DEV && new URLSearchParams(window.location.search).get("swatch") === "gems";
}

type SessionSnapshot = Omit<StoredSession, "version">;

function sessionStore(): SessionStorage {
  return createVersionedSessionStorage();
}

type HistoryState = { step?: unknown; epoch?: unknown; index?: unknown };

function historyEpoch(): number {
  const value = (window.history.state as HistoryState | null)?.epoch;
  return typeof value === "number" ? value : 0;
}

function historyIndex(): number {
  const value = (window.history.state as HistoryState | null)?.index;
  return typeof value === "number" ? value : 0;
}

function loadStoredSession() {
  return readStoredSession(sessionStore());
}

export function App() {
  if (import.meta.env.DEV && gemSwatchRequested()) {
    return <LazyBoundary load={loadGemSwatch} view={GemSwatchView ?? undefined} fallback={null} props={{}} />;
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
  const [decisions, setDecisions] = useState<Decisions>(() => stored.current?.decisions ?? emptyDecisions);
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
  const decisionsRef = useRef(decisions);
  const flowRef = useRef(flow);
  const sawAnswer = useRef(questionIds.some((id) => answers[id] !== undefined));
  const pendingDone = useRef(false);
  const gapKey = useRef("");
  const lastSettled = useRef("");
  const activityKey = useRef(0);
  const [activity, setActivity] = useState<ActivityLine[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [noticeStamp, setNoticeStamp] = useState(0);
  const [unsaved, setUnsaved] = useState(false);
  const [restored, setRestored] = useState(0);
  const [saved, setSaved] = useState(0);
  const snapshot = useRef<SessionSnapshot | null>(null);
  const noticeRef = useRef<Notice | null>(null);
  const epoch = useRef(historyEpoch());
  const cursor = useRef(historyIndex());
  const clearedEpoch = useRef(0);
  const clearedCursor = useRef(0);
  const pendingJump = useRef<(() => void) | null>(null);
  const editPrior = useRef<EditInputs | null>(null);
  const editHadTail = useRef(false);
  const focusValue = useRef<string | null>(null);
  const savedStamp = useRef(0);
  const writes = useRef(0);
  const undoRef = useRef<HTMLButtonElement>(null);
  const toolsRef = useRef(tools);
  const modelRef = useRef(modelId);
  const stack = useRef<StepStack>(
    createStepStack(trailFor((stored.current?.flow ?? createFlow()).stage, stored.current?.steps)),
  );
  const edits = useRef<EditStack | null>(null);
  const step = useStepIndex();
  const resetStep = useStepReset();
  const chips = { ...answers, ...picked };
  const gaps = openGaps(answers, design);
  designRef.current = design;
  toolsRef.current = tools;
  modelRef.current = modelId;
  if (edits.current === null) edits.current = createEditStack(readInputs());

  function readInputs(): EditInputs {
    return {
      answers: answersRef.current,
      decisions: decisionsRef.current,
      design: designRef.current,
      tools: toolsRef.current,
      modelId: modelRef.current,
      steps: stack.current.trail(),
    };
  }

  function stampHistory(stage: FlowStage, push: boolean) {
    if (push) cursor.current += 1;
    const state = { step: stage, epoch: epoch.current, index: cursor.current };
    if (push) window.history.pushState(state, "", `#${stage}`);
    else window.history.replaceState(state, "", `#${stage}`);
  }

  function jumpHistory(delta: number, then: () => void) {
    if (delta === 0) {
      then();
      return;
    }
    pendingJump.current = then;
    window.history.go(delta);
  }

  useEffect(() => connectModelContext(document, trackAgentAct), []);

  useLayoutEffect(() => {
    const session = { flow, answers, decisions, design, tools, modelId, steps: stack.current.trail() };
    const ok = writeStoredSession(sessionStore(), session);
    setUnsaved(!ok);
    if (ok && !isFreshSession(session) && writes.current > 0) savedStamp.current += 1;
    writes.current += 1;
  }, [flow, answers, decisions, design, tools, modelId]);

  useEffect(() => {
    if (savedStamp.current === 0) return;
    const id = window.setTimeout(() => setSaved(savedStamp.current), savedDelay);
    return () => window.clearTimeout(id);
  }, [flow, answers, decisions, design, tools, modelId]);

  useEffect(() => {
    if (notice === "cleared") undoRef.current?.focus({ preventScroll: true });
  }, [notice]);

  useEffect(() => {
    if (restored > 0) stageRef.current?.focus({ preventScroll: true });
  }, [restored]);

  useLayoutEffect(() => {
    const value = focusValue.current;
    if (value === null) return;
    focusValue.current = null;
    const radio = document.querySelector(`[data-choice="${value.replaceAll('"', '\\"')}"][role="radio"]`);
    if (radio instanceof HTMLElement) {
      radio.focus({ preventScroll: true });
      return;
    }
    const active = document.activeElement;
    if (active instanceof Element && active.closest("[data-slot='session-status']") !== null) {
      stageRef.current?.focus({ preventScroll: true });
    }
  }, [answers, decisions, design, tools]);

  useEffect(() => {
    stampHistory(flowRef.current.stage, false);
    function onPop(event: PopStateEvent) {
      const pending = pendingJump.current;
      if (pending !== null) {
        pendingJump.current = null;
        pending();
        return;
      }
      const state = event.state as HistoryState | null;
      const stage = flowStages.find((item) => item === state?.step);
      if (state?.epoch === epoch.current && stage !== undefined) {
        if (typeof state.index === "number") cursor.current = state.index;
        goStep(stage, "human", false);
        return;
      }
      if (stage !== undefined) stampHistory(flowRef.current.stage, false);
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
    if (document.querySelector("[data-error-boundary]")) return;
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
    noticeRef.current = null;
    setNotice(null);
    edits.current?.reset(readInputs());
    const active = document.activeElement;
    if (active instanceof Element && active.closest("[data-slot='session-status']") !== null) {
      stageRef.current?.focus({ preventScroll: true });
    }
  }, []);

  function clearSession() {
    const live: SessionSnapshot = structuredClone({
      flow: flowRef.current,
      answers: answersRef.current,
      decisions: decisionsRef.current,
      design: designRef.current,
      tools: toolsRef.current,
      modelId: modelRef.current,
      steps: stack.current.trail(),
    });
    if (isFreshSession(live)) return;
    snapshot.current = live;
    clearedEpoch.current = epoch.current;
    clearedCursor.current = cursor.current;
    epoch.current += 1;
    const fresh = createFlow();
    flowRef.current = fresh;
    answersRef.current = {};
    decisionsRef.current = emptyDecisions;
    designRef.current = emptyDesign;
    toolsRef.current = emptyTools;
    modelRef.current = "";
    sawAnswer.current = false;
    pendingDone.current = false;
    gapKey.current = "";
    lastSettled.current = "";
    stack.current.reset();
    jumpHistory(-clearedCursor.current, () => {
      cursor.current = 0;
      stampHistory("asking", false);
    });
    clearBursts();
    setFlow(fresh);
    setAnswers({});
    setDecisions(emptyDecisions);
    setPicked({});
    setDesign(emptyDesign);
    setTools(emptyTools);
    setModelId("");
    setActivity([]);
    setSettingsOpen(false);
    setMoment("");
    setSource("human");
    resetStep();
    showNotice("cleared");
  }

  function showNotice(kind: Notice) {
    noticeRef.current = kind;
    setNotice(kind);
    setNoticeStamp((count) => count + 1);
  }

  function undoClear() {
    const saved = snapshot.current;
    snapshot.current = null;
    noticeRef.current = null;
    setNotice(null);
    if (saved === null) return;
    epoch.current = clearedEpoch.current;
    flowRef.current = saved.flow;
    answersRef.current = saved.answers;
    decisionsRef.current = saved.decisions;
    designRef.current = saved.design;
    toolsRef.current = saved.tools;
    modelRef.current = saved.modelId;
    stack.current = createStepStack(trailFor(saved.flow.stage, saved.steps));
    edits.current?.reset(readInputs());
    const stage = saved.flow.stage;
    function returnToSaved() {
      cursor.current = 0;
      stampHistory("asking", false);
      jumpHistory(clearedCursor.current, () => {
        cursor.current = clearedCursor.current;
        stampHistory(stage, false);
      });
    }
    if (cursor.current === 0) returnToSaved();
    else jumpHistory(-cursor.current, returnToSaved);
    setFlow(saved.flow);
    setAnswers(saved.answers);
    setDecisions(saved.decisions);
    setDesign(saved.design);
    setTools(saved.tools);
    setModelId(saved.modelId);
    setRestored((count) => count + 1);
    showNotice("undone");
  }

  function pushLine(actor: FlowActor, text: string, event: string) {
    activityKey.current += 1;
    const line: ActivityLine = { id: `line-${activityKey.current}`, actor, text, event };
    setActivity((current) => rememberActivity(current, line, eventLogLimit));
  }

  function undoEdit() {
    const before = edits.current?.undo();
    if (before === undefined) return;
    const current = readInputs();
    answersRef.current = before.answers;
    decisionsRef.current = before.decisions;
    designRef.current = before.design;
    toolsRef.current = before.tools;
    modelRef.current = before.modelId;
    stack.current = createStepStack(trailFor(flowRef.current.stage, before.steps));
    const actor = readActor();
    setSource(actor);
    setAnswers(before.answers);
    setDecisions(before.decisions);
    setPicked({});
    setDesign(before.design);
    setTools(before.tools);
    setModelId(before.modelId);
    pushLine(actor, "undid a change", "undo");
    focusValue.current = restoredFocus(current, before);
    showNotice("undone");
  }

  function recordEdit() {
    const prior = editPrior.current;
    const hadTail = editHadTail.current;
    editPrior.current = null;
    editHadTail.current = false;
    const next = readInputs();
    const overwrite = prior !== null && (hadTail || changedContext(prior, next));
    edits.current?.record(next);
    if (overwrite) showNotice("edit");
    else edits.current?.reset(next);
  }

  function beginEdit() {
    editHadTail.current = stack.current.trail().line.length > stack.current.trail().at + 1;
    if (edits.current?.canUndo() !== true) edits.current?.reset(readInputs());
    editPrior.current = readInputs();
    stack.current.cut();
  }

  function handleUndo() {
    if (snapshot.current !== null) undoClear();
    else undoEdit();
  }

  function send(event: FlowEvent, actor: FlowActor = readActor()) {
    if (event.type === "START" && !canStart(answersRef.current)) return;
    const result = applyFlowEvent(flowRef.current, flowRef.current.stateVersion, event, actor);
    if (!result.ok) return;
    const named = transitionForFlow(flowRef.current, result.state, event.type);
    const entry = result.state.eventLog.at(-1);
    if (result.state.stage !== flowRef.current.stage) {
      stageFocus.current = true;
      if (event.type === "RESET") stack.current.reset();
      else stack.current.advance(result.state.stage);
      stampHistory(result.state.stage, true);
    }
    if (noticeRef.current !== null) dismissNotice();
    if (named?.name === "stageDone") pendingDone.current = true;
    flowRef.current = result.state;
    if (event.type === "RESET") {
      designRef.current = emptyDesign;
      toolsRef.current = emptyTools;
      modelRef.current = "";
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
    if (noticeRef.current !== null) dismissNotice();
    const next = flowAtStage(from, reached);
    const backward = flowStages.indexOf(reached) < flowStages.indexOf(from.stage);
    stageFocus.current = true;
    flowRef.current = next;
    if (push) stampHistory(reached, true);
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
    const next = answerQuestion(current, id, value, actor);
    if (next === current) return;
    if (noticeRef.current === "cleared") dismissNotice();
    beginEdit();
    answersRef.current = next;
    const first = questionIds.every((key) => current[key] === undefined);
    const morph = id === "what" && next.what?.choice !== current.what?.choice;
    setSource(actor);
    setAnswers(next);
    setPicked({});
    pushLine(actor, value === ownChoice ? "answered in own words" : `answered ${value}`, "answer");
    if (morph && next.what !== undefined) {
      const updated = designAfterWhat(designRef.current, next.what.choice);
      designRef.current = updated;
      setDesign(updated);
    }
    if (first) setMoment("citrine");
    else if (morph) setMoment("rose");
    recordEdit();
  }

  function onWords(id: QuestionId, text: string) {
    const current = answersRef.current;
    const next = setWords(current, id, text, readActor());
    if (next === current) return;
    if (noticeRef.current === "cleared") dismissNotice();
    answersRef.current = next;
    setSource(readActor());
    setAnswers(next);
  }

  function onDecide(card: string, choice: string): boolean {
    const actor = readActor();
    const current = decisionsRef.current;
    const next = decide(current, card, choice, actor);
    if (next === current) return current[card]?.choice === choice;
    if (noticeRef.current === "cleared") dismissNotice();
    beginEdit();
    decisionsRef.current = next;
    setSource(actor);
    setDecisions(next);
    pushLine(actor, `decided ${card}: ${choice}`, "decide");
    recordEdit();
    return true;
  }

  function onDecisionNote(card: string, text: string) {
    const current = decisionsRef.current;
    const next = noteDecision(current, card, text, readActor());
    if (next === current) return;
    if (noticeRef.current === "cleared") dismissNotice();
    decisionsRef.current = next;
    setSource(readActor());
    setDecisions(next);
  }

  function onConfirmDecision(card: string) {
    if (readActor() !== "human") return;
    const current = decisionsRef.current;
    const next = confirmDecision(current, card);
    if (next === current) return;
    if (noticeRef.current === "cleared") dismissNotice();
    beginEdit();
    decisionsRef.current = next;
    setSource("human");
    setDecisions(next);
    pushLine("human", `confirmed ${card}`, "decide");
    recordEdit();
  }

  function onDesign(update: (current: Design) => Design) {
    const current = designRef.current;
    const next = update(current);
    if (next === current) return;
    const added = next.settled.filter((id) => !current.settled.includes(id));
    const removed = current.settled.some((id) => !next.settled.includes(id));
    const decided = added.length > 0 || removed;
    if (decided) beginEdit();
    designRef.current = next;
    const actor = readActor();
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
    if (decided) recordEdit();
  }

  function onTools(next: ToolChoices) {
    const changed = JSON.stringify(next) !== JSON.stringify(toolsRef.current);
    if (changed) beginEdit();
    toolsRef.current = next;
    commit(() => {
      setSource(readActor());
      setTools(next);
    }, [], "transparent", startMorph);
    if (changed) recordEdit();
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
      <ForcedThrow />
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
            startReason={canStart(answers) ? null : startReason}
            onEvent={send}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        </HoldChrome>
        {settingsOpen ? (
          <LazyBoundary
            load={loadSettings}
            view={SettingsDialog}
            fallback={null}
            props={{
              open: settingsOpen,
              mode: flow.mode,
              onOpenChange: setSettingsOpen,
              onToggleMode: () => send({ type: "TOGGLE_MODE" }),
            }}
          />
        ) : null}
      </header>
      <div className="subbar">
        <StepTrail current={flow.stage} line={stack.current.line()} onGo={goStep} />
        <SaveMark stamp={saved} />
      </div>
      <DecisionsProvider value={{ records: decisions, choose: onDecide, note: onDecisionNote, confirm: onConfirmDecision }}>
      <StageView
        flow={flow}
        answers={answers}
        chips={chips}
        design={design}
        tools={tools}
        onAnswer={onAnswer}
        onWords={onWords}
        onDesign={onDesign}
        onTools={onTools}
        onClearSession={flow.stage === "done" ? clearSession : undefined}
        modelId={modelId}
        onModel={(next) => {
          modelRef.current = next;
          commit(() => {
            setSource(readActor());
            setModelId(next);
          });
        }}
        pipSlot={pipSlot}
        loading={showPulse}
        moment={moment}
      />
      </DecisionsProvider>
      <HoldChrome name="log">
        <LogStrip entries={shownActivity(activity, eventLogWindow)} />
      </HoldChrome>
      {flow.stage === "asking" || flow.stage === "editing" || flow.stage === "choosingTools" ? (
        <QuestionStepBar />
      ) : null}
      <SessionStatus
        notice={notice}
        stamp={noticeStamp}
        unsaved={unsaved}
        onUndo={handleUndo}
        onDismiss={dismissNotice}
        undoRef={undoRef}
      />
      <GemLayer ref={layerRef} />
    </main>
  );
}
