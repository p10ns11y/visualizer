import {
  SESSION_KEY,
  TYPE_LABEL,
  applyOp,
  confirmLine,
  emptySnapshot,
  needsConfirm,
  parseOp,
  saidOf,
  startPhase,
  type Flow,
  type OpCall,
  type Phase,
  type Snapshot,
} from "@p10ns11y/sdk";
import { ChevronLeftIcon, PanelRightIcon, TerminalIcon } from "lucide-react";
import { createActor } from "xstate";
import { useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import {
  CURRENT_KEY,
  keeps,
  loadProjects,
  loadSession,
  removeProject,
  saveProjects,
  titleOf,
  upsertProject,
  type Project,
} from "@/lib/storage";
import { registerBoardTools } from "@/lib/webmcp";
import type { FeatureDef } from "@/shell/registry";
import { Badge, Button, Separator } from "@/ui";
import { BoardView } from "./BoardView";
import { boardSessionMachine } from "./boardSessionMachine";
import { webMcpAskMachine } from "./webMcpAskMachine";

type PanelMode = "none" | "questions" | "agent";
type Face = "board" | "code" | "preview";
export type BoardState = {
  state: Snapshot;
  setState: Dispatch<SetStateAction<Snapshot>>;
  commit: (next: { state: Snapshot; error?: string }) => void;
  projects: Project[];
  openProject: (p: Project) => void;
  leaveProject: () => void;
  forgetProject: (p: Project) => void;
  panel: PanelMode;
  agentFull: boolean;
  setAgentFull: (v: boolean) => void;
  status: string;
  setStatus: (t: string) => void;
  undo: Snapshot | null;
  setUndo: (s: Snapshot | null) => void;
  quietUndo: RefObject<boolean>;
  agentAsk: { sentence: string; answer: (yes: boolean) => void } | null;
  selection: string[];
  setSelection: (ids: string[]) => void;
  face: Face;
  setFace: (f: Face) => void;
  addOpen: boolean;
  setAddOpen: Dispatch<SetStateAction<boolean>>;
  voiceHoldRef: RefObject<((call: OpCall) => void) | null>;
};

const STAGE: Record<Phase | Flow, string> = {
  empty: "Empty",
  drafting: "Drafting",
  picked: "Picked",
  refining: "Refining",
  composing: "Composing",
  reviewing: "Reviewing",
  handedOff: "Handed off",
};
const STAGE_EV = new Set(["REVIEW", "HANDOFF", "EDIT", "RESET"]);
const LOG: Record<string, string> = {
  REVIEW: "Review",
  HANDOFF: "Handoff",
  EDIT: "Edit",
  RESET: "Reset",
  ASK_HELP: "Ask",
  OPTIONS: "Options",
  DECIDE: "Decide",
  DISMISS: "Dismiss",
  ADD_TO_CANVAS: "On the board",
};
const PILL =
  "h-7 gap-1.5 rounded-full border-phase/30 bg-card/70 px-2.5 text-xs text-phase shadow-xs hover:border-phase/60 hover:bg-card hover:text-phase aria-expanded:border-phase aria-expanded:bg-phase aria-expanded:text-primary-foreground";

export function useBoardSlice() {
  const [state, setState] = useState<Snapshot>(loadSession);
  const [panel, setPanel] = useState<PanelMode>("none");
  const [agentFull, setAgentFull] = useState(false);
  const [status, setStatus] = useState("");
  const [undo, setUndo] = useState<Snapshot | null>(null);
  const [selection, setSelection] = useState<string[]>([]);
  const [face, setFace] = useState<Face>("board");
  const [addOpen, setAddOpen] = useState(false);
  const [agentAsk, setAgentAsk] = useState<{ sentence: string; answer: (yes: boolean) => void } | null>(null);
  const [projects, setProjects] = useState<Project[]>(() => loadProjects(localStorage));
  const [projectId, setProjectId] = useState<string | undefined>(
    () => sessionStorage.getItem(CURRENT_KEY) ?? undefined,
  );
  const toggleRef = useRef<HTMLButtonElement>(null);
  const quietUndo = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const voiceHoldRef = useRef<((call: OpCall) => void) | null>(null);
  const sessionActor = useRef(createActor(boardSessionMachine).start());
  const askActor = useRef(createActor(webMcpAskMachine).start());
  const commit = (next: { state: Snapshot; error?: string }) => {
    sessionActor.current.send({ type: "COMMIT_SNAPSHOT" });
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
    if (res.error) return (setStatus(res.error), res.error);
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
            const cancel = () => askActor.current.send({ type: "ABORT" });
            signal?.addEventListener("abort", cancel, { once: true });
            askActor.current.send({ type: "ASK", sentence, settle: finish });
            setAgentAsk({
              sentence,
              answer: (yes) => askActor.current.send({ type: "ANSWER", yes }),
            });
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
    if (sessionActor.current.getSnapshot().matches("draft") && projectId === undefined && stateRef.current !== state)
      return;
    const id = projectId ?? crypto.randomUUID();
    if (sessionActor.current.getSnapshot().matches("draft"))
      sessionActor.current.send({ type: "BIND_PROJECT", projectId: id });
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

  useEffect(() => setPanel(state.type ? "questions" : "none"), [state.type]);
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

  const leaveProject = () => {
    setAddOpen(false);
    setUndo(null);
    setStatus("");
    sessionActor.current.send({ type: "CLEAR_SESSION" });
    askActor.current.send({ type: "ABORT" });
    setProjectId(undefined);
    setState(emptySnapshot());
  };
  const openProject = (p: Project) => {
    setUndo(null);
    setStatus("");
    setFace("board");
    sessionActor.current.send({ type: "BIND_PROJECT", projectId: p.id });
    setProjectId(p.id);
    setState(p.snapshot);
  };
  const forgetProject = (p: Project) =>
    setProjects((list) => {
      const n = removeProject(list, p.id);
      saveProjects(localStorage, n);
      return n;
    });
  const board: BoardState = {
    state,
    setState,
    commit,
    projects,
    openProject,
    leaveProject,
    forgetProject,
    panel,
    agentFull,
    setAgentFull,
    status,
    setStatus,
    undo,
    setUndo,
    quietUndo,
    agentAsk,
    selection,
    setSelection,
    face,
    setFace,
    addOpen,
    setAddOpen,
    voiceHoldRef,
  };

  const feature: FeatureDef = {
    id: "board",
    order: 50,
    matches: () => true,
    headerStart: () => {
      if (!state.type) return null;
      const uiState = state.flow === "composing" ? startPhase(state) : state.flow;
      const last = state.log.at(-1)?.event;
      return (
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Back to the start" onClick={leaveProject}>
            <ChevronLeftIcon />
          </Button>
          <div
            className="flex h-8 items-center gap-1 rounded-full border border-phase bg-phase-wash pr-0.5 pl-3 text-phase transition-colors duration-200 ease-(--ease-gem)"
            data-chrome
          >
            <span className="size-2 rounded-full bg-phase ring-4 ring-phase/20" aria-hidden="true" />
            <span className="pl-1 font-mono text-xs">{STAGE[uiState]}</span>
            {last && !STAGE_EV.has(last) ? <Badge variant="secondary">{LOG[last] ?? last}</Badge> : null}
            <Separator orientation="vertical" className="mx-1 h-4 self-center" />
            {(
              [
                ["questions", "Questions", "Questions", PanelRightIcon, toggleRef],
                ["agent", "Local agent", "Agent", TerminalIcon, undefined],
              ] as const
            ).map(([id, aria, text, Icon, ref]) => (
              <Button
                key={id}
                ref={ref}
                variant="ghost"
                size="sm"
                className={PILL}
                aria-label={aria}
                aria-expanded={panel === id}
                onClick={() => setPanel((o) => (o === id ? "none" : id))}
              >
                <Icon />
                <span className="max-sm:hidden">{text}</span>
              </Button>
            ))}
          </div>
        </div>
      );
    },
    render: (ctx) => <BoardView board={board} shell={ctx} />,
  };
  return { state, commit, projects, openProject, onBoard, feature };
}
