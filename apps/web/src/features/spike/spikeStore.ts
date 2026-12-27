import { useSyncExternalStore } from "react";
import type { CommentRecord, ComposerReceipt, SaveStatus, SdlcRoleLane, TraceSpan } from "@/ui";
import {
  INITIAL_ANNOTATIONS,
  INITIAL_HARNESSES,
  INITIAL_SDLC_LANES,
  INITIAL_STREAM_PARTS,
  TRACE_SPANS_SEED,
  type ActiveCanvasTab,
  type DeviceRoleOverride,
  type HarnessSpec,
  type MockStrategyMode,
  type SessionFlowMode,
  type StreamedDiagramPart,
} from "./spikeFixtures";

export type ActiveDrawer = "none" | "questions" | "agent" | "annotations" | "projects";

export type SpikeProject = {
  id: string;
  title: string;
  prompt: string;
  exampleKey?: string;
  folderPath?: string;
  updatedAt: string;
  stage: "Drafting" | "Refining" | "Reviewing" | "Handed off";
  gem: string;
};

export type SpikeStoreState = {
  view: "start" | "workspace";
  pinnedPrompt: string;
  activeProjectId: string;
  projects: SpikeProject[];
  stageStep: "intent" | "shape" | "review" | "handoff";
  activeCanvas: ActiveCanvasTab;
  activeDrawer: ActiveDrawer;
  agentTab: "session" | "fleet" | "handoff" | "eyes";
  deviceRoleOverride: DeviceRoleOverride;
  sessionFlow: SessionFlowMode;
  mockStrategy: MockStrategyMode;
  saveStatus: SaveStatus;
  commentingMode: boolean;
  annotations: CommentRecord[];
  selectedAnnotationId: string | null;
  harnesses: HarnessSpec[];
  selectedHarnessId: HarnessSpec["id"];
  permissionMode: "ask-irreversible" | "supervised" | "auto-safe";
  turnRunning: boolean;
  pendingToolApproval: "pending" | "allowed" | "declined";
  outsideCrossingApproved: boolean;
  sdlcLanes: SdlcRoleLane[];
  activeRoleLogId: string;
  streamParts: StreamedDiagramPart[];
  siOnline: boolean;
  cursorsVisible: boolean;
  a2uiDataModel: {
    pickupWindow: string;
    loafCount: number;
    smsReminder: boolean;
    dietaryNote: string;
  };
  traceSpans: TraceSpan[];
  commandMenuOpen: boolean;
  importWizardOpen: boolean;
  voiceCallOpen: boolean;
  voiceMuted: boolean;
  voiceTranscript: string;
  zenMode: boolean;
  receipt: ComposerReceipt | null;
  stagedHandoff: boolean;
  idleTeardownSec: number;
  previewRoute: string;
};

const STORAGE_KEY = "visualizer:spike-agy-25:v1";

function initialProjects(): SpikeProject[] {
  return [
    {
      id: "proj-bakery",
      title: "a bakery order web app",
      prompt: "a bakery order web app with morning pickup slots and daily sourdough inventory",
      exampleKey: "bakery",
      updatedAt: "Just now",
      stage: "Refining",
      gem: "topaz",
    },
    {
      id: "proj-kiln",
      title: "Kiln Firing Log",
      prompt: "Kiln Firing Log — cone schedule & cooling telemetry",
      exampleKey: "kiln",
      updatedAt: "18m ago",
      stage: "Reviewing",
      gem: "garnet",
    },
  ];
}

