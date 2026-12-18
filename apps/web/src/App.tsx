import {
  SESSION_KEY,
  TYPE_LABEL,
  applyOp,
  confirmLine,
  dayKey,
  emptySnapshot,
  needsConfirm,
  parseOp,
  saidOf,
  startPhase,
  type OpCall,
  type Snapshot,
} from "@p10ns11y/sdk";
import { Fragment, useEffect, useRef, useState } from "react";
import { boardFeature } from "@/features/board";
import { historyFeature } from "@/features/history";
import { runnerFeature } from "@/features/runner";
import { settingsFeature } from "@/features/settings";
import { useDeviceRole } from "@/lib/media";
import {
  CURRENT_KEY,
  THEME_KEY,
  applyTheme,
  keeps,
  loadProjects,
  loadSession,
  loadTheme,
  removeProject,
  resolvedAppearance,
  saveProjects,
  titleOf,
  upsertProject,
  type Project,
  type ThemeChoice,
} from "@/lib/storage";
import { registerBoardTools } from "@/lib/webmcp";
import { AppShell } from "@/shell/AppShell";
import { activeFeature, type AppContext, type PanelMode } from "@/shell/registry";

const FEATURES = [historyFeature, runnerFeature, boardFeature, settingsFeature].sort((a, b) => a.order - b.order);

