import {
  canStart,
  changedContext,
  restoredFocus,
  ownChoice,
  startReason,
  applySession,
  createFlow,
  createSession,
  createVersionedSessionStorage,
  eventLogLimit,
  eventLogWindow,
  flowStages,
  isFreshSession,
  logLine,
  onStartScreen,
  openGaps,
  questionIds,
  readStoredSession,
  recentLog,
  screenSnapshot,
  stageEdge,
  stageLabel,
  stageLine,
  startPhase,
  trailFor,
  transitionForFlow,
  writeStoredSession,
  createEditStack,
  createStepStack,
  type EditInputs,
  type EditStack,
  type Answers,
  type Design,
  type ToolChoices,
  type FlowActor,
  type FlowEvent,
  type FlowStage,
  type QuestionId,
  type AttachmentMeta,
  type ContextEvent,
  type SessionEvent,
  type SessionState,
  type SessionStorage,
  type StepStack,
  type StoredSession,
} from "@visualizer/core";
import { lazy, useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { startHeadingId } from "./start-view.js";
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

function focusHeading(stage: HTMLElement | null) {
  (stage ?? document.getElementById(startHeadingId))?.focus({ preventScroll: true });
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
  const sessionRef = useRef<SessionState | null>(null);
  if (sessionRef.current === null) sessionRef.current = createSession(stored.current ?? undefined);
  const [view, setView] = useState<SessionState>(sessionRef.current);
  const { flow } = view;
  const { answers, decisions, design, tools, modelId, template, start } = view.context;
  const [picked, setPicked] = useState<Answers>({});
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [source, setSource] = useState<FlowActor>("human");
  const [moment, setMoment] = useState("");
  const [pipSlot, setPipSlot] = useState<HTMLElement | null>(null);
  const [morphing, startMorph] = useTransition();
  const [showPulse, setShowPulse] = useState(false);
  const stageRef = useRef<HTMLHeadingElement>(null);
  const pickOrigin = useRef<DOMRect | null>(null);
  const stageFocus = useRef(false);
  const layerRef = useRef<HTMLDivElement>(null);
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
  const stack = useRef<StepStack>(
    createStepStack(trailFor((stored.current?.flow ?? createFlow()).stage, stored.current?.steps)),
  );
  const edits = useRef<EditStack | null>(null);
  const step = useStepIndex();
  const resetStep = useStepReset();
  const chips = { ...answers, ...picked };
  const gaps = openGaps(answers, design);
  const starting = onStartScreen(startPhase({ answers, design, start }));
  const [wasStarting, setWasStarting] = useState(starting);
  const [chromeFade, setChromeFade] = useState(false);
  if (wasStarting !== starting) {
    setWasStarting(starting);
    setChromeFade(!starting);
  }
  const enter = chromeFade ? "fade" : undefined;
  if (edits.current === null) edits.current = createEditStack(readInputs());

  function live(): SessionState {
    return sessionRef.current ?? createSession();
  }

  function apply(event: SessionEvent, actor: FlowActor = "human"): SessionState {
    const next = applySession(live(), event, actor);
    sessionRef.current = next;
    return next;
  }

  function publish() {
    setView(live());
  }

  function show() {
    commit(publish, [], undefined, (scope) => scope());
  }

  function readInputs(from: SessionState = live()): EditInputs {
    return { ...from.context, steps: stack.current.trail() };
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
    const session = { flow, answers, decisions, design, tools, modelId, template, start, steps: stack.current.trail() };
    const ok = writeStoredSession(sessionStore(), session);
    setUnsaved(!ok);
    if (ok && !isFreshSession(session) && writes.current > 0) savedStamp.current += 1;
    writes.current += 1;
  }, [flow, answers, decisions, design, tools, modelId, template, start]);

  useEffect(() => {
    if (savedStamp.current === 0) return;
    const id = window.setTimeout(() => setSaved(savedStamp.current), savedDelay);
    return () => window.clearTimeout(id);
  }, [flow, answers, decisions, design, tools, modelId, template, start]);

  useEffect(() => {
    if (notice === "cleared") undoRef.current?.focus({ preventScroll: true });
  }, [notice]);

  useEffect(() => {
    if (restored > 0) focusHeading(stageRef.current);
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
      focusHeading(stageRef.current);
    }
  }, [answers, decisions, design, tools]);

  useEffect(() => {
    stampHistory(live().flow.stage, false);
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
      if (stage !== undefined) stampHistory(live().flow.stage, false);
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

  useLayoutEffect(() => {
    if (!stageFocus.current) return;
    stageFocus.current = false;
    if (document.querySelector("[data-error-boundary]")) return;
    focusHeading(stageRef.current);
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
    const element = chip instanceof HTMLElement ? chip : frame instanceof HTMLElement ? frame : null;
    const from = pickOrigin.current ?? element?.getBoundingClientRect() ?? null;
    pickOrigin.current = null;
    if (layer === null || from === null) return;
    setMoment("citrine");
    burst(layer, from, "firstAnswer");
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
      focusHeading(stageRef.current);
    }
  }, []);

  function clearSession() {
    const before = live();
    const saved: SessionSnapshot = structuredClone({ flow: before.flow, ...before.context, steps: stack.current.trail() });
    if (isFreshSession(saved)) return;
    snapshot.current = saved;
    clearedEpoch.current = epoch.current;
    clearedCursor.current = cursor.current;
    epoch.current += 1;
    apply({ type: "CLEAR" });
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
    show();
    setPicked({});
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
    const { flow: savedFlow, steps: _steps, ...context } = saved;
    apply({ type: "RETURN", flow: savedFlow, context });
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
    show();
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
    const { steps, ...context } = before;
    const next = apply({ type: "RESTORE", context });
    stack.current = createStepStack(trailFor(next.flow.stage, steps));
    const actor = readActor();
    setSource(actor);
    show();
    setPicked({});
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

  function beginEdit(from: SessionState) {
    editHadTail.current = stack.current.trail().line.length > stack.current.trail().at + 1;
    if (edits.current?.canUndo() !== true) edits.current?.reset(readInputs(from));
    editPrior.current = readInputs(from);
    stack.current.cut();
  }

  function handleUndo() {
    if (snapshot.current !== null) undoClear();
    else undoEdit();
  }

  function send(event: FlowEvent, actor: FlowActor = readActor()) {
    const prior = live();
    if (event.type === "START" && !canStart(prior.context.answers)) return;
    const next = apply(event, actor);
    const named = transitionForFlow(prior.flow, next.flow, event.type);
    const entry = next.flow.eventLog.at(-1);
    if (next.flow.stage !== prior.flow.stage) {
      stageFocus.current = true;
      if (event.type === "RESET") stack.current.reset();
      else stack.current.advance(next.flow.stage);
      stampHistory(next.flow.stage, true);
    }
    if (noticeRef.current !== null) dismissNotice();
    if (named?.name === "stageDone") pendingDone.current = true;
    if (event.type === "RESET") {
      clearBursts();
      setMoment("");
    }
    commit(
      () => {
        setSource(actor);
        publish();
        if (entry !== undefined) pushLine(entry.actor ?? actor, logLine(entry), entry.type);
      },
      named === null ? [] : [named.name],
      named?.gem == null ? "transparent" : `var(--gem-${named.gem}-glow)`,
    );
  }

  function goStep(stage: FlowStage, actor: FlowActor, push = true) {
    const from = live().flow;
    if (stage === from.stage) return;
    const reached = stack.current.goTo(stage);
    if (reached === undefined) return;
    if (noticeRef.current !== null) dismissNotice();
    const backward = flowStages.indexOf(reached) < flowStages.indexOf(from.stage);
    stageFocus.current = true;
    apply({ type: "STEP", stage: reached });
    if (push) stampHistory(reached, true);
    commit(
      () => {
        setSource(actor);
        publish();
        pushLine(actor, `went to ${stageLabel(reached)}`, "step");
      },
      [backward ? "stageReset" : "stageForward"],
      stageEdge(reached),
    );
  }

  function onAnswer(id: QuestionId, value: string, from?: DOMRect) {
    pickOrigin.current = from ?? null;
    const actor = readActor();
    const prior = live();
    const current = prior.context.answers;
    const next = apply({ type: "ANSWER", id, value, by: actor }).context.answers;
    if (next === current) return;
    if (noticeRef.current === "cleared") dismissNotice();
    beginEdit(prior);
    const first = questionIds.every((key) => current[key] === undefined);
    const morph = id === "what" && next.what?.choice !== current.what?.choice;
    setSource(actor);
    show();
    setPicked({});
    pushLine(actor, value === ownChoice ? "answered in own words" : `answered ${value}`, "answer");
    if (first) setMoment("citrine");
    else if (morph) setMoment("rose");
    recordEdit();
  }

  function onWords(id: QuestionId, text: string) {
    const prior = live();
    if (apply({ type: "WORDS", id, text, by: readActor() }) === prior) return;
    if (noticeRef.current === "cleared") dismissNotice();
    setSource(readActor());
    show();
  }

  function onDecide(card: string, choice: string): boolean {
    const actor = readActor();
    const prior = live();
    if (apply({ type: "DECIDE", card, choice, by: actor }) === prior) return prior.context.decisions[card]?.choice === choice;
    if (noticeRef.current === "cleared") dismissNotice();
    beginEdit(prior);
    setSource(actor);
    show();
    pushLine(actor, `decided ${card}: ${choice}`, "decide");
    recordEdit();
    return true;
  }

  function onDecisionNote(card: string, text: string) {
    const prior = live();
    if (apply({ type: "NOTE", card, text, by: readActor() }) === prior) return;
    if (noticeRef.current === "cleared") dismissNotice();
    setSource(readActor());
    show();
  }

  function onConfirmDecision(card: string) {
    if (readActor() !== "human") return;
    const prior = live();
    if (apply({ type: "CONFIRM", card }) === prior) return;
    if (noticeRef.current === "cleared") dismissNotice();
    beginEdit(prior);
    setSource("human");
    show();
    pushLine("human", `confirmed ${card}`, "decide");
    recordEdit();
  }

  function onDesign(update: (current: Design) => Design) {
    const prior = live();
    const current = prior.context.design;
    const next = update(current);
    if (next === current) return;
    const added = next.settled.filter((id) => !current.settled.includes(id));
    const removed = current.settled.some((id) => !next.settled.includes(id));
    const decided = added.length > 0 || removed;
    if (decided) beginEdit(prior);
    apply({ type: "DESIGN", design: next });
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
        publish();
        for (const id of added) pushLine(actor, `settled ${id}`, "settle");
      },
      types,
      last ? "var(--moment-open-decision-glow)" : "transparent",
      startMorph,
    );
    if (decided) recordEdit();
  }

  function onText(text: string) {
    apply({ type: "TEXT_CHANGED", text, by: readActor() });
    publish();
  }

  function setContext(event: ContextEvent) {
    apply(event);
    commit(() => {
      setSource(readActor());
      publish();
    });
  }

  function onTools(next: ToolChoices) {
    const prior = live();
    const changed = JSON.stringify(next) !== JSON.stringify(prior.context.tools);
    if (changed) beginEdit(prior);
    apply({ type: "TOOLS", tools: next });
    commit(() => {
      setSource(readActor());
      publish();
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
    <main className="screen" data-screen="flow" data-scroll="false" data-start={starting ? "true" : undefined} data-loading={showPulse ? "true" : "false"}>
      <ForcedThrow />
      <ScreenMark snapshot={JSON.stringify(snap)} />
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
      {starting ? null : (
        <>
          <header className="topbar" data-enter={enter}>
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
          </header>
          <div className="subbar" data-enter={enter}>
            <StepTrail current={flow.stage} line={stack.current.line()} onGo={goStep} />
            <SaveMark stamp={saved} />
          </div>
        </>
      )}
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
        onModel={(next) => setContext({ type: "MODEL", modelId: next })}
        template={template}
        onTemplate={(next) => setContext({ type: "TEMPLATE", ...next })}
        pipSlot={pipSlot}
        loading={showPulse}
        moment={moment}
        start={start}
        onText={onText}
        onAttach={(meta) => setContext({ type: "ATTACH", ...meta, by: readActor() })}
        onDetach={(name) => setContext({ type: "DETACH", name, by: readActor() })}
        settingsOpen={settingsOpen}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      </DecisionsProvider>
      {starting ? null : (
        <HoldChrome name="log">
          <LogStrip entries={shownActivity(activity, eventLogWindow)} />
        </HoldChrome>
      )}
      {!starting && (flow.stage === "asking" || flow.stage === "editing" || flow.stage === "choosingTools") ? (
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
      {starting ? null : <GemLayer ref={layerRef} />}
    </main>
  );
}