function createInitialState(): SpikeStoreState {
  let savedAnnotations: CommentRecord[] | null = null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { annotations?: CommentRecord[] };
      if (Array.isArray(parsed.annotations) && parsed.annotations.length > 0) {
        savedAnnotations = parsed.annotations;
      }
    }
  } catch {
    // ignore storage errors
  }

  return {
    view: "start",
    pinnedPrompt: "a bakery order web app",
    activeProjectId: "proj-bakery",
    projects: initialProjects(),
    stageStep: "shape",
    activeCanvas: "design",
    activeDrawer: "none",
    agentTab: "session",
    deviceRoleOverride: "auto",
    sessionFlow: "local",
    mockStrategy: "static-html",
    saveStatus: "saved",
    commentingMode: false,
    annotations: savedAnnotations ?? [...INITIAL_ANNOTATIONS],
    selectedAnnotationId: null,
    harnesses: [...INITIAL_HARNESSES],
    selectedHarnessId: "grok",
    permissionMode: "ask-irreversible",
    turnRunning: false,
    pendingToolApproval: "pending",
    outsideCrossingApproved: false,
    sdlcLanes: [...INITIAL_SDLC_LANES],
    activeRoleLogId: "code",
    streamParts: [...INITIAL_STREAM_PARTS],
    siOnline: true,
    cursorsVisible: true,
    a2uiDataModel: {
      pickupWindow: "09:00",
      loafCount: 2,
      smsReminder: true,
      dietaryNote: "Sesame-free bag",
    },
    traceSpans: [...TRACE_SPANS_SEED],
    commandMenuOpen: false,
    importWizardOpen: false,
    voiceCallOpen: false,
    voiceMuted: false,
    voiceTranscript: "Ready. Speak any canvas action, or tap a phrase below.",
    zenMode: false,
    receipt: null,
    stagedHandoff: false,
    idleTeardownSec: 180,
    previewRoute: "/orders/today",
  };
}

let state: SpikeStoreState = createInitialState();
const listeners = new Set<() => void>();

function emit() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ annotations: state.annotations }));
  } catch {
    // ignore storage quota
  }
  for (const fn of listeners) fn();
}

export function updateSpike(updater: (cur: SpikeStoreState) => SpikeStoreState) {
  state = updater(state);
  emit();
}

export function getSpikeState(): SpikeStoreState {
  return state;
}

export function useSpikeStore(): SpikeStoreState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
    () => state,
  );
}

export function openOrCreateExample(exampleKey: string, title: string, prompt: string, gem: string) {
  updateSpike((cur) => {
    const existing = cur.projects.find((p) => p.exampleKey === exampleKey);
    if (existing) {
      return {
        ...cur,
        view: "workspace",
        activeProjectId: existing.id,
        pinnedPrompt: existing.prompt,
        saveStatus: "saved",
        receipt: {
          id: `rcpt-${Date.now()}`,
          source: "system",
          summary: `Reopened existing "${existing.title}" (no duplicate created, ISS-220).`,
          timestamp: nowStamp(),
        },
      };
    }
    const created: SpikeProject = {
      id: `proj-${exampleKey}-${Date.now()}`,
      title,
      prompt,
      exampleKey,
      updatedAt: "Just now",
      stage: "Drafting",
      gem,
    };
    return {
      ...cur,
      view: "workspace",
      activeProjectId: created.id,
      pinnedPrompt: prompt,
      projects: [created, ...cur.projects],
      stageStep: "shape",
      activeCanvas: "design",
      saveStatus: "saved",
    };
  });
}

export function submitCustomPrompt(rawPrompt: string) {
  const prompt = rawPrompt.trim();
  if (!prompt) return;
  updateSpike((cur) => {
    const id = `proj-custom-${Date.now()}`;
    const created: SpikeProject = {
      id,
      title: prompt,
      prompt,
      updatedAt: "Just now",
      stage: "Drafting",
      gem: "aquamarine",
    };
    return {
      ...cur,
      view: "workspace",
      activeProjectId: id,
      pinnedPrompt: prompt,
      projects: [created, ...cur.projects],
      stageStep: "shape",
      activeCanvas: "design",
      saveStatus: "unsaved",
      receipt: {
        id: `rcpt-${Date.now()}`,
        source: "harness",
        summary: `Pinned "${prompt}" and started A2UI shape pass.`,
        timestamp: nowStamp(),
      },
    };
  });
  setTimeout(() => {
    updateSpike((cur) => (cur.saveStatus === "unsaved" ? { ...cur, saveStatus: "saved" } : cur));
  }, 550);
}

export function nowStamp(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
