import {
  SESSION_KEY,
  TYPE_LABEL,
  applyOp,
  applySheet,
  confirmLine,
  dimensionTravelMachine,
  emptySnapshot,
  needsConfirm,
  parseOp,
  saidOf,
  folderSourceOf,
  snapshotFromFolder,
  startPhase,
  type ArchifyLiteSpec,
  type DimensionAxis,
  type DimensionBookmark,
  type DimensionCoordinate,
  type FolderInspection,
  type FolderSource,
  type DataModel,
  type ElyxStatus,
  type Flow,
  type OpCall,
  type Phase,
  type Snapshot,
  type ViewLens,
} from "@p10ns11y/sdk";
import { HomeIcon, Maximize2Icon, PanelLeftCloseIcon, PanelLeftIcon, PanelRightIcon, TerminalIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { Actor } from "xstate";
import {
  keeps,
  loadBootState,
  removeProject,
  saveCurrentId,
  saveProjects,
  saveSessionRev,
  titleOf,
  upsertProject,
  type Project,
} from "@/lib/storage";
import { useMachineActor } from "@/lib/actor";
import { adoptedDiskCopyIsStale, resolveAutosaveProjectId } from "@/lib/boardPersistence";
import { fetchElyxStatus } from "@/lib/elyxClient";
import { currentFolder, startFolderPreview, stopFolderPreview } from "@/lib/folderClient";
import {
  actOnJourney,
  fetchJourney,
  focusJourney,
  getJourneyForProject,
  listJourneysSnapshot,
  mutateJourney,
  openSessionJourney,
  startFolderJourney,
  startJourney,
  stopJourney,
  useJourneyState,
} from "@/lib/journeyClient";
import { folderPreviewMachine } from "@/features/folder/folderPreviewMachine";
import {
  forgetWorkspaceProject,
  loadWorkspace,
  projectNeedsDiskWrite,
  runSessionWrite,
  runStoreWrite,
  saveWorkspaceProjectIfCurrent,
  saveWorkspaceSession,
} from "@/lib/workspaceStore";
import { useVoiceCommands, type VoiceCommands } from "@/lib/use-voice";
import { registerBoardTools } from "@/lib/webmcp";
import type { FeatureDef } from "@/shell/registry";
import { Badge, Button, Separator } from "@/ui";
import { routeOf } from "./BoardBox";
import { BoardSurface } from "./BoardSurface";
import { boardSessionMachine } from "./boardSessionMachine";
import { designFaceMachine } from "./designFaceMachine";
import { diagramCanvasMachine } from "./diagramCanvasMachine";
import { elyxScreenForBoard, examplePreviewPath, keepChosenElyxFile, withExampleKey } from "./exampleBind";
import { webMcpAskMachine } from "./webMcpAskMachine";
import { workspaceStoreMachine } from "./workspaceStoreMachine";
import { workspaceUiMachine } from "./workspaceUiMachine";

type PanelMode = "none" | "questions" | "agent";
const COLLAPSED_KEY = "visualizer:projects-collapsed:v1";
const readRailPreference = (): "open" | "closed" | "unset" => {
  try {
    const stored = localStorage.getItem(COLLAPSED_KEY);
    if (stored === "1") return "closed";
    if (stored === "0") return "open";
    return "unset";
  } catch {
    return "unset";
  }
};
export type BoardState = {
  state: Snapshot;
  setState: Dispatch<SetStateAction<Snapshot>>;
  commit: (next: { state: Snapshot; error?: string }) => void;
  commitDataModel: (surfaceId: string, next: DataModel) => void;
  projectId: string | undefined;
  projects: Project[];
  openProject: (p: Project) => void;
  leaveProject: () => void;
  forgetProject: (p: Project) => void;
  railOpen: boolean;
  toggleRail: () => void;
  panel: PanelMode;
  agentFull: boolean;
  setAgentFull: (v: boolean) => void;
  zen: boolean;
  zenListening: boolean;
  enterZen: () => void;
  exitZen: () => void;
  toggleZenVoice: () => void;
  closeInspector: () => void;
  openQuestions: () => void;
  openAgent: () => void;
  status: string;
  setStatus: (t: string) => void;
  undo: Snapshot | null;
  setUndo: (s: Snapshot | null) => void;
  quietUndo: RefObject<boolean>;
  agentAsk: { sentence: string; answer: (yes: boolean) => void } | null;
  selection: string[];
  setSelection: (ids: string[]) => void;
  addOpen: boolean;
  setAddOpen: Dispatch<SetStateAction<boolean>>;
  voice: VoiceCommands;
  diagramSpecs: Record<string, ArchifyLiteSpec>;
  setDiagramSpec: (sheet: string, spec: ArchifyLiteSpec) => void;
  canvasMode: "view" | "edit" | "sketch";
  setCanvasMode: (sheet: string, mode: "view" | "edit" | "diagram") => void;
  selectSheet: (sheet: string) => void;
  diagramActor: Actor<typeof diagramCanvasMachine>;
  htmlBlobs: Record<string, string>;
  setHtmlBlob: (sheet: string, fileId: string | null) => void;
  elyxStatus: ElyxStatus;
  elyxFile: string;
  elyxRef?: string;
  elyxTheme?: "light" | "dark";
  setElyxFile: (file: string) => void;
  designFace: "design" | "preview";
  setDesignFace: (face: "design" | "preview") => void;
  previewPath: string | undefined;
  openFolderProject: (inspection: FolderInspection) => void;
  bindProjectForJourney?: (snapshot: Snapshot) => string;
  refreshFolder: (inspection: FolderInspection) => void;
  setFolderDesign: (patch: Partial<FolderSource>) => void;
  folderLive: boolean;
  folderPreview: FolderPreviewView;
  storePhase: "loading" | "ready" | "saving" | "unsaved" | "offline";
  dimensionLens: ViewLens;
  dimensionCoordinate: DimensionCoordinate;
  dimensionAxes: DimensionAxis[];
  dimensionBookmarks: DimensionBookmark[];
  dimensionCanBack: boolean;
  dimensionCanForward: boolean;
  dimensionFocusUnknowns: boolean;
  moveDimension: (axisId: string, value: string) => void;
  toggleDimensionLens: () => void;
  setDimensionLens: (lens: ViewLens) => void;
  addCustomDimensionAxis: (axis: DimensionAxis) => void;
  bookmarkDimension: (label: string) => void;
  jumpDimensionBookmark: (id: string) => void;
  jumpDimensionBack: () => void;
  jumpDimensionForward: () => void;
  toggleDimensionUnknowns: () => void;
};

export type FolderPreviewView = {
  status: "stopped" | "starting" | "running" | "stopping" | "failed";
  url: string;
  error: string;
  start: () => void;
  stop: () => void;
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
  "h-8 gap-1.5 rounded-full border border-border/80 bg-card/85 px-3 text-xs text-foreground shadow-xs transition-all duration-200 ease-(--ease-gem) hover:border-gem/55 hover:bg-gem-wash/60 aria-expanded:border-gem aria-expanded:bg-gem-wash aria-expanded:text-foreground [&_svg]:text-gem";

export function useBoardSlice() {
  const [boot] = useState(loadBootState);
  const journeySnap = useJourneyState();
  const [state, setState] = useState<Snapshot>(() => withExampleKey(boot.state));
  const [status, setStatus] = useState("");
  const [undo, setUndo] = useState<Snapshot | null>(null);
  const [selection, setSelection] = useState<string[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [diagramSpecs, setDiagramSpecs] = useState<Record<string, ArchifyLiteSpec>>(
    () => boot.state.diagramSpecs ?? {},
  );
  const [htmlBlobs, setHtmlBlobs] = useState<Record<string, string>>({});
  const [elyxStatus, setElyxStatus] = useState<ElyxStatus>({ status: "off" });
  const [elyxFile, setElyxFile] = useState<string>("");
  const [elyxRef, setElyxRef] = useState<string | undefined>(undefined);
  const [elyxTheme, setElyxTheme] = useState<"light" | "dark" | undefined>(undefined);
  const elyxProbedRef = useRef(false);
  const elyxChosenRef = useRef(false);
  const elyxBindRef = useRef("");
  const elyxFilesRef = useRef(elyxStatus.files);
  elyxFilesRef.current = elyxStatus.files;
  const [diskReady, setDiskReady] = useState(false);
  const [storeHydrated, setStoreHydrated] = useState(false);
  const [storePhase, setStorePhase] = useState<"loading" | "ready" | "saving" | "unsaved" | "offline">("loading");
  const diskEpoch = useRef(0);
  const forgotten = useRef(new Set<string>());
  const knownUpdatedAt = useRef(boot.updatedAt);
  const diskWritten = useRef(new Set<string>());
  const [agentAsk, setAgentAsk] = useState<{ sentence: string; answer: (yes: boolean) => void } | null>(null);
  const [projects, setProjects] = useState<Project[]>(boot.projects);
  const projectsRef = useRef(projects);
  projectsRef.current = projects;
  const [projectId, setProjectId] = useState<string | undefined>(boot.projectId);
  const projectIdRef = useRef(projectId);
  projectIdRef.current = projectId;
  const toggleRef = useRef<HTMLButtonElement>(null);
  const agentToggleRef = useRef<HTMLButtonElement>(null);
  const railToggleRef = useRef<HTMLButtonElement>(null);
  const zenToggleRef = useRef<HTMLButtonElement>(null);
  const quietUndo = useRef(false);
  const stateRef = useRef(state);
  // Counts local edits in this tab. Answers do not always raise snapshot.revision, so this is the
  // reliable way to tell that the board changed while a disk save was in flight.
  const localEditSeq = useRef(0);
  // For each updatedAt this tab wrote, the edit count of the snapshot it wrote.
  const savedSeqByUpdatedAt = useRef(new Map<number, number>());
  const [saveRetry, setSaveRetry] = useState(0);
  const noteLocalEdit = () => {
    localEditSeq.current += 1;
  };
  const editState: Dispatch<SetStateAction<Snapshot>> = (action) => {
    noteLocalEdit();
    setState(action);
  };
  const rememberSavedSeq = (updatedAt: number, seq: number) => {
    const prev = savedSeqByUpdatedAt.current.get(updatedAt);
    savedSeqByUpdatedAt.current.set(updatedAt, prev === undefined ? seq : Math.min(prev, seq));
  };
  // A save that started before a newer local edit can find this tab's own earlier write on disk and
  // report it as newer. Taking it would undo the newer edit (an answer or Hand off jumps back).
  // Keep the board when the disk copy has a lower revision, when the board changed after this save
  // began, or when the disk copy is an earlier write from this tab. Then note the disk time so the
  // next save is accepted, and let the caller save the newer board.
  const keepLiveBoard = (restored: Snapshot, adoptedUpdatedAt: number, seqAtSave: number) => {
    const adoptedSeq = savedSeqByUpdatedAt.current.get(adoptedUpdatedAt);
    const stale = adoptedDiskCopyIsStale({
      adoptedRevision: restored.revision ?? 0,
      liveRevision: stateRef.current.revision ?? 0,
      seqAtSave,
      liveSeq: localEditSeq.current,
      adoptedSeq,
    });
    if (!stale) return false;
    knownUpdatedAt.current = Math.max(knownUpdatedAt.current, adoptedUpdatedAt);
    saveSessionRev(knownUpdatedAt.current);
    return true;
  };
  const elyxFileRef = useRef("");
  const elyxRefRef = useRef<string | undefined>(undefined);
  const sessionActor = useMachineActor(boardSessionMachine);
  const storeActor = useMachineActor(workspaceStoreMachine);
  const askActor = useMachineActor(webMcpAskMachine);
  const uiActor = useMachineActor(workspaceUiMachine);
  const diagramActor = useMachineActor(diagramCanvasMachine);
  const designFaceActor = useMachineActor(designFaceMachine);
  const previewActor = useMachineActor(folderPreviewMachine);
  const dimensionActor = useMachineActor(dimensionTravelMachine);
  const [folderLive, setFolderLive] = useState(false);
  const folderLiveRef = useRef(folderLive);
  folderLiveRef.current = folderLive;
  const [, setUiTick] = useState(0);
  useEffect(() => {
    const actor = storeActor.current;
    const sync = () => {
      const value = actor.getSnapshot().value;
      if (value === "loading" || value === "ready" || value === "saving" || value === "unsaved" || value === "offline")
        setStorePhase(value);
    };
    sync();
    const sub = actor.subscribe(sync);
    return () => sub.unsubscribe();
  }, [storeActor]);
  useEffect(() => {
    const sub = uiActor.current.subscribe(() => setUiTick((n) => n + 1));
    const preference = readRailPreference();
    const railOpenNow = uiActor.current.getSnapshot().context.railOpen;
    if (preference === "closed" && railOpenNow) uiActor.current.send({ type: "TOGGLE_RAIL" });
    if (preference === "open" && !railOpenNow) uiActor.current.send({ type: "TOGGLE_RAIL" });
    return () => sub.unsubscribe();
  }, [uiActor]);
  useEffect(() => {
    const sub = diagramActor.current.subscribe(() => setUiTick((n) => n + 1));
    return () => sub.unsubscribe();
  }, [diagramActor]);
  useEffect(() => {
    const sub = designFaceActor.current.subscribe(() => setUiTick((n) => n + 1));
    return () => sub.unsubscribe();
  }, [designFaceActor]);
  useEffect(() => {
    const sub = previewActor.current.subscribe(() => setUiTick((n) => n + 1));
    return () => sub.unsubscribe();
  }, [previewActor]);
  useEffect(() => {
    const sub = dimensionActor.current.subscribe(() => setUiTick((n) => n + 1));
    return () => sub.unsubscribe();
  }, [dimensionActor]);
  const journeyHydratedRef = useRef<string | null>(null);
  const hydratedSavedProjectRef = useRef(Boolean(boot.projectId));
  useEffect(() => {
    void fetchJourney();
  }, []);
  useEffect(() => {
    if (!state.type || state.exampleKey || !projectId) {
      journeyHydratedRef.current = null;
      return;
    }
    const existing = getJourneyForProject(projectId);
    if (existing) {
      journeyHydratedRef.current = projectId;
      return;
    }
    if (journeyHydratedRef.current === projectId) return;
    journeyHydratedRef.current = projectId;
    let cancelled = false;
    void fetchJourney(projectId).then((found) => {
      if (cancelled) return;
      if (found && (!found.projectId || found.projectId === projectId)) {
        if (found.stage === "running" && found.app.status !== "running") {
          void focusJourney(projectId);
        }
        return;
      }
      if (hydratedSavedProjectRef.current || stateRef.current.folder) {
        void openSessionJourney(projectId, stateRef.current);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [state.type, state.exampleKey, projectId]);
  useEffect(() => {
    if (diagramActor.current.getSnapshot().context.sheet !== state.activeSheet) {
      diagramActor.current.send({ type: "SELECT_SHEET", sheet: state.activeSheet });
    }
  }, [state.activeSheet, diagramActor]);
  useEffect(() => {
    if (projectId && sessionActor.current.getSnapshot().matches("draft")) {
      sessionActor.current.send({ type: "BIND_PROJECT", projectId });
    }
  }, [projectId, sessionActor]);

  const voice = useVoiceCommands({
    state,
    selection,
    onSay: setStatus,
    route: routeOf,
    onState: (next, prev) => {
      noteLocalEdit();
      quietUndo.current = true;
      setUndo(prev);
      setState({
        ...next,
        diagramSpecs: next.diagramSpecs ?? prev.diagramSpecs ?? {},
        dataModels: next.dataModels ?? prev.dataModels ?? {},
      });
      setDiagramSpecs(next.diagramSpecs ?? prev.diagramSpecs ?? {});
    },
    onUndo: () => {
      if (!undo) return;
      noteLocalEdit();
      setState(undo);
      setDiagramSpecs(undo.diagramSpecs ?? {});
      setUndo(null);
    },
  });

  const uiSnap = uiActor.current.getSnapshot();
  const railOpen = uiSnap.context.railOpen;
  const toggleRail = () => {
    const wasOpen = uiActor.current.getSnapshot().context.railOpen;
    uiActor.current.send({ type: "TOGGLE_RAIL" });
    const nextOpen = uiActor.current.getSnapshot().context.railOpen;
    try {
      localStorage.setItem(COLLAPSED_KEY, nextOpen ? "0" : "1");
    } catch {
      // ignore storage failure in private mode
    }
    if (wasOpen && !nextOpen) railToggleRef.current?.focus();
  };
  const zen = uiSnap.matches("zenQuiet") || uiSnap.matches("zenListening");
  const zenListening = uiSnap.matches("zenListening");
  const inspector = uiSnap.context.inspector;
  const panel: PanelMode =
    inspector === "questions" ? "questions" : inspector === "agent" || inspector === "agentExpanded" ? "agent" : "none";
  const agentFull = inspector === "agentExpanded";
  const setAgentFull = (v: boolean) => uiActor.current.send({ type: v ? "EXPAND_AGENT" : "SHRINK_AGENT" });
  const enterZen = () => {
    voice.stop();
    uiActor.current.send({ type: "ENTER_ZEN" });
  };
  const exitZen = () => {
    voice.stop();
    uiActor.current.send({ type: "EXIT_ZEN" });
    window.requestAnimationFrame(() => zenToggleRef.current?.focus());
  };
  const toggleZenVoice = () => {
    const wantListening = !zenListening;
    if (voice.canListen && voice.listening !== wantListening) voice.toggle();
    uiActor.current.send({ type: wantListening ? "START_VOICE" : "STOP_VOICE" });
  };
  const closeInspector = () => {
    const closing = panel;
    uiActor.current.send({ type: "CLOSE_INSPECTOR" });
    if (closing === "agent") agentToggleRef.current?.focus();
    else if (closing === "questions") toggleRef.current?.focus();
  };
  const openQuestions = () => {
    uiActor.current.send({ type: "OPEN_QUESTIONS" });
  };
  const openAgent = () => {
    uiActor.current.send({ type: "OPEN_AGENT" });
  };
  const commit = (next: { state: Snapshot; error?: string }) => {
    noteLocalEdit();
    sessionActor.current.send({ type: "COMMIT_SNAPSHOT" });
    setState({
      ...next.state,
      diagramSpecs: next.state.diagramSpecs ?? stateRef.current.diagramSpecs ?? {},
      dataModels: next.state.dataModels ?? stateRef.current.dataModels ?? {},
    });
    setStatus(next.error ?? "");
  };
  const commitDataModel = (surfaceId: string, nextModel: DataModel) => {
    noteLocalEdit();
    sessionActor.current.send({ type: "COMMIT_SNAPSHOT" });
    setState((prev) => {
      const dataModels = { ...prev.dataModels, [surfaceId]: nextModel };
      const kept = { ...prev, dataModels };
      stateRef.current = { ...kept, diagramSpecs: prev.diagramSpecs ?? stateRef.current.diagramSpecs ?? {} };
      return kept;
    });
  };

  function onBoard(call: OpCall, kind: "op" | "confirm"): string {
    const parsed = parseOp(call.name, call.input);
    if (!parsed.ok) return parsed.error;
    if (kind === "confirm" || needsConfirm(parsed.call)) {
      voice.hold(parsed.call);
      return confirmLine(parsed.call);
    }
    const before = stateRef.current;
    const res = applyOp(before, parsed.call, "human");
    if (res.error) return (setStatus(res.error), res.error);
    if (res.state !== before) {
      noteLocalEdit();
      quietUndo.current = true;
      setUndo(before);
      const kept = {
        ...res.state,
        diagramSpecs: res.state.diagramSpecs ?? before.diagramSpecs ?? {},
        dataModels: res.state.dataModels ?? before.dataModels ?? {},
      };
      stateRef.current = kept;
      setState(kept);
    }
    const said = saidOf(parsed.call, "human");
    setStatus(said);
    return said;
  }

  const setDiagramSpec = (sheet: string, spec: ArchifyLiteSpec) => {
    noteLocalEdit();
    setDiagramSpecs((cur) => ({ ...cur, [sheet]: spec }));
    setState((snap) => ({ ...snap, diagramSpecs: { ...snap.diagramSpecs, [sheet]: spec } }));
    const activePid = projectIdRef.current;
    const currentJourney = getJourneyForProject(activePid);
    if (sheet === "system" && currentJourney && JSON.stringify(currentJourney.architecture) !== JSON.stringify(spec)) {
      void mutateJourney({ architecture: spec, ...(activePid ? { projectId: activePid } : {}) });
    }
  };
  const selectSheet = (sheet: string) => {
    diagramActor.current.send({ type: "SELECT_SHEET", sheet });
  };
  const setCanvasMode = (sheet: string, mode: "view" | "edit" | "diagram") => {
    if (diagramActor.current.getSnapshot().context.sheet !== sheet) {
      diagramActor.current.send({ type: "SELECT_SHEET", sheet });
    }
    if (mode === "edit") {
      diagramActor.current.send({ type: "SET_MODE_EDIT" });
    } else {
      diagramActor.current.send({ type: "SET_MODE_VIEW" });
    }
  };
  const persisted = useMemo(() => ({ ...state, diagramSpecs }), [state, diagramSpecs]);
  stateRef.current = persisted;
  elyxFileRef.current = elyxFile;
  elyxRefRef.current = elyxRef;
  const diagramSnap = diagramActor.current.getSnapshot();
  const canvasMode: "view" | "edit" | "sketch" = diagramSnap.matches("sketchMode")
    ? "sketch"
    : diagramSnap.matches("editMode")
      ? "edit"
      : "view";
  const setHtmlBlob = (sheet: string, fileId: string | null) => {
    setHtmlBlobs((cur) => {
      if (!fileId) {
        const next = { ...cur };
        delete next[sheet];
        return next;
      }
      return { ...cur, [sheet]: fileId };
    });
  };

  useEffect(() => {
    if (!state.type || elyxProbedRef.current) return;
    const controller = new AbortController();
    void fetchElyxStatus({ signal: controller.signal }).then((next) => {
      if (controller.signal.aborted) return;
      elyxProbedRef.current = true;
      setElyxStatus(next);
      if (next.status === "ready" && next.files && next.files.length > 0) {
        setElyxFile(elyxScreenForBoard(next.files, stateRef.current));
      }
    });
    return () => controller.abort();
  }, [state.type]);

  const elyxBind = `${projectId ?? ""}:${state.exampleKey ?? ""}:${state.type ?? ""}:${state.folder?.name ?? ""}:${folderLive}`;
  const elyxReady = elyxStatus.status === "ready";
  const elyxFilesKey = (elyxStatus.files ?? []).join("\0");
  useEffect(() => {
    if (elyxBindRef.current !== elyxBind) {
      elyxBindRef.current = elyxBind;
      elyxChosenRef.current = false;
    }
    if (!stateRef.current.type) {
      setElyxFile("");
      return;
    }
    const files = elyxFilesRef.current ?? [];
    if (stateRef.current.folder) {
      // Open folder: Design shows the opened folder's own .elyx files, and only while the runner holds it.
      const live = folderLiveRef.current && elyxReady;
      setElyxFile((cur) => (!live ? "" : files.includes(cur) ? cur : (files[0] ?? "")));
      return;
    }
    if (!elyxReady || files.length === 0) return;
    setElyxFile((cur) =>
      elyxChosenRef.current
        ? keepChosenElyxFile(cur, files, stateRef.current)
        : elyxScreenForBoard(files, stateRef.current),
    );
  }, [elyxBind, elyxReady, elyxFilesKey]);

  useEffect(
    () =>
      registerBoardTools({
        read: () => stateRef.current,
        handoffExtras: () => ({
          system: stateRef.current.diagramSpecs?.system,
          elyx: elyxFileRef.current
            ? { file: elyxFileRef.current, ...(elyxRefRef.current ? { ref: elyxRefRef.current } : {}) }
            : undefined,
        }),
        apply: (next, prev, said) => {
          noteLocalEdit();
          const kept = {
            ...next,
            diagramSpecs: next.diagramSpecs ?? prev.diagramSpecs ?? {},
            dataModels: next.dataModels ?? prev.dataModels ?? {},
          };
          stateRef.current = kept;
          quietUndo.current = true;
          setUndo(prev);
          setState(kept);
          setDiagramSpecs(kept.diagramSpecs ?? {});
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
        renderDiagram: (spec, sheet, target) => {
          setDiagramSpec(sheet, spec);
          if (diagramActor.current.getSnapshot().context.sheet !== sheet) {
            diagramActor.current.send({ type: "SELECT_SHEET", sheet });
          }
          if (target !== "excalidraw" && sheet === "system") {
            diagramActor.current.send({ type: "SET_MODE_VIEW" });
            setStatus(`Browser agent: Rendered ${spec.title} on ${sheet}.`);
          }
        },
        renderElyx: ({ file, ref, theme }) => {
          elyxChosenRef.current = true;
          setElyxFile(file);
          setElyxRef(ref);
          setElyxTheme(theme);
          setElyxStatus((cur) => {
            if (cur.status === "ready" && cur.files?.includes(file)) return cur;
            return cur.status === "ready"
              ? { ...cur, files: [...(cur.files ?? []), file] }
              : { status: "ready", files: [file] };
          });
          const before = stateRef.current;
          if (before.activeSheet !== "app") {
            noteLocalEdit();
            const switched = applySheet(before, "app");
            stateRef.current = switched.state;
            setState(switched.state);
          }
          diagramActor.current.send({ type: "SELECT_SHEET", sheet: "app" });
          designFaceActor.current.send({ type: "SHOW_DESIGN" });
          setStatus(`Browser agent: Rendered Elyx ${file}${ref ? ` (#${ref})` : ""}.`);
        },
        travelDimension: ({ axisId, value, lens }) => {
          if (axisId && value) dimensionActor.current.send({ type: "MOVE_AXIS", axisId, value });
          if (lens) dimensionActor.current.send({ type: "SET_LENS", lens });
          const snap = dimensionActor.current.getSnapshot();
          return {
            coordinate: snap.context.coordinate,
            lens: snap.matches("skeletal") ? "skeletal" : "solid",
          };
        },
        readJourney: (pid) => getJourneyForProject(pid ?? projectIdRef.current),
        listJourneys: () => listJourneysSnapshot(),
        startJourney: async (input) => {
          if (input.folderPath) {
            const targetPid = input.projectId ?? crypto.randomUUID();
            journeyHydratedRef.current = targetPid;
            const started = await startFolderJourney({ folderPath: input.folderPath, projectId: targetPid });
            if (started) {
              const folderSnap: Snapshot = {
                ...emptySnapshot(),
                type: "webApp",
                text: started.prompt,
                activeSheet: "app",
                ...(started.architecture ? { diagramSpecs: { system: started.architecture } } : {}),
              };
              bindProjectWithId(targetPid, folderSnap);
            }
            return started;
          }
          const clean = (input.prompt ?? "").replace(/\s+/g, " ").trim();
          if (!clean) return null;
          const before = stateRef.current;
          const prompted = applyOp(before, { name: "prompt", input: { text: clean } }, "agent");
          const nextSnap: Snapshot = {
            ...prompted.state,
            type: prompted.state.type ?? "webApp",
            activeSheet: "app",
          };
          const pid = input.projectId ? bindProjectWithId(input.projectId, nextSnap) : bindProjectForJourney(nextSnap);
          const started = await startJourney(clean, { projectId: pid });
          if (started?.architecture) setDiagramSpec("system", started.architecture);
          return started;
        },
        actJourney: async (input) => {
          const targetPid = input.projectId ?? projectIdRef.current;
          const updated = await actOnJourney({ ...input, ...(targetPid ? { projectId: targetPid } : {}) });
          if (input.action === "focus" && targetPid) {
            const proj = projectsRef.current.find((item) => item.id === targetPid);
            if (proj) openProject(proj);
          }
          if (updated?.architecture) setDiagramSpec("system", updated.architecture);
          if (input.action === "stop" && (!targetPid || targetPid === projectIdRef.current)) resetBoard();
          return updated;
        },
      }),
    [],
  );

  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(persisted));
    } catch {
      setStatus("This board is too big for the browser to keep. Remove a picture to keep working safely.");
    }
    if (!diskReady) return;
    const timer = window.setTimeout(() => {
      void runSessionWrite(() => saveWorkspaceSession(projectId ?? null, persisted));
    }, 160);
    return () => window.clearTimeout(timer);
  }, [persisted, projectId, diskReady]);

  useEffect(() => {
    let cancelled = false;
    const epoch = diskEpoch.current;
    void loadWorkspace().then((disk) => {
      if (cancelled) return;
      setDiskReady(true);
      const finishHydration = () => {
        setStoreHydrated(true);
      };
      if (!disk) {
        storeActor.current.send({ type: "OFFLINE" });
        finishHydration();
        return;
      }
      storeActor.current.send({ type: "HYDRATED" });
      if (epoch !== diskEpoch.current) {
        finishHydration();
        return;
      }
      if (disk.projects.length > 0) {
        const byId = new Map(projectsRef.current.map((project) => [project.id, project]));
        for (const project of disk.projects) {
          if (forgotten.current.has(project.id)) continue;
          const current = byId.get(project.id);
          if (!current || project.updatedAt >= current.updatedAt) byId.set(project.id, project);
        }
        const merged = [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 40);
        setProjects(merged);
        saveProjects(localStorage, merged);
      }
      if (!stateRef.current.type && disk.snapshot?.type && epoch === diskEpoch.current) {
        if (disk.currentId && forgotten.current.has(disk.currentId)) {
          finishHydration();
          return;
        }
        if (disk.currentId) {
          hydratedSavedProjectRef.current = true;
          sessionActor.current.send({ type: "BIND_PROJECT", projectId: disk.currentId });
          setProjectId(disk.currentId);
        }
        const restored = withExampleKey(disk.snapshot);
        setState(restored);
        setDiagramSpecs(restored.diagramSpecs ?? {});
        const restoredProject = disk.currentId
          ? disk.projects.find((project) => project.id === disk.currentId)
          : undefined;
        knownUpdatedAt.current = restoredProject?.updatedAt ?? disk.updatedAt;
        saveSessionRev(knownUpdatedAt.current);
        finishHydration();
        return;
      }
      if (stateRef.current.type) {
        const id = projectIdRef.current ?? disk.currentId ?? undefined;
        if (id && forgotten.current.has(id)) {
          finishHydration();
          return;
        }
        const diskProject = id ? disk.projects.find((project) => project.id === id) : undefined;
        if (diskProject && diskProject.updatedAt > knownUpdatedAt.current) {
          sessionActor.current.send({ type: "BIND_PROJECT", projectId: diskProject.id });
          setProjectId(diskProject.id);
          const restored = withExampleKey(diskProject.snapshot);
          setState(restored);
          setDiagramSpecs(restored.diagramSpecs ?? {});
          knownUpdatedAt.current = diskProject.updatedAt;
          saveSessionRev(diskProject.updatedAt);
          diskWritten.current.add(diskProject.id);
          finishHydration();
          return;
        }
        if (disk.snapshot?.type && disk.updatedAt > knownUpdatedAt.current && (!id || disk.currentId === id)) {
          if (disk.currentId) {
            sessionActor.current.send({ type: "BIND_PROJECT", projectId: disk.currentId });
            setProjectId(disk.currentId);
          }
          const restored = withExampleKey(disk.snapshot);
          setState(restored);
          setDiagramSpecs(restored.diagramSpecs ?? {});
          knownUpdatedAt.current = disk.updatedAt;
          saveSessionRev(disk.updatedAt);
          finishHydration();
          return;
        }
        void runStoreWrite(storeActor.current, async () => {
          const persisted = {
            ...stateRef.current,
            diagramSpecs: stateRef.current.diagramSpecs ?? {},
            dataModels: stateRef.current.dataModels ?? {},
          };
          const seqAtSave = localEditSeq.current;
          await runSessionWrite(() => saveWorkspaceSession(id ?? null, persisted));
          if (!id) return true;
          const updatedAt = Date.now();
          rememberSavedSeq(updatedAt, seqAtSave);
          const project = {
            id,
            title: titleOf(stateRef.current, TYPE_LABEL[stateRef.current.type as keyof typeof TYPE_LABEL]),
            type: stateRef.current.type as string,
            done: stateRef.current.flow === "handedOff",
            updatedAt,
            snapshot: persisted,
          };
          const written = await saveWorkspaceProjectIfCurrent(project, knownUpdatedAt.current, forgotten.current);
          if (written.adopted) {
            const restored = withExampleKey(written.adopted.snapshot);
            if (keepLiveBoard(restored, written.adopted.updatedAt, seqAtSave)) {
              diskWritten.current.delete(id);
              setSaveRetry((n) => n + 1);
              return true;
            }
            setState(restored);
            setDiagramSpecs(restored.diagramSpecs ?? {});
            knownUpdatedAt.current = written.adopted.updatedAt;
            saveSessionRev(written.adopted.updatedAt);
            return true;
          }
          if (written.ok && !written.skipped) {
            knownUpdatedAt.current = updatedAt;
            saveSessionRev(updatedAt);
            diskWritten.current.add(id);
          }
          return written.ok;
        });
      }
      finishHydration();
    });
    return () => {
      cancelled = true;
    };
  }, [sessionActor, storeActor]);

  useEffect(() => {
    if (!storeHydrated || !keeps(state)) return;
    const id = resolveAutosaveProjectId({
      projectId,
      snapshot: persisted,
      projects: projectsRef.current,
      forgotten: forgotten.current,
    });
    if (!id) return;
    if (sessionActor.current.getSnapshot().matches("draft"))
      sessionActor.current.send({ type: "BIND_PROJECT", projectId: id });
    if (projectId !== id) setProjectId(id);
    const existing = projectsRef.current.find((project) => project.id === id);
    const needsLocalWrite = projectNeedsDiskWrite(existing, persisted);
    if (!needsLocalWrite && (!diskReady || diskWritten.current.has(id))) return;
    if (needsLocalWrite && storeActor.current.getSnapshot().value !== "loading") {
      storeActor.current.send({ type: "DIRTY" });
    }
    const updatedAt = needsLocalWrite ? Date.now() : (existing?.updatedAt ?? Date.now());
    const next = needsLocalWrite
      ? upsertProject(
          projectsRef.current,
          id,
          persisted,
          titleOf(state, TYPE_LABEL[state.type as keyof typeof TYPE_LABEL]),
          updatedAt,
        )
      : projectsRef.current;
    if (needsLocalWrite) {
      projectsRef.current = next;
      setProjects(next);
      saveSessionRev(updatedAt);
      if (!saveProjects(localStorage, next))
        setStatus("Browser storage is full. Remove an old project or a picture so this board is kept.");
    }
    const saved = next.find((project) => project.id === id);
    if (!saved || !diskReady) return;
    diskWritten.current.add(id);
    const seqAtSave = localEditSeq.current;
    rememberSavedSeq(saved.updatedAt, seqAtSave);
    void runStoreWrite(storeActor.current, async () => {
      const written = await saveWorkspaceProjectIfCurrent(saved, knownUpdatedAt.current, forgotten.current);
      if (written.adopted) {
        const restored = withExampleKey(written.adopted.snapshot);
        if (keepLiveBoard(restored, written.adopted.updatedAt, seqAtSave)) {
          diskWritten.current.delete(id);
          setSaveRetry((n) => n + 1);
          return true;
        }
        setState(restored);
        setDiagramSpecs(restored.diagramSpecs ?? {});
        knownUpdatedAt.current = written.adopted.updatedAt;
        saveSessionRev(written.adopted.updatedAt);
        return true;
      }
      if (written.ok && !written.skipped) knownUpdatedAt.current = saved.updatedAt;
      return written.ok;
    });
  }, [state, persisted, projectId, diskReady, storeHydrated, sessionActor, storeActor, saveRetry]);

  useEffect(() => {
    saveCurrentId(projectId);
  }, [projectId]);

  useEffect(() => {
    if (!state.type) uiActor.current.send({ type: "RESET" });
  }, [state.type, uiActor]);
  useEffect(() => {
    if (panel === "none" && !railOpen && !zen) return undefined;
    const hasOpenPopup = () => {
      if (document.querySelector('[data-slot="voice-dock"]')) return true;
      const popups = document.querySelectorAll<HTMLElement>('[role="dialog"], [role="menu"], [role="listbox"]');
      for (const el of popups) {
        if (el.hidden || el.getAttribute("aria-hidden") === "true") continue;
        if (el.hasAttribute("data-open") || el.getAttribute("data-state") === "open") return true;
        const style = window.getComputedStyle(el);
        if (style.display !== "none" && style.visibility !== "hidden") return true;
      }
      return false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || addOpen || e.defaultPrevented || hasOpenPopup()) return;
      e.preventDefault();
      if (zen) voice.stop();
      if (railOpen) {
        try {
          localStorage.setItem(COLLAPSED_KEY, "1");
        } catch {
          // ignore storage failure in private mode
        }
      }
      uiActor.current.send({ type: "ESCAPE" });
      if (zen) {
        window.requestAnimationFrame(() => zenToggleRef.current?.focus());
      } else if (panel === "agent") {
        agentToggleRef.current?.focus();
      } else if (panel === "questions") {
        toggleRef.current?.focus();
      } else if (railOpen) {
        railToggleRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [panel, railOpen, zen, addOpen, uiActor]);

  const folderName = state.folder?.name;
  useEffect(() => {
    if (!folderName) {
      setFolderLive(false);
      return;
    }
    let off = false;
    void currentFolder().then((held) => {
      if (!off) setFolderLive(held?.name === folderName);
    });
    return () => {
      off = true;
    };
  }, [folderName, projectId]);

  const refreshElyxStatus = () => {
    void fetchElyxStatus().then((next) => {
      elyxProbedRef.current = true;
      elyxChosenRef.current = false;
      setElyxStatus(next);
    });
  };
  const resetBoard = () => {
    noteLocalEdit();
    diskEpoch.current += 1;
    setAddOpen(false);
    setUndo(null);
    setStatus("");
    setDiagramSpecs({});
    setHtmlBlobs({});
    sessionActor.current.send({ type: "CLEAR_SESSION" });
    if (askActor.current.getSnapshot().matches("asking")) askActor.current.send({ type: "ABORT" });
    uiActor.current.send({ type: "RESET" });
    diagramActor.current.send({ type: "RESET" });
    hydratedSavedProjectRef.current = false;
    setProjectId(undefined);
    setState(emptySnapshot());
    elyxChosenRef.current = false;
    setElyxFile("");
    designFaceActor.current.send({ type: "RESET" });
    dimensionActor.current.send({ type: "RESET" });
    saveCurrentId(undefined);
    saveSessionRev(0);
    knownUpdatedAt.current = 0;
  };
  const leaveProject = () => {
    // Journeys live in the runner and survive leaving to Start, returning, reloading, and switching projects.
    resetBoard();
    void runSessionWrite(() => saveWorkspaceSession(null, emptySnapshot()));
  };
  const bindProjectWithId = (id: string, nextSnap: Snapshot): string => {
    const updatedAt = Date.now();
    journeyHydratedRef.current = id;
    hydratedSavedProjectRef.current = true;
    noteLocalEdit();
    sessionActor.current.send({ type: "BIND_PROJECT", projectId: id });
    setProjectId(id);
    projectIdRef.current = id;
    saveCurrentId(id);
    stateRef.current = nextSnap;
    setState(nextSnap);
    setDiagramSpecs(nextSnap.diagramSpecs ?? {});
    const label = TYPE_LABEL[nextSnap.type as keyof typeof TYPE_LABEL] ?? "App";
    const title = nextSnap.folder?.name || titleOf(nextSnap, label);
    const nextList = upsertProject(projectsRef.current, id, nextSnap, title, updatedAt);
    projectsRef.current = nextList;
    setProjects(nextList);
    saveProjects(localStorage, nextList);
    saveSessionRev(updatedAt);
    knownUpdatedAt.current = updatedAt;
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(nextSnap));
    } catch {
      // ignore storage quota errors
    }
    return id;
  };
  const bindProjectForJourney = (nextSnap: Snapshot): string => bindProjectWithId(crypto.randomUUID(), nextSnap);
  const openFolderProject = (inspection: FolderInspection) => {
    previewActor.current.send({ type: "RESET" });
    resetBoard();
    const next = snapshotFromFolder(inspection);
    const id = bindProjectForJourney(next);
    setFolderLive(true);
    setStatus(`Connecting to SI and reading ${inspection.name}…`);
    refreshElyxStatus();
    void startFolderJourney({ projectId: id, useOpenFolder: true }).then((started) => {
      if (started) {
        if (started.architecture) setDiagramSpec("system", started.architecture);
        setStatus(started.statusLine);
      }
    });
  };
  const refreshFolder = (inspection: FolderInspection) => {
    noteLocalEdit();
    setState((cur) => ({ ...cur, folder: folderSourceOf(inspection, cur.folder) }));
    setFolderLive(true);
    setStatus(`Rescanned ${inspection.name}.`);
    refreshElyxStatus();
  };
  const setFolderDesign = (patch: Partial<FolderSource>) => {
    noteLocalEdit();
    setState((cur) => (cur.folder ? { ...cur, folder: { ...cur.folder, ...patch } } : cur));
  };
  const previewSnap = previewActor.current.getSnapshot();
  const folderPreview: FolderPreviewView = {
    status: previewSnap.value as FolderPreviewView["status"],
    url: previewSnap.context.url,
    error: previewSnap.context.error,
    start: () => {
      const script = stateRef.current.folder?.preview?.script;
      if (!script) return;
      previewActor.current.send({ type: "START" });
      void startFolderPreview(script).then((reply) => {
        if (reply.kind === "running") {
          previewActor.current.send({ type: "READY", url: reply.url });
          designFaceActor.current.send({ type: "SHOW_PREVIEW" });
        } else if (reply.kind === "failed") {
          previewActor.current.send({ type: "FAIL", error: reply.error });
        }
      });
    },
    stop: () => {
      previewActor.current.send({ type: "STOP" });
      designFaceActor.current.send({ type: "SHOW_DESIGN" });
      void stopFolderPreview().then(() => previewActor.current.send({ type: "STOPPED" }));
    },
  };
  const openProject = (p: Project) => {
    noteLocalEdit();
    diskEpoch.current += 1;
    setUndo(null);
    setStatus("");
    setHtmlBlobs({});
    journeyHydratedRef.current = p.id;
    hydratedSavedProjectRef.current = true;
    sessionActor.current.send({ type: "BIND_PROJECT", projectId: p.id });
    diagramActor.current.send({ type: "SELECT_SHEET", sheet: p.snapshot.activeSheet });
    setProjectId(p.id);
    projectIdRef.current = p.id;
    knownUpdatedAt.current = p.updatedAt;
    saveSessionRev(p.updatedAt);
    const restored = withExampleKey(p.snapshot);
    stateRef.current = restored;
    setState(restored);
    setDiagramSpecs(restored.diagramSpecs ?? {});
    designFaceActor.current.send({ type: "RESET" });
    if (!restored.exampleKey) {
      const existing = getJourneyForProject(p.id);
      if (existing) {
        void focusJourney(p.id);
      } else {
        void fetchJourney(p.id).then((found) => {
          if (found && (!found.projectId || found.projectId === p.id)) {
            void focusJourney(p.id);
          } else {
            void openSessionJourney(p.id, restored);
          }
        });
      }
    }
  };
  const forgetProject = (p: Project) => {
    forgotten.current.add(p.id);
    diskWritten.current.delete(p.id);
    const next = removeProject(projects, p.id);
    setProjects(next);
    saveProjects(localStorage, next);
    void stopJourney(p.id);
    void runStoreWrite(storeActor.current, () => forgetWorkspaceProject(p.id));
    if (projectIdRef.current === p.id) leaveProject();
  };
  const dimSnap = dimensionActor.current.getSnapshot();
  const dimensionLens: ViewLens = dimSnap.matches("skeletal") ? "skeletal" : "solid";
  const dimensionCoordinate = dimSnap.context.coordinate;
  const dimensionAxes = dimSnap.context.axes;
  const dimensionBookmarks = dimSnap.context.bookmarks;
  const dimensionCanBack = dimSnap.context.historyIndex > 0;
  const dimensionCanForward = dimSnap.context.historyIndex < dimSnap.context.history.length - 1;
  const dimensionFocusUnknowns = dimSnap.context.focusUnknowns;

  const board: BoardState = {
    state: persisted,
    setState: editState,
    commit,
    commitDataModel,
    projectId,
    projects,
    openProject,
    leaveProject,
    forgetProject,
    railOpen,
    toggleRail,
    panel,
    agentFull,
    setAgentFull,
    zen,
    zenListening,
    enterZen,
    exitZen,
    toggleZenVoice,
    closeInspector,
    openQuestions,
    openAgent,
    status,
    setStatus,
    undo,
    setUndo,
    quietUndo,
    agentAsk,
    selection,
    setSelection,
    addOpen,
    setAddOpen,
    voice,
    diagramSpecs,
    setDiagramSpec,
    canvasMode,
    setCanvasMode,
    selectSheet,
    diagramActor: diagramActor.current,
    htmlBlobs,
    setHtmlBlob,
    elyxStatus,
    elyxFile,
    elyxRef,
    elyxTheme,
    setElyxFile: (file) => {
      elyxChosenRef.current = Boolean(file);
      setElyxFile(file);
      if (file) designFaceActor.current.send({ type: "SHOW_DESIGN" });
    },
    designFace: designFaceActor.current.getSnapshot().matches("preview") ? "preview" : "design",
    setDesignFace: (face) => {
      designFaceActor.current.send({ type: face === "preview" ? "SHOW_PREVIEW" : "SHOW_DESIGN" });
    },
    previewPath: (folderPreview.status === "running" && folderPreview.url) || examplePreviewPath(state),
    openFolderProject,
    bindProjectForJourney,
    refreshFolder,
    setFolderDesign,
    folderLive,
    folderPreview,
    storePhase,
    dimensionLens,
    dimensionCoordinate,
    dimensionAxes,
    dimensionBookmarks,
    dimensionCanBack,
    dimensionCanForward,
    dimensionFocusUnknowns,
    moveDimension: (axisId, value) => dimensionActor.current.send({ type: "MOVE_AXIS", axisId, value }),
    toggleDimensionLens: () => dimensionActor.current.send({ type: "TOGGLE_LENS" }),
    setDimensionLens: (lens) => dimensionActor.current.send({ type: "SET_LENS", lens }),
    addCustomDimensionAxis: (axis) => dimensionActor.current.send({ type: "ADD_AXIS", axis }),
    bookmarkDimension: (label) =>
      dimensionActor.current.send({ type: "BOOKMARK", label, sheet: stateRef.current.activeSheet }),
    jumpDimensionBookmark: (id) => dimensionActor.current.send({ type: "JUMP_BOOKMARK", id }),
    jumpDimensionBack: () => dimensionActor.current.send({ type: "JUMP_BACK" }),
    jumpDimensionForward: () => dimensionActor.current.send({ type: "JUMP_FORWARD" }),
    toggleDimensionUnknowns: () => dimensionActor.current.send({ type: "TOGGLE_FOCUS_UNKNOWNS" }),
  };

  const activeJourney =
    !state.exampleKey && state.type
      ? ((projectId ? journeySnap.journeys[projectId] : undefined) ??
        (journeySnap.journey &&
        (!projectId || !journeySnap.journey.projectId || journeySnap.journey.projectId === projectId)
          ? journeySnap.journey
          : null))
      : null;
  const inActiveJourney = Boolean(activeJourney);

  const feature: FeatureDef = {
    id: "board",
    order: 50,
    matches: () => true,
    headerStart: (ctx) => {
      if (!state.type || zen) return null;
      if (inActiveJourney) {
        return (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 rounded-full border border-border/80 bg-card/85 px-3 text-xs text-foreground shadow-xs transition-colors hover:bg-muted"
            aria-label="Back to the start"
            title="Start page"
            onClick={leaveProject}
          >
            <HomeIcon className="size-3.5 text-muted-foreground" />
            <span>Home</span>
          </Button>
        );
      }
      const uiState = state.flow === "composing" ? startPhase(state) : state.flow;
      const last = state.log.at(-1)?.event;
      const mobile = ctx.role === "mobile";
      return (
        <div className="flex min-w-0 items-center gap-2">
          {mobile ? (
            <Button
              variant="ghost"
              size="icon"
              className="rounded-full border border-border/80 bg-card/85 shadow-xs"
              aria-label="Back to the start"
              title="Start page"
              onClick={leaveProject}
            >
              <HomeIcon className="size-4 text-phase" />
            </Button>
          ) : (
            <Button
              ref={toggleRef}
              variant="ghost"
              size="sm"
              data-gem="sapphire"
              className={PILL}
              aria-label="Questions"
              aria-expanded={panel === "questions"}
              onClick={() => uiActor.current.send({ type: "TOGGLE_QUESTIONS" })}
            >
              <PanelRightIcon />
              <span className="max-sm:hidden">Questions</span>
            </Button>
          )}
          <div
            className="phase-halo flex h-8 min-w-0 items-center gap-1.5 rounded-full border border-phase/55 bg-phase-wash px-3 text-foreground transition-all duration-200 ease-(--ease-gem)"
            data-chrome
          >
            <span className="size-2 shrink-0 rounded-full bg-phase ring-4 ring-phase/20" aria-hidden="true" />
            <span className="min-w-0 truncate font-mono text-xs font-medium">{STAGE[uiState]}</span>
            {!mobile && last && !STAGE_EV.has(last) ? <Badge variant="secondary">{LOG[last] ?? last}</Badge> : null}
          </div>
        </div>
      );
    },
    headerCenter: (ctx) => {
      if (!state.type || zen || ctx.role === "mobile" || inActiveJourney) return null;
      return (
        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 rounded-full border border-border/80 bg-card/85 px-3 text-xs text-foreground shadow-xs transition-all duration-200 ease-(--ease-gem) hover:border-phase/55 hover:bg-phase-wash/55"
            aria-label="Back to the start"
            title="Start page"
            onClick={leaveProject}
          >
            <HomeIcon className="size-3.5 text-phase" />
            <span className="max-sm:hidden">Start</span>
          </Button>
          <Button
            ref={zenToggleRef}
            variant="ghost"
            size="sm"
            data-gem="onyx"
            className={PILL}
            aria-label="Zen mode"
            onClick={enterZen}
          >
            <Maximize2Icon />
            <span className="max-sm:hidden">Zen</span>
          </Button>
        </div>
      );
    },
    headerEnd: (ctx) => {
      if (!state.type || zen || ctx.role === "mobile" || inActiveJourney) return null;
      return (
        <div className="flex items-center gap-1.5">
          <Button
            ref={agentToggleRef}
            variant="ghost"
            size="sm"
            data-gem="amethyst"
            className={PILL}
            aria-label="Local agent"
            aria-expanded={panel === "agent"}
            onClick={() => uiActor.current.send({ type: "TOGGLE_AGENT" })}
          >
            <TerminalIcon />
            <span className="max-sm:hidden">Agent</span>
          </Button>
          {projects.length > 0 ? (
            <>
              <Separator orientation="vertical" className="mx-0.5 h-4 self-center" />
              <Button
                ref={railToggleRef}
                variant="ghost"
                size="sm"
                data-gem="pearl"
                className={PILL}
                aria-label={`${railOpen ? "Hide" : "Show"} projects Workspace ${projects.length}`}
                aria-expanded={railOpen}
                onClick={toggleRail}
              >
                {railOpen ? <PanelLeftCloseIcon /> : <PanelLeftIcon />}
                <span className="max-sm:hidden">Workspace </span>
                <span className="text-micro font-mono text-muted-foreground tabular-nums">{projects.length}</span>
              </Button>
            </>
          ) : null}
        </div>
      );
    },
    render: (ctx) => <BoardSurface board={board} shell={ctx} />,
  };
  return { ...board, state: persisted, commit, projects, openProject, onBoard, feature };
}
