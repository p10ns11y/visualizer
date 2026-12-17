import {
  SESSION_KEY,
  TYPE_LABEL,
  applyAddItem,
  applyAddSheet,
  applyAnswer,
  applyAsk,
  applyAttach,
  applyConfirm,
  applyDecide,
  applyDismiss,
  applyFlow,
  applyModel,
  applyOp,
  applyPick,
  applyPrompt,
  applySetItems,
  applySheet,
  applyWords,
  confirmLine,
  emptySnapshot,
  dayKey,
  handoffOf,
  isAppType,
  needsConfirm,
  orderedTypes,
  parseOp,
  restoreSession,
  saidOf,
  startPhase,
  type AppType,
  type Flow,
  type OpCall,
  type Phase,
  type Snapshot,
} from "@p10ns11y/sdk";
import { BoardBox, boxText, commandToken, routeOf, sheetLabel } from "./board-box";
import { createTokenInputController } from "@ui-sdk/react/token-input";
import { Radio } from "@ui-sdk/react/radio";
import {
  ArrowUpIcon,
  CameraIcon,
  ChevronLeftIcon,
  MicIcon,
  PanelRightIcon,
  PlusIcon,
  TerminalIcon,
  UploadIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BOILERPLATES, type Boilerplate, type BoilerplateId } from "./boilerplates";
import { WORKED_EXAMPLES, applyInfra, applyRunnable, applyWorkedExample, exampleMatchingPrompt } from "./examples";
import { CanvasPane } from "./canvas-pane";
import { useDeviceRole } from "./roles";
import { CURRENT_KEY, keeps, loadProjects, removeProject, saveProjects, titleOf, upsertProject, type Project } from "./projects";
import { FeatureFloats, GemDust } from "./feature-floats";
import { ProductFlow } from "./product-flow";
import { ProjectsSidebar } from "./projects-sidebar";
import { RunnerPanel } from "./runner-panel";
import { useVoiceCommands } from "./use-voice";
import { registerBoardTools } from "./webmcp";
import { frameLabels, RunView } from "./run-view";
import { HistoryView } from "./history-view";
import { Settings, type ThemeChoice } from "./settings";
import { Sidebar } from "./sidebar";
import { captionFor } from "./templates";
import { ChoiceGroup } from "@/components/choice";
import { Segmented } from "@/components/segmented";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

const THEME_KEY = "visualizer:theme";

type Heard = {
  lang: string;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean; 0?: { transcript: string } }> }) => void) | null;
  start: () => void;
};

const FRAME_LABELS = new Set([
  "Header",
  "Hero",
  "Section",
  "Navigation",
  "Content",
  "SaaS",
  "Metrics",
  "Table",
  "Game",
  "Three.js",
  "Mobile",
  "Website",
  "services",
  "storage",
  "deployment",
]);

// Older builds saved the App template's own frame labels as items. Drop only those; keep every shape,
// screen, picture and example box the person or an example put there.
function dropLeakedFrames(state: Snapshot): Snapshot {
  return {
    ...state,
    items: state.items.filter((item) => {
      if (item.sheet !== "app") return true;
      if (item.id.startsWith("tpl-")) return false;
      return !(item.kind === "text" && !item.id.startsWith("ex-") && item.text !== undefined && FRAME_LABELS.has(item.text));
    }),
  };
}

function loadState(): Snapshot {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return emptySnapshot();
    const restored = restoreSession(JSON.parse(raw) as unknown);
    if (!restored) {
      sessionStorage.removeItem(SESSION_KEY);
      return emptySnapshot();
    }
    return dropLeakedFrames(restored);
  } catch {
    sessionStorage.removeItem(SESSION_KEY);
    return emptySnapshot();
  }
}

function loadTheme(): ThemeChoice {
  const stored = localStorage.getItem(THEME_KEY);
  if (stored === "light" || stored === "dark" || stored === "system") return stored;
  return "system";
}

function applyTheme(theme: ThemeChoice) {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  document.documentElement.classList.toggle("dark", resolvedAppearance() === "dark");
}

