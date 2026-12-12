import {
  APP_TYPES,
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
  applyPick,
  applyPrompt,
  applySetItems,
  applySheet,
  applyUnpick,
  applyWords,
  emptySnapshot,
  handoffOf,
  isWebType,
  matchedType,
  orderedTypes,
  restoreSession,
  startPhase,
  type AppType,
  type Flow,
  type Phase,
  type Snapshot,
} from "@p10ns11y/sdk";
import { Button } from "@ui-sdk/react/button";
import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BOILERPLATES, type Boilerplate, type BoilerplateId } from "./boilerplates";
import { WORKED_EXAMPLES, applyInfra, applyRunnable, applyWorkedExample, exampleMatchingPrompt } from "./examples";
import { CanvasPane } from "./canvas-pane";
import { useDeviceRole } from "./roles";
import { RunnerPanel } from "./runner-panel";
import { useVoiceCommands } from "./use-voice";
import { frameLabels, RunView } from "./run-view";
import { Settings, type ThemeChoice } from "./settings";
import { Sidebar } from "./sidebar";
import { StudioStory } from "./studio-story";
import { captionFor } from "./templates";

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

function dropLeakedFrames(state: Snapshot): Snapshot {
  return {
    ...state,
    items: state.items.filter((item) => {
      if (item.sheet !== "app") return true;
      if (item.kind === "stroke" || item.kind === "arrow" || item.kind === "note") return true;
      if (item.text && !FRAME_LABELS.has(item.text)) return true;
      return false;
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

/** These events already show as the stage; repeating them in the log reads as "Reviewing Review". */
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

function readToken(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (value.startsWith("#")) return value;
  const colors = value.match(/#[0-9a-fA-F]{6}/g);
  if (!colors || colors.length === 0) return fallback;
  const forced = document.documentElement.dataset.theme;
  const dark =
    forced === "dark" ||
    (forced !== "light" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  return dark && colors[1] ? colors[1] : colors[0];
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

type AddPane = "menu" | "github" | "link" | "camera";

function parseGithub(raw: string): { owner: string; repo: string } | null {
  const text = raw.trim().replace(/\.git$/, "");
  const fromUrl = text.match(/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/);
  const fromSlug = text.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  const match = fromUrl ?? fromSlug;
  if (!match?.[1] || !match[2]) return null;
  return { owner: match[1], repo: match[2] };
}

function parseLink(raw: string): URL | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url;
  } catch {
    return null;
  }
}

function placeAddMenu(anchor: HTMLElement): CSSProperties {
  const rect = anchor.getBoundingClientRect();
  const width = Math.min(392, window.innerWidth - 24);
  const left = Math.min(Math.max(12, rect.left), window.innerWidth - width - 12);
  const spaceAbove = rect.top - 16;
  const spaceBelow = window.innerHeight - rect.bottom - 16;
  const openUp = spaceAbove >= 280 || spaceAbove >= spaceBelow;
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
  const [status, setStatus] = useState("");
  const [narrow, setNarrow] = useState(isNarrow);
  const [sidebarPx, setSidebarPx] = useState(() => clampSidebar(Math.round(window.innerWidth * 0.38)));
  const [undo, setUndo] = useState<Snapshot | null>(null);
  const role = useDeviceRole();
  const [selection, setSelection] = useState<string[]>([]);
  const [face, setFace] = useState<"board" | "code" | "preview">("board");
  const toggleRef = useRef<HTMLButtonElement>(null);
  const quietUndo = useRef(false);
  const [draft, setDraft] = useState("");
  const typesRef = useRef<HTMLElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const plusRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addPane, setAddPane] = useState<AddPane>("menu");
  const [addDraft, setAddDraft] = useState("");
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
  });
  const phase = startPhase(state);
  const uiState = state.flow === "composing" ? phase : state.flow;
  const types = orderedTypes(state.text);
  const lastEvent = state.log.at(-1)?.event;
  const canRun = state.items.some((item) => item.id.startsWith("ex-run-"));
  const sheets = ["app", "system", "connections", ...state.freehand.map((sheet) => sheet.id)];

  useEffect(() => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(state));
  }, [state]);

  useEffect(() => {
    applyTheme(theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    if (theme !== "system" || typeof window.matchMedia !== "function") return undefined;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setSchemeEpoch((epoch) => epoch + 1);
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
    const card = [...(typesRef.current?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])].find((node) =>
      node.textContent?.includes(label),
    );
    card?.focus();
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
    setFace("board");
    const prompted = applyPrompt(state, text);
    if (known) {
      commit(applyWorkedExample(prompted.state, known.type));
      return;
    }
    commit(applyPick(prompted.state, matchedType(trimmed) ?? "website", "human"));
  }

  function enterIdea(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    if (state.type) submitDraft();
    else advanceIdea(event.currentTarget.value);
  }

  /** On the board the box takes commands; anything that is not a command becomes a note on this sheet. */
  function submitDraft() {
    const text = draft.trim();
    if (!text) return;
    voice.run(voice.recognises(text) ? text : `note ${text}`);
    setDraft("");
  }

  function continueIdea() {
    advanceIdea(state.text);
  }

  function ideaDock(studio: boolean) {
    return (
      <form
        className={studio ? "dock studio-dock" : "dock board-dock"}
        onSubmit={(event) => event.preventDefault()}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          addFiles(event.dataTransfer.files);
        }}
      >
        <div className="files">
          {state.attachments.map((file) => (
            <span key={`${file.name}-${file.size}`} className="file">
              {file.name} {file.type || "file"} {Math.round(file.size / 1024)} KB{file.lost ? " lost" : ""}
            </span>
          ))}
        </div>
        <div className="dock-bar">
          <button
            ref={plusRef}
            className="icon-button plus"
            type="button"
            aria-label="Add"
            aria-expanded={addOpen}
            aria-controls="add-menu"
            onClick={() => {
              setAddOpen((open) => !open);
              setAddPane("menu");
              setAddDraft("");
              setAddNote("");
            }}
          >
            {addOpen ? <CloseIcon /> : <PlusIcon />}
          </button>
          <textarea
            className="dock-input"
            aria-label={studio ? "Describe the idea" : "Tell the board"}
            placeholder={studio ? "What are you making?" : "Add a note, or say “review”"}
            value={studio ? state.text : draft}
            rows={1}
            onChange={(event) => (studio ? commit(applyPrompt(state, event.target.value)) : setDraft(event.target.value))}
            onKeyDown={enterIdea}
          />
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
          <div className="dock-actions">
            {!studio && voice.canListen ? (
              <Button className={voice.listening ? "icon-button listening" : "icon-button"} type="button" aria-label="Talk" aria-pressed={voice.listening} onClick={voice.toggle}>
                <MicIcon />
              </Button>
            ) : canDictate ? (
              <Button className="icon-button" type="button" aria-label="Dictate" onClick={dictate}>
                <MicIcon />
              </Button>
            ) : null}
            <Button className="icon-button send" type="button" aria-label={studio ? "Continue" : "Send"} onClick={studio ? continueIdea : submitDraft}>
              <ArrowIcon />
            </Button>
          </div>
        </div>
        <p className="status" role="status">
          {status}
          {!studio && voice.pending ? (
            <span className="confirm">
              <Button className="primary" onClick={() => voice.answer(true)}>
                Yes
              </Button>
              <Button className="quiet" onClick={() => voice.answer(false)}>
                No
              </Button>
            </span>
          ) : null}
          {undo ? (
            <Button
              ref={undoRef}
              className="quiet"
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
              <div id="add-menu" ref={menuRef} className="add-pop" style={menuBox} role="dialog" aria-label="Add">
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
    setAddDraft("");
    setAddNote("");
  }

  function addMenu(studio: boolean): ReactNode {
    switch (addPane) {
      case "menu":
        return studio ? (
          <>
            <p className="add-label">Add</p>
            <div className="add-grid">
              <button className="add-source" type="button" onClick={() => fileRef.current?.click()}>
                <UploadIcon />
                Upload files
              </button>
              <button className="add-source" type="button" onClick={() => openPane("link")}>
                <LinkIcon />
                From a link
              </button>
              <button className="add-source" type="button" onClick={() => openPane("github")}>
                <GithubIcon />
                Import from GitHub
              </button>
              <button className="add-source" type="button" onClick={() => openPane("camera")}>
                <CameraIcon />
                Camera
              </button>
            </div>
            <p className="add-label">I want to</p>
            <div className="add-intents">
              {APP_TYPES.map((type) => (
                <button
                  key={type}
                  className="add-intent"
                  type="button"
                  data-gem={TYPE_GEM[type]}
                  aria-labelledby={`add-${type}`}
                  onClick={() => {
                    commit(applyPick(state, type, "human"));
                    setAddOpen(false);
                  }}
                >
                  <TypeIcon type={type} />
                  <span className="add-intent-name" id={`add-${type}`}>{TYPE_LABEL[type]}</span>
                  <span className="add-hint">{TYPE_LINE[type]}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <p className="add-label">Add</p>
            <div className="add-grid one">
              <button className="add-source" type="button" onClick={() => fileRef.current?.click()}>
                <UploadIcon />
                Upload files
              </button>
            </div>
          </>
        );
      case "github":
        return (
          <form
            className="add-form"
            onSubmit={(event) => {
              event.preventDefault();
              void importGithub();
            }}
          >
            <button className="add-back" type="button" onClick={() => openPane("menu")}>
              Back
            </button>
            <p className="add-label">Import from GitHub</p>
            <input
              className="add-field"
              aria-label="GitHub repository"
              placeholder="owner/repo"
              value={addDraft}
              onChange={(event) => setAddDraft(event.target.value)}
            />
            {addNote ? <p className="add-note">{addNote}</p> : null}
            <button className="add-go" type="submit">Import</button>
          </form>
        );
      case "link":
        return (
          <form
            className="add-form"
            onSubmit={(event) => {
              event.preventDefault();
              addLink();
            }}
          >
            <button className="add-back" type="button" onClick={() => openPane("menu")}>
              Back
            </button>
            <p className="add-label">From a link</p>
            <input
              className="add-field"
              aria-label="Link"
              placeholder="https://"
              value={addDraft}
              onChange={(event) => setAddDraft(event.target.value)}
            />
            {addNote ? <p className="add-note">{addNote}</p> : null}
            <button className="add-go" type="submit">Add link</button>
          </form>
        );
      case "camera":
        return (
          <div className="add-form">
            <button className="add-back" type="button" onClick={() => openPane("menu")}>
              Back
            </button>
            <p className="add-label">Camera</p>
            <video ref={videoRef} className="add-video" muted playsInline autoPlay />
            {addNote ? <p className="add-note">{addNote}</p> : null}
            <div className="add-camera-actions">
              <button className="add-go" type="button" onClick={snapPhoto}>
                Use this photo
              </button>
              <button className="add-source" type="button" onClick={() => cameraRef.current?.click()}>
                Choose a photo
              </button>
            </div>
          </div>
        );
      default: {
        const neverPane: never = addPane;
        return neverPane;
      }
    }
  }

  function attachReference(name: string, note: string) {
    const attached = applyAttach(state, { name, type: "text/markdown", size: note.length });
    if (attached.error || state.text.trim()) {
      commit(attached);
      return attached.error ?? "";
    }
    commit(applyPrompt(attached.state, note));
    return "";
  }

  async function importGithub() {
    const parsed = parseGithub(addDraft);
    if (!parsed) {
      setAddNote("Use a public repo, like owner/name.");
      return;
    }
    setAddNote("Reading the repo…");
    try {
      const response = await fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}`, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!response.ok) {
        setAddNote("That repo could not be read.");
        return;
      }
      const body = (await response.json()) as { description?: string | null; full_name?: string };
      const full = body.full_name ?? `${parsed.owner}/${parsed.repo}`;
      const note = body.description?.trim() || full;
      const error = attachReference(`${full.replace("/", "-")}.md`, note);
      if (error) setAddNote(error);
      else setAddOpen(false);
    } catch {
      setAddNote("That repo could not be read.");
    }
  }

  function addLink() {
    const url = parseLink(addDraft);
    if (!url) {
      setAddNote("Use a full link, including https://");
      return;
    }
    const name = `${url.hostname.replace(/\./g, "-")}.md`;
    const error = attachReference(name, url.href);
    if (!error) setAddOpen(false);
    else setAddNote(error);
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
  const ink = readToken("--ink", appearance === "dark" ? "#f7f3ec" : "#1f1b16");
  const paper = readToken("--paper", appearance === "dark" ? "#14110e" : "#f3ede4");

  function withoutExamples(snapshot: Snapshot): Snapshot {
    return { ...snapshot, items: snapshot.items.filter((item) => !item.id.startsWith("ex-")) };
  }

  function pickType(type: string, by: "human" | "agent") {
    commit(applyPick(state, type, by));
  }

  function chooseTheme(next: ThemeChoice) {
    applyTheme(next);
    setTheme(next);
  }

  function startBoilerplate(plate: Boilerplate) {
    setFace("board");
    commit(applyInfra(withoutExamples(state), plate.name));
  }

  function typeChoices(list: AppType[]) {
    const web = list.filter((type) => isWebType(type));
    const rest = list.filter((type) => !isWebType(type));
    return (
      <RadioGroup
        className="type-groups"
        value={state.type ?? null}
        onValueChange={(value, details) => {
          if (!value) return;
          setFace("board");
          if (!state.type && (value === "website" || value === "webApp")) {
            commit(applyRunnable(withoutExamples(state), value));
            return;
          }
          pickType(value, details.source === "agent" ? "agent" : "human");
        }}
        aria-label="What are you making?"
      >
        {web.length > 0 ? (
          <div className="type-block">
            <p className="group">Web</p>
            <div className="type-grid">
              {web.map((type) => (
                <TypeCard key={type} type={type} thumb={!state.type} />
              ))}
            </div>
          </div>
        ) : null}
        {rest.length > 0 ? (
          <div className="type-block">
            <div className="type-grid">
              {rest.map((type) => (
                <TypeCard key={type} type={type} thumb={!state.type} />
              ))}
            </div>
          </div>
        ) : null}
      </RadioGroup>
    );
  }

  return (
    <div
      className="app"
      data-lcv-machine="board"
      data-lcv-ui-state={uiState}
      data-lcv-states="empty drafting picked refining reviewing handedOff"
      data-phase={phase}
      data-flow={state.flow}
    >
      {state.type ? null : <GemField />}
      <div className="top">
        {state.type ? (
          <div className="top-start">
          <Button
            className="icon-button back-start"
            aria-label="Back to the start"
            onClick={() => {
              setAddOpen(false);
              const left = applyUnpick(state);
              commit({ ...left, state: withoutExamples(left.state) });
            }}
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </Button>
          <div className="chrome" data-chrome>
            <span className="pip" aria-hidden="true" />
            <span className="stage">{stageLabel(uiState)}</span>
            {lastEvent && !STAGE_EVENTS.has(lastEvent) ? <span className="log">{logLabel(lastEvent)}</span> : null}
            <Button
              ref={toggleRef}
              className="icon-button"
              aria-label="Questions"
              aria-expanded={panel === "questions"}
              onClick={() => setPanel((open) => (open === "questions" ? "none" : "questions"))}
            >
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
                <rect x="4" y="4" width="16" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <path d="M10 4v16" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </Button>
            <Button
              className="icon-button"
              aria-label="Local agent"
              aria-expanded={agentOpen}
              onClick={() => setPanel((open) => (open === "agent" ? "none" : "agent"))}
            >
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M5 7l5 5-5 5M12 17h7" />
              </svg>
            </Button>
          </div>
          </div>
        ) : (
          <span />
        )}
        <Settings theme={theme} model={state.model} onTheme={chooseTheme} onModel={(model) => commit(applyModel(state, model))} />
      </div>
      {state.type ? null : (
        <div className="studio">
          <StudioStory />
          <h1 className="studio-title">What are you making?</h1>
          {ideaDock(true)}
          <div className="studio-chips">
            {WORKED_EXAMPLES.map((example) => (
              <button
                key={example.type}
                type="button"
                className="chip"
                data-gem={TYPE_GEM[example.type]}
                aria-label={`${example.name}, ${TYPE_LABEL[example.type]}`}
                title={example.idea}
                onClick={() => commit(applyWorkedExample(state, example.type))}
              >
                <TypeIcon type={example.type} />
                <span className="chip-copy">
                  <span className="chip-name">{example.name}</span>
                  <span className="chip-line">{example.line}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      <section ref={typesRef} className={state.type ? "types compact" : "gallery"} aria-label="App type">
        {state.type ? (
          typeChoices(types)
        ) : (
          <div className="gallery-split">
            <div className="gallery-lane">
              <div className="gallery-head">
                <span>Templates</span>
              </div>
              {typeChoices(["website", "webApp"])}
            </div>
            <div className="gallery-lane">
              <div className="gallery-head">
                <span>Boilerplates</span>
              </div>
              <div className="lane-row">
                {BOILERPLATES.map((plate) => (
                  <button
                    key={plate.id}
                    type="button"
                    className="boilerplate"
                    data-gem={TYPE_GEM[plate.type]}
                    aria-labelledby={`plate-${plate.id}`}
                    onClick={() => startBoilerplate(plate)}
                  >
                    <BoilerThumb id={plate.id} />
                    <span className="boilerplate-copy">
                      <span className="type-name" id={`plate-${plate.id}`}>{plate.name}</span>
                      <span className="boilerplate-line">{plate.line}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        {state.suggestions.type ? <p className="suggest">Agent suggested this. {state.suggestions.type.choice}</p> : null}
      </section>
      {state.type ? (
        <div className="grow">
          <section className="canvas-pane" data-lcv="preview" aria-label={face === "board" || !canRun ? "Canvas" : face === "code" ? "Code" : "Preview"}>
            <div className="canvas-head">
              <div className="canvas-lead">
                <p className="canvas-caption" title={captionFor(state.activeSheet, state.items)}>{captionFor(state.activeSheet, state.items)}</p>
                {canRun && (state.type === "website" || state.type === "webApp") ? (
                  <div className="view-switch segmented" role="radiogroup" aria-label="How to look at this template">
                    <Button className="quiet" role="radio" aria-checked={face === "board"} onClick={() => setFace("board")}>Board</Button>
                    <Button className="quiet" role="radio" aria-checked={face === "code"} onClick={() => setFace("code")}>Code</Button>
                    <Button className="quiet" role="radio" aria-checked={face === "preview"} onClick={() => setFace("preview")}>Preview</Button>
                  </div>
                ) : null}
              </div>
              <div className="sheet-tabs">
                {sheets.map((sheet) => (
                  <Button
                    key={sheet}
                    className="quiet"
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
                <Button className="quiet" aria-label="Add a freehand sheet" onClick={() => commit(applyAddSheet(state))}>
                  +
                </Button>
              </div>
            </div>
            {face !== "board" && canRun && (state.type === "website" || state.type === "webApp") ? (
              <div className="run-view">
                <RunView type={state.type} labels={frameLabels(state.type, state.items)} face={face} />
              </div>
            ) : narrow ? (
              <ul className="notes">
                {state.items.filter((item) => item.sheet === state.activeSheet && item.text && !item.text.startsWith("Tweak")).length === 0 ? (
                  <li>Notes you add on this sheet show up here.</li>
                ) : null}
                {state.items
                  .filter((item) => item.sheet === state.activeSheet && item.text && !item.text.startsWith("Tweak"))
                  .map((item) => (
                    <li key={item.id}>{item.text}</li>
                  ))}
              </ul>
            ) : (
              <CanvasPane
                sheet={state.activeSheet}
                type={state.type}
                items={state.items}
                ink={ink}
                paper={paper}
                appearance={appearance}
                penMode={role === "tablet"}
                onSelection={setSelection}
                onItems={(items) => {
                  const sheet = state.activeSheet;
                  const drawn = items.filter((item) => !item.id.startsWith("ex-"));
                  setState((current) => {
                    if (current.activeSheet !== sheet) return current;
                    const examples = current.items.filter((item) => item.sheet === sheet && item.id.startsWith("ex-"));
                    return applySetItems(current, sheet, [...examples, ...drawn]).state;
                  });
                }}
              />
            )}
          </section>
          {sidebarOpen && !narrow ? (
            // biome-ignore lint/a11y/useSemanticElements: a focusable window splitter needs role="separator" on a div; <hr> cannot take focus.
            <div
              className="separator"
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
            <div className="sidebar-slot" style={{ width: narrow ? undefined : sidebarPx }}>
              {agentOpen ? <RunnerPanel handoff={handoffOf(state).json} /> : (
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
      ) : null}
      {state.type ? ideaDock(false) : null}
    </div>
  );
}

function PlusIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function UploadIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 16V5M8 9l4-4 4 4" />
      <path d="M5 19h14" />
    </svg>
  );
}

function CameraIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 8h3l2-2h6l2 2h3v11H4V8z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  );
}

function GithubIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 19v-2a3 3 0 0 0-.9-2.2C5.2 13.6 4 12.4 4 9.5A4.4 4.4 0 0 1 5.2 6s.2-1.4 1.2-.4a8.7 8.7 0 0 1 11.2 0c1-.9 1.2.4 1.2.4A4.4 4.4 0 0 1 20 9.5c0 2.9-1.2 4.1-3.1 5.3A3 3 0 0 0 16 17v2" />
      <path d="M9 19c-1.5.5-3 0-4-1" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="M10 13a5 5 0 0 0 7.1.1l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1" />
      <path d="M14 11a5 5 0 0 0-7.1-.1l-2 2a5 5 0 0 0 7.1 7.1l1.1-1.1" />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M6 11a6 6 0 0 0 12 0M12 17v4" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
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

const TYPE_GEM: Record<AppType, string> = {
  website: "aquamarine",
  webApp: "sapphire",
  saas: "emerald",
  game: "topaz",
  three: "amethyst",
  mobile: "garnet",
};

const GEMS: Array<{ gem: string; x: string; y: string; size: number; ring?: boolean }> = [
  { gem: "aquamarine", x: "8%", y: "14%", size: 28 },
  { gem: "topaz", x: "18%", y: "28%", size: 16 },
  { gem: "sapphire", x: "30%", y: "10%", size: 22, ring: true },
  { gem: "emerald", x: "72%", y: "12%", size: 18 },
  { gem: "amethyst", x: "84%", y: "22%", size: 34 },
  { gem: "garnet", x: "92%", y: "40%", size: 14, ring: true },
  { gem: "aquamarine", x: "6%", y: "48%", size: 18, ring: true },
  { gem: "topaz", x: "14%", y: "70%", size: 24 },
  { gem: "sapphire", x: "88%", y: "62%", size: 20 },
  { gem: "emerald", x: "78%", y: "78%", size: 30, ring: true },
  { gem: "amethyst", x: "46%", y: "18%", size: 12 },
  { gem: "garnet", x: "60%", y: "8%", size: 16 },
  { gem: "aquamarine", x: "38%", y: "76%", size: 14, ring: true },
  { gem: "topaz", x: "54%", y: "84%", size: 22 },
  { gem: "sapphire", x: "22%", y: "86%", size: 12 },
  { gem: "emerald", x: "4%", y: "84%", size: 20 },
  { gem: "amethyst", x: "96%", y: "8%", size: 12 },
  { gem: "garnet", x: "66%", y: "30%", size: 10, ring: true },
];

function GemField() {
  return (
    <div className="gem-field" aria-hidden="true">
      {GEMS.map((spot, index) => (
        <span
          key={`${spot.gem}-${spot.x}`}
          className={spot.ring ? "gem-spot ring" : "gem-spot"}
          data-gem={spot.gem}
          style={{ left: spot.x, top: spot.y, width: spot.size, height: spot.size, animationDelay: `${index * -1.1}s` }}
        />
      ))}
    </div>
  );
}

function Mark({ children }: { children: ReactNode }) {
  return (
    <svg className="mark-icon" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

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

function TypeCard({ type, thumb }: { type: AppType; thumb?: boolean }) {
  return (
    <Radio value={type} className="type-card" data-gem={TYPE_GEM[type]} aria-labelledby={`type-${type}-name`} aria-describedby={`type-${type}-line`}>
      {thumb ? <Thumb type={type} /> : null}
      <span className="type-copy">
        {thumb ? null : <TypeIcon type={type} />}
        <span className="type-name" id={`type-${type}-name`}>{TYPE_LABEL[type]}</span>
        <span className="type-line" id={`type-${type}-line`}>{TYPE_LINE[type]}</span>
        {thumb && isWebType(type) ? <span className="web-tag">Web</span> : null}
      </span>
      <RadioIndicator className="mark" />
    </Radio>
  );
}

function BoilerThumb({ id }: { id: BoilerplateId }) {
  switch (id) {
    case "host":
      return (
        <span className="thumb b-infra" aria-hidden="true">
          <span className="b-nodes"><i /><i /><i /></span>
          <span className="b-links" />
        </span>
      );
    case "records":
      return (
        <span className="thumb b-infra" aria-hidden="true">
          <i className="b-api" />
          <span className="b-nodes"><i /><i /></span>
        </span>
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
        <span className="thumb" aria-hidden="true">
          <i className="t-bar" />
          <i className="t-hero" />
          <span className="t-cols"><i /><i /><i /></span>
        </span>
      );
    case "webApp":
      return (
        <span className="thumb" aria-hidden="true">
          <span className="t-split"><i className="t-nav" /><i className="t-main" /></span>
        </span>
      );
    case "saas":
      return (
        <span className="thumb" aria-hidden="true">
          <i className="t-bar" />
          <i className="t-metric" />
          <i className="t-table" />
        </span>
      );
    case "game":
      return (
        <span className="thumb" aria-hidden="true">
          <i className="t-stage" />
        </span>
      );
    case "three":
      return (
        <span className="thumb" aria-hidden="true">
          <i className="t-scene" />
        </span>
      );
    case "mobile":
      return (
        <span className="thumb" aria-hidden="true">
          <i className="t-phone" />
        </span>
      );
    default: {
      const neverType: never = type;
      return neverType;
    }
  }
}