export function App() {
  const [state, setState] = useState<Snapshot>(loadSession);
  const [theme, setTheme] = useState<ThemeChoice>(() => {
    const initial = loadTheme();
    applyTheme(initial);
    return initial;
  });
  const [appearance, setAppearance] = useState<"light" | "dark">(resolvedAppearance);
  const [panel, setPanel] = useState<PanelMode>("none");
  const [agentFull, setAgentFull] = useState(false);
  const [harnessOpen, setHarnessOpen] = useState(false);
  const [status, setStatus] = useState("");
  const [undo, setUndo] = useState<Snapshot | null>(null);
  const [selection, setSelection] = useState<string[]>([]);
  const [face, setFace] = useState<"board" | "code" | "preview">("board");
  const [historyOn, setHistoryOn] = useState(() => window.location.hash.startsWith("#history"));
  const [addOpen, setAddOpen] = useState(false);
  const [agentAsk, setAgentAsk] = useState<{ sentence: string; answer: (yes: boolean) => void } | null>(null);
  const [projects, setProjects] = useState<Project[]>(() => loadProjects(localStorage));
  const [projectId, setProjectId] = useState<string | undefined>(
    () => sessionStorage.getItem(CURRENT_KEY) ?? undefined,
  );
  const role = useDeviceRole();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const historyRef = useRef<HTMLButtonElement>(null);
  const quietUndo = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const voiceHoldRef = useRef<((call: OpCall) => void) | null>(null);

  const commit = (next: { state: Snapshot; error?: string }) => {
    setState(next.state);
    setStatus(next.error ?? "");
  };

  function onBoard(call: OpCall, kind: "op" | "confirm"): string {
    const parsed = parseOp(call.name, call.input);
    if (!parsed.ok) return parsed.error;
    if (kind === "confirm" || needsConfirm(parsed.call)) {
      voiceHoldRef.current?.(parsed.call);
      return confirmLine(parsed.call);
    }
    const before = stateRef.current;
    const res = applyOp(before, parsed.call, "human");
    if (res.error) {
      setStatus(res.error);
      return res.error;
    }
    if (res.state !== before) {
      quietUndo.current = true;
      setUndo(before);
      stateRef.current = res.state;
      setState(res.state);
    }
    const said = saidOf(parsed.call, "human");
    setStatus(said);
    return said;
  }

  useEffect(
    () =>
      registerBoardTools({
        read: () => stateRef.current,
        apply: (next, prev, said) => {
          stateRef.current = next;
          quietUndo.current = true;
          setUndo(prev);
          setState(next);
          setStatus(`Browser agent: ${said}`);
        },
        ask: (sentence, signal) =>
          new Promise<boolean>((resolve) => {
            if (signal?.aborted) return resolve(false);
            const finish = (yes: boolean) => {
              signal?.removeEventListener("abort", cancel);
              setAgentAsk(null);
              resolve(yes);
            };
            const cancel = () => finish(false);
            signal?.addEventListener("abort", cancel, { once: true });
            setAgentAsk({ sentence, answer: finish });
          }),
      }),
    [],
  );

  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(state));
    } catch {
      setStatus("This board is too big for the browser to keep. Remove a picture to keep working safely.");
    }
  }, [state]);

  useEffect(() => {
    if (!keeps(state)) return;
    const id = projectId ?? crypto.randomUUID();
    if (!projectId) setProjectId(id);
    setProjects((list) => {
      const next = upsertProject(
        list,
        id,
        state,
        titleOf(state, TYPE_LABEL[state.type as keyof typeof TYPE_LABEL]),
        Date.now(),
      );
      if (!saveProjects(localStorage, next))
        setStatus("Browser storage is full. Remove an old project or a picture so this board is kept.");
      return next;
    });
  }, [state, projectId]);

  useEffect(() => {
    if (projectId) sessionStorage.setItem(CURRENT_KEY, projectId);
    else sessionStorage.removeItem(CURRENT_KEY);
  }, [projectId]);

  useEffect(() => {
    applyTheme(theme);
    localStorage.setItem(THEME_KEY, theme);
    setAppearance(resolvedAppearance());
  }, [theme]);
  useEffect(() => {
    if (theme !== "system" || typeof window.matchMedia !== "function") return undefined;
    const m = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      applyTheme("system");
      setAppearance(resolvedAppearance());
    };
    m.addEventListener("change", onChange);
    return () => m.removeEventListener("change", onChange);
  }, [theme]);

  useEffect(() => setPanel(state.type ? "questions" : "none"), [state.type]);
  useEffect(() => {
    const sync = () => setHistoryOn(window.location.hash.startsWith("#history"));
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  useEffect(() => {
    if (panel === "none") return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !addOpen) {
        setPanel("none");
        toggleRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel, addOpen]);

  const ctx: AppContext = {
    state,
    setState,
    commit,
    projects,
    theme,
    panel,
    setPanel,
    toggleRef,
    historyOn,
    historyRef,
    harnessOpen,
    setHarnessOpen,
    role,
    status,
    setStatus,
    undo,
    setUndo,
    quietUndo,
    onBoard,
    agentAsk,
    selection,
    setSelection,
    face,
    setFace,
    agentFull,
    setAgentFull,
    addOpen,
    setAddOpen,
    voiceHoldRef,
    appearance,
    chooseTheme: (next) => {
      applyTheme(next);
      setTheme(next);
      setAppearance(resolvedAppearance());
    },
    leaveProject: () => {
      setAddOpen(false);
      setUndo(null);
      setStatus("");
      setProjectId(undefined);
      setState(emptySnapshot());
    },
    openProject: (p) => {
      setUndo(null);
      setStatus("");
      setFace("board");
      setProjectId(p.id);
      setState(p.snapshot);
    },
    forgetProject: (p) =>
      setProjects((list) => {
        const next = removeProject(list, p.id);
        saveProjects(localStorage, next);
        return next;
      }),
    openHistory: () => {
      if (!window.location.hash.startsWith("#history"))
        window.location.hash = `#history/month/${dayKey(new Date().toISOString())}`;
      setHistoryOn(true);
    },
    closeHistory: () => {
      window.history.pushState(null, "", `${window.location.pathname}${window.location.search}`);
      setHistoryOn(false);
      historyRef.current?.focus();
    },
  };

  const phase = startPhase(state);
  const active = activeFeature(FEATURES, ctx);

  return (
    <AppShell
      phase={phase}
      flow={state.flow}
      uiState={state.flow === "composing" ? phase : state.flow}
      headerStart={boardFeature.headerStart?.(ctx)}
      headerEnd={FEATURES.map((f) => (f.headerEnd ? <Fragment key={f.id}>{f.headerEnd(ctx)}</Fragment> : null))}
    >
      {active?.render?.(ctx)}
    </AppShell>
  );
}