function resolvedAppearance(): "light" | "dark" {
  const forced = document.documentElement.dataset.theme;
  if (forced === "dark") return "dark";
  if (forced === "light") return "light";
  if (typeof window.matchMedia !== "function") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function clampSidebar(value: number): number {
  return Math.min(440, Math.max(320, value));
}

function stageLabel(uiState: Phase | Flow): string {
  switch (uiState) {
    case "empty":
      return "Empty";
    case "drafting":
      return "Drafting";
    case "picked":
      return "Picked";
    case "refining":
      return "Refining";
    case "composing":
      return "Composing";
    case "reviewing":
      return "Reviewing";
    case "handedOff":
      return "Handed off";
    default: {
      const neverState: never = uiState;
      return neverState;
    }
  }
}

// These events already show as the stage; repeating them in the log reads as "Reviewing Review".
const STAGE_EVENTS: ReadonlySet<string> = new Set(["REVIEW", "HANDOFF", "EDIT", "RESET"]);

function logLabel(event: string): string {
  switch (event) {
    case "REVIEW":
      return "Review";
    case "HANDOFF":
      return "Handoff";
    case "EDIT":
      return "Edit";
    case "RESET":
      return "Reset";
    case "ASK_HELP":
      return "Ask";
    case "OPTIONS":
      return "Options";
    case "DECIDE":
      return "Decide";
    case "DISMISS":
      return "Dismiss";
    case "ADD_TO_CANVAS":
      return "On the board";
    default:
      return event;
  }
}

type Suggestion = { label: string; command: string; fill?: boolean };

// The board's pictures as the runner sends them: base64 without the data: prefix.
function boardImages(snapshot: Snapshot): { mimeType: string; data: string }[] {
  return Object.values(snapshot.files)
    .filter((file) => file.mimeType !== "image/svg+xml")
    .map((file) => ({ mimeType: file.mimeType, data: file.dataURL.slice(file.dataURL.indexOf(",") + 1) }));
}

// Keep only the pictures something on the board still shows.
function withUsedFiles(snapshot: Snapshot): Snapshot {
  const used = new Set(snapshot.items.flatMap((item) => (item.kind === "image" && item.file ? [item.file] : [])));
  const files = Object.fromEntries(Object.entries(snapshot.files).filter(([id]) => used.has(id)));
  return Object.keys(files).length === Object.keys(snapshot.files).length ? snapshot : { ...snapshot, files };
}

// What the box can do right now, as chips, so nobody has to remember a command.
function boardSuggestions(state: Snapshot, hasSelection: boolean): Suggestion[] {
  if (state.flow === "reviewing") {
    return [
      { label: "Hand off", command: "hand off" },
      { label: "Keep editing", command: "edit" },
    ];
  }
  if (state.flow === "handedOff") {
    return [
      { label: "Keep editing", command: "edit" },
      { label: "Start over", command: "start over" },
    ];
  }
  const selected: Suggestion[] = hasSelection
    ? [
        { label: "Label this…", command: "label this ", fill: true },
        { label: "Delete this", command: "delete this" },
      ]
    : [];
  const otherSheets = (["app", "system", "connections"] as const)
    .filter((sheet) => sheet !== state.activeSheet)
    .map((sheet) => ({ label: `Note to ${sheet === "app" ? "App" : sheet === "system" ? "System" : "Connections"}…`, command: `note to ${sheet} `, fill: true }));
  return [...selected, { label: "Review", command: "review" }, ...otherSheets];
}

function sheetName(state: Snapshot): string {
  const sheet = state.activeSheet;
  if (sheet === "app") return "App";
  if (sheet === "system") return "System";
  if (sheet === "connections") return "Connections";
  return state.freehand.find((item) => item.id === sheet)?.title ?? "this sheet";
}

const PILL_BUTTON =
  "h-7 gap-1.5 rounded-full border-phase/30 bg-card/70 px-2.5 text-xs text-phase shadow-xs hover:border-phase/60 hover:bg-card hover:text-phase aria-expanded:border-phase aria-expanded:bg-phase aria-expanded:text-primary-foreground";

// Excalidraw's dark theme inverts the canvas, so ink and paper stay on the light tokens.
function canvasPalette(): { ink: string; paper: string } {
  const style = getComputedStyle(document.documentElement);
  return {
    ink: style.getPropertyValue("--canvas-ink").trim(),
    paper: style.getPropertyValue("--canvas-paper").trim(),
  };
}

function isNarrow(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(max-width: 720px)").matches;
}

function download(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function accepted(file: File): boolean {
  const name = file.name.toLowerCase();
  if (name.endsWith(".md") || name.endsWith(".json") || name.endsWith(".pdf")) return true;
  return file.type.startsWith("text/") || file.type.startsWith("image/") || file.type.startsWith("audio/");
}

type AddPane = "menu" | "camera";


function placeAddMenu(anchor: HTMLElement): CSSProperties {
  const rect = anchor.getBoundingClientRect();
  const width = Math.min(392, window.innerWidth - 24);
  const left = Math.min(Math.max(12, rect.left), window.innerWidth - width - 12);
  const spaceAbove = rect.top - 16;
  const spaceBelow = window.innerHeight - rect.bottom - 16;
  const openUp = spaceBelow < 280 && spaceAbove > spaceBelow;
  const maxHeight = Math.max(220, (openUp ? spaceAbove : spaceBelow) - 8);
  if (openUp) return { left, width, maxHeight, bottom: window.innerHeight - rect.top + 10 };
  return { left, width, maxHeight, top: rect.bottom + 10 };
}

export function App() {
  const [state, setState] = useState<Snapshot>(loadState);
  const [theme, setTheme] = useState<ThemeChoice>(() => {
    const initial = loadTheme();
    applyTheme(initial);
    return initial;
  });
  const [schemeEpoch, setSchemeEpoch] = useState(0);
  const [panel, setPanel] = useState<"none" | "questions" | "agent">("none");
  const sidebarOpen = panel !== "none";
  const agentOpen = panel === "agent";
  const [agentFull, setAgentFull] = useState(false);
  const [harnessOpen, setHarnessOpen] = useState(false);
  const full = agentOpen && agentFull;
  const [status, setStatus] = useState("");
  const [narrow, setNarrow] = useState(isNarrow);
  const [sidebarPx, setSidebarPx] = useState(() => clampSidebar(Math.round(window.innerWidth * 0.38)));
  const [undo, setUndo] = useState<Snapshot | null>(null);
  const role = useDeviceRole();
  const [selection, setSelection] = useState<string[]>([]);
  const [face, setFace] = useState<"board" | "code" | "preview">("board");
  const toggleRef = useRef<HTMLButtonElement>(null);
  const historyRef = useRef<HTMLButtonElement>(null);
  const [historyOn, setHistoryOn] = useState(() => window.location.hash.startsWith("#history"));
  const quietUndo = useRef(false);
  const [draft, setDraft] = useState("");
  const [box] = useState(createTokenInputController);
  const typesRef = useRef<HTMLElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const plusRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addPane, setAddPane] = useState<AddPane>("menu");
  const [addNote, setAddNote] = useState("");
  const [menuBox, setMenuBox] = useState<CSSProperties>({});
  const voice = useVoiceCommands({
    state,
    selection,
    onState: (next, previous) => {
      quietUndo.current = true;
      setUndo(previous);
      setState(next);
    },
    onUndo: () => {
      if (!undo) return;
      setState(undo);
      setUndo(null);
    },
    onSay: setStatus,
    route: routeOf,
  });
  // The browser's own agent gets the board's commands through WebMCP (see webmcp.ts).
  const stateRef = useRef(state);
  stateRef.current = state;
  function onBoard(call: OpCall, kind: "op" | "confirm"): string {
    const parsed = parseOp(call.name, call.input);
    if (!parsed.ok) return parsed.error;
    if (kind === "confirm" || needsConfirm(parsed.call)) {
      voice.hold(parsed.call);
      return confirmLine(parsed.call);
    }
    const before = stateRef.current;
    const result = applyOp(before, parsed.call, "human");
    if (result.error) {
      setStatus(result.error);
      return result.error;
    }
    if (result.state !== before) {
      quietUndo.current = true;
      setUndo(before);
      stateRef.current = result.state;
      setState(result.state);
    }
    const said = saidOf(parsed.call, "human");
    setStatus(said);
    return said;
  }
  const [agentAsk, setAgentAsk] = useState<{ sentence: string; answer: (yes: boolean) => void } | null>(null);
  useEffect(
    () =>
      registerBoardTools({
        read: () => stateRef.current,
        apply: (next, previous, said) => {
          stateRef.current = next;
          quietUndo.current = true;
          setUndo(previous);
          setState(next);
          setStatus(`Browser agent: ${said}`);
        },
        ask: (sentence, signal) =>
          new Promise<boolean>((resolve) => {
            if (signal?.aborted) {
              resolve(false);
              return;
            }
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
  const phase = startPhase(state);
  const uiState = state.flow === "composing" ? phase : state.flow;
  const types = orderedTypes(state.text);
  const lastEvent = state.log.at(-1)?.event;
  const canRun = state.items.some((item) => item.id.startsWith("ex-run-"));
  const sheets = ["app", "system", "connections", ...state.freehand.map((sheet) => sheet.id)];

  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(state));
    } catch {
      setStatus("This board is too big for the browser to keep. Remove a picture to keep working safely.");
    }
  }, [state]);

  // Every board with a type is a project, saved as it changes, so going back never loses work.
  const [projects, setProjects] = useState<Project[]>(() => loadProjects(localStorage));
  const [projectId, setProjectId] = useState<string | undefined>(() => sessionStorage.getItem(CURRENT_KEY) ?? undefined);

  useEffect(() => {
    if (!keeps(state)) return;
    const id = projectId ?? crypto.randomUUID();
    if (!projectId) setProjectId(id);
    setProjects((list) => {
      const next = upsertProject(list, id, state, titleOf(state, TYPE_LABEL[state.type as keyof typeof TYPE_LABEL]), Date.now());
      if (!saveProjects(localStorage, next)) setStatus("Browser storage is full. Remove an old project or a picture so this board is kept.");
      return next;
    });
  }, [state, projectId]);

  useEffect(() => {
    if (projectId) sessionStorage.setItem(CURRENT_KEY, projectId);
    else sessionStorage.removeItem(CURRENT_KEY);
  }, [projectId]);

  function leaveProject() {
    setAddOpen(false);
    setUndo(null);
    setStatus("");
    setProjectId(undefined);
    setState(emptySnapshot());
  }

  function openProject(project: Project) {
    setUndo(null);
    setStatus("");
    setFace("board");
    setProjectId(project.id);
    setState(project.snapshot);
  }

  function forgetProject(project: Project) {
    setProjects((list) => {
      const next = removeProject(list, project.id);
      saveProjects(localStorage, next);
      return next;
    });
  }

  useEffect(() => {
    applyTheme(theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    if (theme !== "system" || typeof window.matchMedia !== "function") return undefined;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      applyTheme("system");
      setSchemeEpoch((epoch) => epoch + 1);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [theme]);

  useEffect(() => {
    setPanel(state.type ? "questions" : "none");
  }, [state.type]);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const media = window.matchMedia("(max-width: 720px)");
    const onChange = () => setNarrow(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!sidebarOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || addOpen) return;
      setPanel("none");
      toggleRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sidebarOpen, addOpen]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new pane changes the menu's size, so it must be placed again.
  useEffect(() => {
    if (!addOpen) return undefined;
    const place = () => {
      if (plusRef.current) setMenuBox(placeAddMenu(plusRef.current));
    };
    place();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setAddOpen(false);
      plusRef.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (plusRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setAddOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [addOpen, addPane]);

  useEffect(() => {
    if (!addOpen || addPane !== "camera") return undefined;
    const video = videoRef.current;
    let stream: MediaStream | null = null;
    let cancelled = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      setAddNote("Camera is unavailable in this browser.");
      return undefined;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" } })
      .then((next) => {
        if (cancelled) {
          for (const track of next.getTracks()) track.stop();
          return;
        }
        stream = next;
        if (!video) return;
        video.srcObject = next;
        void video.play();
      })
      .catch(() => setAddNote("Camera permission was blocked. Choose a photo instead."));
    return () => {
      cancelled = true;
      for (const track of stream?.getTracks() ?? []) track.stop();
      if (video) video.srcObject = null;
    };
  }, [addOpen, addPane]);

  useEffect(() => {
    if (!undo) return undefined;
    if (quietUndo.current) quietUndo.current = false;
    else undoRef.current?.focus();
    const timer = window.setTimeout(() => setUndo(null), 9000);
    return () => window.clearTimeout(timer);
  }, [undo]);

  function commit(next: { state: Snapshot; error?: string }) {
    setState(next.state);
    setStatus(next.error ?? "");
  }

  function focusLeadingType(text: string) {
    const label = TYPE_LABEL[orderedTypes(text)[0] ?? "website"];
    const cards = [...(typesRef.current?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])];
    (cards.find((node) => node.textContent?.includes(label)) ?? cards[0])?.focus();
  }

  function advanceIdea(text: string) {
    const trimmed = text.replace(/\s+/g, " ").trim();
    if (state.type) {
      if (trimmed) commit(applyPrompt(state, text));
      const choice = document.querySelector<HTMLElement>(".sidebar .choice");
      const action = document.querySelector<HTMLElement>(".sidebar .actions .primary");
      (choice ?? action)?.focus();
      return;
    }
    if (!trimmed) {
      focusLeadingType("");
      return;
    }
    const known = exampleMatchingPrompt(trimmed);
    const prompted = applyPrompt(state, text);
    if (known) {
      setFace("board");
      commit(applyWorkedExample(prompted.state, known.type));
      return;
    }
    // Words never pick a type (AC-02): keep them, and hand focus to the cards, best match first.
    commit(prompted);
    requestAnimationFrame(() => focusLeadingType(trimmed));
  }

  function enterIdea(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    if (state.type) submitDraft();
    else advanceIdea(event.currentTarget.value);
  }

  // On the board the box takes commands; anything that is not a command becomes a note on this sheet.
  function sendDraft(text: string) {
    voice.send(text);
    setDraft("");
  }

  function submitDraft() {
    const text = boxText(box.getValue());
    if (!text) return;
    sendDraft(text);
    box.clear();
  }

  function continueIdea() {
    advanceIdea(state.text);
  }

  function ideaDock(studio: boolean) {
    return (
      <form
        data-name={studio ? "studio-dock" : "board-dock"}
        className={cn("flex w-full flex-col gap-2", studio && "max-w-2xl")}
        onSubmit={(event) => event.preventDefault()}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          addFiles(event.dataTransfer.files);
        }}
      >
        {!studio && !voice.pending ? (
          <fieldset className="flex min-w-0 flex-wrap gap-1.5 empty:hidden" aria-label="Suggestions">
            {boardSuggestions(state, selection.length > 0)
              .filter((chip) => {
                const typed = draft.trim().toLowerCase();
                return !typed || chip.command.startsWith(typed) || chip.label.toLowerCase().startsWith(typed);
              })
              .map((chip) => (
                <Button
                  key={chip.command}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 rounded-full bg-card px-3 text-xs"
                  onClick={() => {
                    if (chip.fill) {
                      box.setValue([commandToken(chip), " "]);
                      box.focus({ at: "end" });
                      return;
                    }
                    voice.run(chip.command);
                    box.clear();
                  }}
                >
                  {chip.label}
                </Button>
              ))}
          </fieldset>
        ) : null}
        <div className="flex flex-wrap gap-1.5 empty:hidden">
          {state.attachments.map((file) => (
            <Badge key={`${file.name}-${file.size}`} variant="secondary">
              {file.name} {file.type || "file"} {Math.round(file.size / 1024)} KB{file.lost ? " lost" : ""}
            </Badge>
          ))}
        </div>
        <div
          className={cn(
            "flex items-center gap-2 rounded-xl border bg-card p-2 shadow-xs transition-shadow focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
            studio && "rounded-2xl p-2.5",
          )}
        >
          <Button
            ref={plusRef}
            variant="ghost"
            size="icon"
            type="button"
            aria-label="Add"
            aria-expanded={addOpen}
            aria-controls="add-menu"
            onClick={() => {
              setAddOpen((open) => !open);
              setAddPane("menu");
              setAddNote("");
            }}
          >
            {addOpen ? <XIcon /> : <PlusIcon />}
          </Button>
          {studio ? (
            <textarea
              className="max-h-40 min-h-8 flex-1 resize-none bg-transparent px-1 py-1.5 text-base leading-5 outline-none [field-sizing:content] placeholder:text-muted-foreground"
              aria-label="Describe the idea"
              placeholder="What are you making?"
              value={state.text}
              rows={1}
              onChange={(event) => commit(applyPrompt(state, event.target.value))}
              onKeyDown={enterIdea}
            />
          ) : (
            <BoardBox
              controller={box}
              commands={boardSuggestions(state, selection.length > 0)}
              placeholder="Write a note, or type / for commands"
              onText={setDraft}
              onSend={sendDraft}
              onPaste={addFiles}
            />
          )}
          <input
            ref={fileRef}
            type="file"
            hidden
            multiple
            accept="text/*,image/*,audio/*,.pdf,.md,.json"
            onChange={(event) => {
              if (event.target.files) addFiles(event.target.files);
              event.target.value = "";
              setAddOpen(false);
            }}
          />
          <input
            ref={cameraRef}
            type="file"
            hidden
            accept="image/*"
            capture="environment"
            onChange={(event) => {
              if (event.target.files) addFiles(event.target.files);
              event.target.value = "";
              setAddOpen(false);
            }}
          />
          <div className="flex items-center gap-1">
            {!studio && voice.canListen ? (
              <Button variant={voice.listening ? "default" : "ghost"} size="icon" type="button" aria-label="Talk" aria-pressed={voice.listening} onClick={voice.toggle}>
                <MicIcon />
              </Button>
            ) : canDictate ? (
              <Button variant="ghost" size="icon" type="button" aria-label="Dictate" onClick={dictate}>
                <MicIcon />
              </Button>
            ) : null}
            <Button size="icon" type="button" aria-label={studio ? "Continue" : "Send"} onClick={studio ? continueIdea : submitDraft}>
              <ArrowUpIcon />
            </Button>
          </div>
        </div>
        {!studio && draft.trim() ? (
          <p className="px-1 text-xs text-muted-foreground" data-name="dock-hint">
            {/^note to (app|system|connections)\b/i.test(draft.trim())
              ? `Enter adds this as a note on ${sheetLabel(draft.trim().split(/\s+/)[2]?.toLowerCase() ?? "app")}.`
              : voice.recognises(draft.trim())
              ? "Enter runs this."
              : `Enter adds this as a note on ${(() => {
                  const route = routeOf(draft.trim());
                  return route ? sheetLabel(route.sheet) : sheetName(state);
                })()}.`}
          </p>
        ) : null}
        <p className="flex min-h-8 flex-wrap items-center gap-2 px-1 text-sm text-muted-foreground empty:hidden" role="status">
          {status}
          {!studio && voice.pending ? (
            <span className="inline-flex gap-1.5">
              <Button size="sm" onClick={() => voice.answer(true)}>
                Yes
              </Button>
              <Button variant="outline" size="sm" onClick={() => voice.answer(false)}>
                No
              </Button>
            </span>
          ) : null}
          {agentAsk ? (
            <span className="inline-flex flex-wrap items-center gap-1.5" data-name="agent-ask">
              <span>{agentAsk.sentence}</span>
              <Button size="sm" onClick={() => agentAsk.answer(true)}>
                Yes
              </Button>
              <Button variant="outline" size="sm" onClick={() => agentAsk.answer(false)}>
                No
              </Button>
            </span>
          ) : null}
          {undo ? (
            <Button
              ref={undoRef}
              variant="ghost"
              size="sm"
              onClick={() => {
                setState(undo);
                setUndo(null);
                setStatus("");
              }}
            >
              Undo
            </Button>
          ) : null}
        </p>
        {addOpen
          ? createPortal(
              <div
                id="add-menu"
                ref={menuRef}
                className="fixed z-50 overflow-auto rounded-xl bg-popover p-2 text-popover-foreground shadow-lg ring-1 ring-foreground/10"
                style={menuBox}
                role="dialog"
                aria-label="Add"
              >
                {addMenu(studio)}
              </div>,
              document.body,
            )
          : null}
      </form>
    );
  }

  function openPane(pane: AddPane) {
    setAddPane(pane);
    setAddNote("");
  }

  function addMenu(studio: boolean): ReactNode {
    switch (addPane) {
      case "menu":
        return studio ? (
          <>
            <p className="px-2 pt-1 pb-1.5 text-xs font-medium text-muted-foreground">Add</p>
            <div className="grid grid-cols-2 gap-1.5">
              <Button variant="outline" className="h-10 justify-start" type="button" onClick={() => fileRef.current?.click()}>
                <UploadIcon />
                Upload files
              </Button>
              <Button variant="outline" className="h-10 justify-start" type="button" onClick={() => openPane("camera")}>
                <CameraIcon />
                Camera
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="px-2 pt-1 pb-1.5 text-xs font-medium text-muted-foreground">Add</p>
            <div className="grid gap-1.5">
              <Button variant="outline" className="h-10 justify-start" type="button" onClick={() => fileRef.current?.click()}>
                <UploadIcon />
                Upload files
              </Button>
            </div>
          </>
        );
      case "camera":
        return (
          <div className="grid w-72 gap-2">
            <Button variant="ghost" size="sm" className="justify-self-start" type="button" onClick={() => openPane("menu")}>
              <ChevronLeftIcon />
              Back
            </Button>
            <p className="px-2 pt-1 pb-1.5 text-xs font-medium text-muted-foreground">Camera</p>
            <video ref={videoRef} className="aspect-video w-full rounded-lg bg-muted object-cover" muted playsInline autoPlay />
            {addNote ? <p className="px-1 text-sm text-muted-foreground">{addNote}</p> : null}
            <div className="flex gap-2">
              <Button type="button" onClick={snapPhoto}>
                Use this photo
              </Button>
              <Button variant="outline" className="h-10 justify-start" type="button" onClick={() => cameraRef.current?.click()}>
                Choose a photo
              </Button>
            </div>
          </div>
        );
      default: {
        const neverPane: never = addPane;
        return neverPane;
      }
    }
  }

  function snapPhoto() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) {
      setAddNote("The camera has no picture yet.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setAddNote("This photo could not be saved.");
      return;
    }
    context.drawImage(video, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) {
        setAddNote("This photo could not be saved.");
        return;
      }
      const file = new File([blob], `sketch-${Date.now()}.png`, { type: "image/png" });
      addFiles([file]);
      setAddOpen(false);
    }, "image/png");
  }

  function addFiles(files: FileList | File[]) {
    let next = state;
    let error = "";
    for (const file of files) {
      if (!accepted(file)) {
        error = "Use a text, image, audio, PDF, Markdown, or JSON file.";
        continue;
      }
      const result = applyAttach(next, { name: file.name, type: file.type, size: file.size });
      next = result.state;
      if (result.error) error = result.error;
    }
    setState(next);
    setStatus(error);
  }

  function dictate() {
    const root = window as Window & {
      SpeechRecognition?: new () => Heard;
      webkitSpeechRecognition?: new () => Heard;
    };
    const Ctor = root.SpeechRecognition ?? root.webkitSpeechRecognition;
    if (!Ctor) return;
    const recognition = new Ctor();
    recognition.lang = "en";
    recognition.onresult = (event) => {
      const said = Array.from(event.results)
        .filter((result) => result.isFinal)
        .map((result) => result[0]?.transcript ?? "")
        .join(" ");
      if (!said) return;
      commit(applyPrompt(state, `${state.text} ${said}`.trim()));
    };
    recognition.start();
  }

  const canDictate = "SpeechRecognition" in window || "webkitSpeechRecognition" in window;
  const appearance = resolvedAppearance();
  void schemeEpoch;
  const { ink, paper } = canvasPalette();

  function withoutExamples(snapshot: Snapshot): Snapshot {
    return { ...snapshot, items: snapshot.items.filter((item) => !item.id.startsWith("ex-")) };
  }

  function pickType(type: string, by: "human" | "agent") {
    commit(applyPick(state, type, by));
  }

  function openHistory() {
    if (!window.location.hash.startsWith("#history")) {
      window.location.hash = `#history/month/${dayKey(new Date().toISOString())}`;
    }
    setHistoryOn(true);
  }

  function closeHistory() {
    window.history.pushState(null, "", `${window.location.pathname}${window.location.search}`);
    setHistoryOn(false);
    historyRef.current?.focus();
  }

  useEffect(() => {
    const sync = () => setHistoryOn(window.location.hash.startsWith("#history"));
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  function chooseTheme(next: ThemeChoice) {
    applyTheme(next);
    setTheme(next);
  }

  function startBoilerplate(plate: Boilerplate) {
    setFace("board");
    commit(applyInfra(withoutExamples(state), plate.name));
  }

  function typeChoices(list: AppType[], gallery: boolean) {
    return (
      <ChoiceGroup
        className={gallery ? "grid-cols-2" : "flex flex-row gap-2 overflow-x-auto pb-0.5"}
        value={state.type ?? null}
        onChoose={(value, by) => {
          setFace("board");
          if (!state.type && (value === "website" || value === "webApp")) {
            commit(applyRunnable(withoutExamples(state), value));
            return;
          }
          pickType(value, by);
        }}
        aria-label="What are you making?"
      >
        {list.map((type) => (
          <TypeCard key={type} type={type} gallery={gallery} />
        ))}
      </ChoiceGroup>
    );
  }

  const sheetNotes = state.items.filter((item) => item.sheet === state.activeSheet && item.text && !item.text.startsWith("Tweak"));
  const onApp = state.activeSheet === "app";
  const showRun = onApp && face !== "board";
  const runnable = canRun && (state.type === "website" || state.type === "webApp");
  const caption = captionFor(state.activeSheet, state.items);

  return (
    <div
      className="flex h-dvh flex-col gap-3 overflow-hidden bg-background p-3 text-foreground"
      data-lcv-machine="board"
      data-lcv-ui-state={uiState}
      data-lcv-states="empty drafting picked refining reviewing handedOff"
      data-phase={phase}
      data-flow={state.flow}
    >
      <header className="flex min-h-9 shrink-0 items-center justify-between gap-2">
        {state.type ? (
          <div className="flex min-w-0 items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              aria-label="Back to the start"
              onClick={leaveProject}
            >
              <ChevronLeftIcon />
            </Button>
            <div
              className="flex h-8 items-center gap-1 rounded-full border border-phase bg-phase-wash pr-0.5 pl-3 text-phase transition-colors duration-200 ease-(--ease-gem) "
              data-chrome
            >
              <span className="size-2 rounded-full bg-phase ring-4 ring-phase/20" aria-hidden="true" />
              <span className="pl-1 font-mono text-xs">{stageLabel(uiState)}</span>
              {lastEvent && !STAGE_EVENTS.has(lastEvent) ? (
                <Badge variant="secondary" className="ml-1">
                  {logLabel(lastEvent)}
                </Badge>
              ) : null}
              <Separator orientation="vertical" className="mx-1 h-4 self-center" />
              <Button
                ref={toggleRef}
                variant="ghost"
                size="sm"
                className={PILL_BUTTON}
                aria-label="Questions"
                aria-expanded={panel === "questions"}
                onClick={() => setPanel((open) => (open === "questions" ? "none" : "questions"))}
              >
                <PanelRightIcon />
                <span className="max-sm:hidden">Questions</span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className={PILL_BUTTON}
                aria-label="Local agent"
                aria-expanded={agentOpen}
                onClick={() => setPanel((open) => (open === "agent" ? "none" : "agent"))}
              >
                <TerminalIcon />
                <span className="max-sm:hidden">Agent</span>
              </Button>
            </div>
          </div>
        ) : (
          <span />
        )}
        <div className="flex shrink-0 items-center gap-1">
          <Button ref={historyRef} variant="ghost" size="sm" className="min-h-11 min-w-11 px-3" onClick={openHistory}>
            History
          </Button>
          <Settings theme={theme} model={state.model} onTheme={chooseTheme} onModel={(model) => commit(applyModel(state, model))} />
        </div>
      </header>

      {historyOn ? (
        <HistoryView
          projects={projects}
          onClose={closeHistory}
          onOpenProject={(id) => {
            const project = projects.find((item) => item.id === id);
            if (!project) return;
            closeHistory();
            openProject(project);
          }}
        />
      ) : null}

      {!historyOn && !state.type && harnessOpen ? (
        <div className="flex min-h-0 flex-1">
          <RunnerPanel handoff={handoffOf(state).json} images={boardImages(state)} prompt={state.text} full backLabel="Back to the start" deviceRole={role} onFull={() => setHarnessOpen(false)} onBoard={onBoard} />
        </div>
      ) : null}

      {historyOn || state.type || harnessOpen ? null : (
        <div className="flex min-h-0 flex-1 gap-3 max-md:flex-col">
        {projects.length > 0 ? (
          <ProjectsSidebar projects={projects} gem={(type) => TYPE_GEM[type as AppType] ?? "pearl"} onOpen={openProject} onNew={leaveProject} onRemove={forgetProject} />
        ) : null}
        <main className="@container relative -mx-3 flex min-h-0 flex-1 flex-col items-center gap-10 overflow-x-hidden overflow-y-auto px-3 pt-[12vh] pb-8">
          <GemDust />
          <div className="relative flex w-full max-w-2xl flex-col items-center gap-6">
            <div className="grid gap-2 text-center">
              <h1 className="text-4xl tracking-tight text-balance sm:text-5xl">What are you making?</h1>
              <p className="text-muted-foreground">Describe it in a sentence, or start from an example.</p>
            </div>
            {ideaDock(true)}
            <Button className="min-h-11" onClick={() => setHarnessOpen(true)}>
              Run a harness
            </Button>
            <div className="flex flex-wrap justify-center gap-2">
              {WORKED_EXAMPLES.map((example) => (
                <Button
                  key={example.type}
                  variant="outline"
                  data-gem={TYPE_GEM[example.type]}
                  className="h-auto gap-2 rounded-full bg-card py-1.5 pr-4 pl-2 [&_svg]:text-gem"
                  aria-label={`${example.name}, ${TYPE_LABEL[example.type]}`}
                  title={example.idea}
                  onClick={() => commit(applyWorkedExample(state, example.type))}
                >
                  <TypeIcon type={example.type} />
                  <span className="grid text-left leading-tight">
                    <span className="text-sm font-medium">{example.name}</span>
                    <span className="text-xs font-normal text-muted-foreground">{example.line}</span>
                  </span>
                </Button>
              ))}
            </div>
          </div>
          <ProductFlow />
          <FeatureFloats />
          <section ref={typesRef} aria-label="App type" className="relative grid w-full max-w-3xl gap-6 sm:grid-cols-2">
            <div className="grid content-start gap-2">
              <h2 className="font-mono text-xs text-muted-foreground uppercase">Templates</h2>
              {typeChoices(["website", "webApp"], true)}
            </div>
            <div className="grid content-start gap-2">
              <h2 className="font-mono text-xs text-muted-foreground uppercase">Boilerplates</h2>
              <div className="grid grid-cols-2 gap-1.5">
                {BOILERPLATES.map((plate) => (
                  <button
                    key={plate.id}
                    type="button"
                    data-gem={TYPE_GEM[plate.type]}
                    className="flex flex-col gap-3 rounded-2xl border bg-card p-3 text-left text-sm outline-none transition-[border-color,box-shadow] duration-200 ease-(--ease-gem) hover:border-gem hover:shadow-soft focus-visible:ring-3 focus-visible:ring-ring/50"
                    aria-labelledby={`plate-${plate.id}`}
                    onClick={() => startBoilerplate(plate)}
                  >
                    <BoilerThumb id={plate.id} />
                    <span className="grid gap-0.5 px-1 pb-1">
                      <span className="font-medium" id={`plate-${plate.id}`}>
                        {plate.name}
                      </span>
                      <span className="text-xs text-muted-foreground">{plate.line}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
            {state.suggestions.type ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-sm sm:col-span-2">
                <p>
                  Agent suggested this.{" "}
                  {isAppType(state.suggestions.type.choice)
                    ? TYPE_LABEL[state.suggestions.type.choice]
                    : state.suggestions.type.choice}
                </p>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => commit(applyDismiss(state, "type"))}>
                    Dismiss
                  </Button>
                  <Button size="sm" onClick={() => commit(applyConfirm(state, "type"))}>
                    Confirm
                  </Button>
                </div>
              </div>
            ) : null}
          </section>
        </main>
        </div>
      )}

      {!historyOn && state.type ? (
        <>
          <section ref={typesRef} aria-label="App type" className="shrink-0">
            {typeChoices(types, false)}
          </section>
          <div className="flex min-h-0 flex-1 gap-3 max-md:flex-col">
            <section
              className={cn("flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10", full && "hidden")}
              data-lcv="preview"
              aria-label={!showRun ? "Canvas" : face === "code" ? "Code" : "Preview"}
            >
              <div className="flex flex-col gap-2 border-b px-3 py-2">
                <div className="flex flex-wrap items-center gap-1">
                  {sheets.map((sheet) => (
                    <Button
                      key={sheet}
                      variant="ghost"
                      size="sm"
                      className="text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground"
                      aria-pressed={state.activeSheet === sheet}
                      onClick={() => {
                        setFace("board");
                        commit(applySheet(state, sheet));
                      }}
                    >
                      <SheetIcon sheet={sheet} />
                      {sheet === "app" ? "App" : sheet === "system" ? "System" : sheet === "connections" ? "Connections" : state.freehand.find((item) => item.id === sheet)?.title}
                    </Button>
                  ))}
                  <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Add a freehand sheet" onClick={() => commit(applyAddSheet(state))}>
                    <PlusIcon />
                  </Button>
                </div>
                <div className="flex min-h-8 items-center justify-between gap-3">
                  <p className="min-w-0 truncate text-xs text-muted-foreground" title={caption}>
                    {caption}
                  </p>
                  {onApp ? (
                    <Segmented
                      label="How to look at the app"
                      value={face}
                      options={[
                        { value: "board", label: "Board" },
                        { value: "code", label: "Code" },
                        { value: "preview", label: "Preview" },
                      ]}
                      onChange={setFace}
                      className="shrink-0"
                    />
                  ) : null}
                </div>
              </div>
              {showRun ? (
                runnable && (state.type === "website" || state.type === "webApp") ? (
                  <div className="min-h-0 flex-1 overflow-auto p-4">
                    <RunView type={state.type} labels={frameLabels(state.type, state.items)} face={face === "code" ? "code" : "preview"} />
                  </div>
                ) : (
                  <div className="grid flex-1 place-items-center p-6 text-center">
                    <div className="grid max-w-xs gap-1">
                      <p className="text-sm font-medium">{face === "code" ? "No code yet" : "No preview yet"}</p>
                      <p className="text-sm text-muted-foreground">
                        {face === "code" ? "Code the agent writes for this app shows up here." : "A preview of what the agent builds shows up here."}
                      </p>
                    </div>
                  </div>
                )
              ) : narrow && role !== "tablet" ? (
                // A phone sees the sketch it left, read-only, and tweaks it through the box and the questions.
                <div className="flex min-h-0 flex-1 flex-col">
                  <CanvasPane
                    sheet={state.activeSheet}
                    type={state.type}
                    items={state.items}
                    ink={ink}
                    paper={paper}
                    appearance={appearance}
                    readOnly
                    files={state.files}
                    onItems={() => {}}
                  />
                  <ul className="grid max-h-40 shrink-0 content-start gap-2 overflow-auto border-t p-3 text-sm" aria-label="Notes on this sheet">
                    {sheetNotes.length === 0 ? <li className="text-muted-foreground">Notes you add on this sheet show up here.</li> : null}
                    {sheetNotes.map((item) => (
                      <li key={item.id} className="rounded-lg border bg-background px-3 py-2">
                        {item.text}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <CanvasPane
                  sheet={state.activeSheet}
                  type={state.type}
                  items={state.items}
                  ink={ink}
                  paper={paper}
                  appearance={appearance}
                  penMode={role === "tablet"}
                  fitWidth={role === "tablet"}
                  onSelection={setSelection}
                  files={state.files}
                  onFiles={(fresh) => setState((current) => ({ ...current, files: { ...current.files, ...fresh } }))}
                  onItems={(items) => {
                    const sheet = state.activeSheet;
                    const drawn = items.filter((item) => !item.id.startsWith("ex-"));
                    setState((current) => {
                      if (current.activeSheet !== sheet) return current;
                      const examples = current.items.filter((item) => item.sheet === sheet && item.id.startsWith("ex-"));
                      return withUsedFiles(applySetItems(current, sheet, [...examples, ...drawn]).state);
                    });
                  }}
                />
              )}
            </section>
          {sidebarOpen && !narrow && !full ? (
            // biome-ignore lint/a11y/useSemanticElements: a focusable window splitter needs role="separator" on a div; <hr> cannot take focus.
            <div
              className="-mx-2 w-1 shrink-0 cursor-col-resize self-stretch rounded-full outline-none transition-colors hover:bg-border focus-visible:bg-ring"
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize the sidebar"
              aria-valuemin={320}
              aria-valuemax={440}
              aria-valuenow={sidebarPx}
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === "ArrowLeft") setSidebarPx((value) => clampSidebar(value + 16));
                if (event.key === "ArrowRight") setSidebarPx((value) => clampSidebar(value - 16));
              }}
              onPointerDown={(event) => {
                const startX = event.clientX;
                const start = sidebarPx;
                const move = (pointer: PointerEvent) => setSidebarPx(clampSidebar(start + (startX - pointer.clientX)));
                const up = () => {
                  window.removeEventListener("pointermove", move);
                  window.removeEventListener("pointerup", up);
                };
                window.addEventListener("pointermove", move);
                window.addEventListener("pointerup", up);
              }}
            />
          ) : null}
          {sidebarOpen ? (
            <div
              className={cn("flex min-h-0 shrink-0 max-md:h-[42vh] max-md:w-full", full && "flex-1 max-md:h-auto")}
              style={{ width: narrow || full ? undefined : sidebarPx }}
            >
              {agentOpen ? <RunnerPanel handoff={handoffOf(state).json} images={boardImages(state)} prompt={state.text} full={agentFull} deviceRole={role} onFull={setAgentFull} onBoard={onBoard} /> : (
              <Sidebar
                state={state}
                onAnswer={(id, choice, by) => commit(applyAnswer(state, id, choice, by))}
                onWords={(id, text) => commit(applyWords(state, id, text))}
                onWordsDone={(id, text) => {
                  const withWords = applyWords(state, id, text);
                  if (!withWords.state.answers[id] && text.trim()) commit(applyAnswer(withWords.state, id, "words", "human"));
                  else commit(withWords);
                }}
                onAsk={(card) => commit(applyAsk(state, card))}
                onConfirm={(card) => commit(applyConfirm(state, card))}
                onDismiss={(card) => commit(applyDismiss(state, card))}
                onDecide={(card, choice, by) => commit(applyDecide(state, card, choice, by))}
                onBoard={(card, text) => {
                  const noted = applyAddItem(state, state.activeSheet, { kind: "note", text, at: { x: 48, y: 48 } }).state;
                  commit(applyDismiss(noted, card));
                }}
                onReview={() => commit(applyFlow(state, "REVIEW"))}
                onHandoff={() => commit(applyFlow(state, "HANDOFF"))}
                onEdit={() => commit(applyFlow(state, "EDIT"))}
                onClear={() => {
                  setUndo(state);
                  setState(emptySnapshot());
                  setStatus("Session cleared.");
                }}
                onCopy={(text) => {
                  void navigator.clipboard.writeText(text).then(
                    () => setStatus("Copied."),
                    () => setStatus("Copy did not finish."),
                  );
                }}
                onDownload={download}
              />
              )}
            </div>
          ) : null}
          </div>
          {ideaDock(false)}
        </>
      ) : null}
    </div>
  );
}









const TYPE_LINE: Record<AppType, string> = {
  website: "A page someone opens",
  webApp: "A tool someone uses",
  saas: "Accounts, plans, and a product",
  game: "A stage and a loop",
  three: "A scene in the browser",
  mobile: "A screen in the hand",
};

function Mark({ children }: { children: ReactNode }) {
  return (
    <svg className="size-4 shrink-0" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

const TYPE_GEM: Record<AppType, string> = {
  website: "aquamarine",
  webApp: "sapphire",
  saas: "emerald",
  game: "topaz",
  three: "amethyst",
  mobile: "garnet",
};

function TypeIcon({ type }: { type: AppType }) {
  switch (type) {
    case "website":
      return (
        <Mark>
          <rect x="4" y="5" width="16" height="14" rx="2" />
          <path d="M4 9h16" />
        </Mark>
      );
    case "webApp":
      return (
        <Mark>
          <rect x="4" y="4" width="7" height="7" rx="1.5" />
          <rect x="13" y="4" width="7" height="7" rx="1.5" />
          <rect x="4" y="13" width="16" height="7" rx="1.5" />
        </Mark>
      );
    case "saas":
      return (
        <Mark>
          <path d="M7 16V8M12 16V5M17 16v-5" />
          <path d="M5 19h14" />
        </Mark>
      );
    case "game":
      return (
        <Mark>
          <rect x="3" y="8" width="18" height="10" rx="5" />
          <path d="M8 13h3M9.5 11.5v3M16 12h.01M18 14h.01" />
        </Mark>
      );
    case "three":
      return (
        <Mark>
          <path d="M12 4l7 4v8l-7 4-7-4V8l7-4z" />
          <path d="M12 12l7-4M12 12v8M12 12L5 8" />
        </Mark>
      );
    case "mobile":
      return (
        <Mark>
          <rect x="8" y="3" width="8" height="18" rx="2" />
          <path d="M11 18h2" />
        </Mark>
      );
    default: {
      const neverType: never = type;
      return neverType;
    }
  }
}

function SheetIcon({ sheet }: { sheet: string }) {
  if (sheet === "app") {
    return (
      <Mark>
        <rect x="4" y="4" width="16" height="16" rx="2" />
        <path d="M4 9h16" />
      </Mark>
    );
  }
  if (sheet === "system") {
    return (
      <Mark>
        <circle cx="7" cy="8" r="2" />
        <circle cx="17" cy="8" r="2" />
        <circle cx="12" cy="17" r="2" />
        <path d="M9 9.5l2 5.5M15 9.5l-2 5.5" />
      </Mark>
    );
  }
  if (sheet === "connections") {
    return (
      <Mark>
        <path d="M9 12a3 3 0 0 1 3-3h2" />
        <path d="M15 12a3 3 0 0 1-3 3H10" />
      </Mark>
    );
  }
  return (
    <Mark>
      <path d="M7 4h7l5 5v11a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
      <path d="M14 4v5h5" />
    </Mark>
  );
}

function TypeCard({ type, gallery }: { type: AppType; gallery: boolean }) {
  return (
    <Radio
      value={type}
      data-gem={TYPE_GEM[type]}
      aria-labelledby={`type-${type}-name`}
      aria-describedby={`type-${type}-line`}
      className={cn(
        "group/type flex h-auto w-auto shrink-0 border border-border bg-card text-left text-sm text-foreground outline-none transition-colors duration-200 ease-(--ease-gem) [&_svg]:text-gem",
        "hover:border-gem focus-visible:ring-3 focus-visible:ring-ring/50",
        "data-checked:border-gem data-checked:bg-gem-wash",
        gallery ? "flex-col gap-3 rounded-2xl p-3 hover:shadow-soft" : "h-9 items-center gap-2 rounded-full px-3",
      )}
    >
      {gallery ? <Thumb type={type} /> : <TypeIcon type={type} />}
      <span className={gallery ? "grid gap-0.5 px-1 pb-1" : "contents"}>
        <span className="font-medium whitespace-nowrap" id={`type-${type}-name`}>
          {TYPE_LABEL[type]}
        </span>
        <span className={gallery ? "text-xs text-muted-foreground" : "sr-only"} id={`type-${type}-line`}>
          {TYPE_LINE[type]}
        </span>
      </span>
    </Radio>
  );
}

// Skeleton frame: a muted box with foreground-tinted blocks, all on the 4px grid.
function Frame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("flex aspect-[16/10] w-full flex-col gap-1 rounded-lg bg-gem-wash p-2 *:rounded-sm *:bg-gem/25", className)}>
      {children}
    </span>
  );
}

function BoilerThumb({ id }: { id: BoilerplateId }) {
  switch (id) {
    case "host":
      return (
        <Frame className="flex-row items-center justify-center gap-3 *:size-5 *:rounded-full">
          <i />
          <i />
          <i />
        </Frame>
      );
    case "records":
      return (
        <Frame className="items-center justify-center gap-2">
          <i className="h-3 w-3/5" />
          <span className="flex w-3/5 gap-2 !bg-transparent *:h-4 *:flex-1 *:rounded-sm *:bg-foreground/10">
            <i />
            <i />
          </span>
        </Frame>
      );
    default: {
      const neverId: never = id;
      return neverId;
    }
  }
}

function Thumb({ type }: { type: AppType }) {
  switch (type) {
    case "website":
      return (
        <Frame>
          <i className="h-2" />
          <i className="h-6" />
          <span className="flex flex-1 gap-1 !bg-transparent *:flex-1 *:rounded-sm *:bg-foreground/10">
            <i />
            <i />
            <i />
          </span>
        </Frame>
      );
    case "webApp":
      return (
        <Frame className="flex-row">
          <i className="w-1/4" />
          <i className="flex-1" />
        </Frame>
      );
    case "saas":
      return (
        <Frame>
          <i className="h-2" />
          <i className="h-4 w-1/2" />
          <i className="flex-1" />
        </Frame>
      );
    case "game":
      return (
        <Frame>
          <i className="flex-1" />
        </Frame>
      );
    case "three":
      return (
        <Frame className="items-center justify-center">
          <i className="size-8 rotate-45" />
        </Frame>
      );
    case "mobile":
      return (
        <Frame className="items-center">
          <i className="h-full w-8" />
        </Frame>
      );
    default: {
      const neverType: never = type;
      return neverType;
    }
  }
}
