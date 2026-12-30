// [SPIKE][journey] The browser side of /runner/journey. One store, fed by AG-UI frames over SSE, read by the
// journey view, the WebMCP tools and the board header. The runner owns the journey, so a reload lands back
// in the same place.
import type { JourneyActionId, JourneySnapshot, Surface } from "@p10ns11y/sdk";
import { useSyncExternalStore } from "react";

export type JourneyView = "journey" | "board";

export type JourneyState = {
  snap: JourneySnapshot | null;
  surface: Surface | null;
  view: JourneyView;
  /** The state the running app reports through postMessage: what the person is doing inside it now. */
  liveState: string;
  /** What the person last asked for, while the runner works on it. */
  pending: string;
  error: string;
};

let state: JourneyState = { snap: null, surface: null, view: "board", liveState: "", pending: "", error: "" };
const listeners = new Set<() => void>();
let source: EventSource | undefined;
let messageBound = false;

function set(patch: Partial<JourneyState>) {
  state = { ...state, ...patch };
  for (const fn of listeners) fn();
}

export function journeyState(): JourneyState {
  return state;
}

export function subscribeJourney(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useJourney(): JourneyState {
  return useSyncExternalStore(subscribeJourney, journeyState, journeyState);
}

type Frame =
  | { type: "STATE_SNAPSHOT"; snapshot: { journey?: JourneySnapshot } }
  | { type: "CUSTOM"; name: string; value: unknown }
  | { type: string };

/** A journey snapshot always carries its prompt and steps; anything else (another stream's frame, a stub) is ignored. */
function isJourney(value: unknown): value is JourneySnapshot {
  const v = value as Partial<JourneySnapshot> | null | undefined;
  return Boolean(v && typeof v.prompt === "string" && v.steps && typeof v.steps === "object");
}

function onFrame(frame: Frame) {
  if (frame.type === "STATE_SNAPSHOT" && "snapshot" in frame && isJourney(frame.snapshot.journey)) {
    const snap = frame.snapshot.journey;
    const restarted = state.snap?.app?.restarts !== snap.app?.restarts;
    set({
      snap,
      ...(restarted ? { liveState: "" } : {}),
      // Once the work reports a real step, the step labels speak; a "Starting" placeholder must not linger.
      ...(snap.phase === "live" ||
      snap.phase === "awaitingShip" ||
      snap.phase === "shipped" ||
      // SI has taken the change or the new look: its own status line says so from here.
      Boolean(snap.change) ||
      snap.phase === "building" ||
      ((state.pending === "Starting" || state.pending === "Starting again") && snap.phase !== "idle")
        ? { pending: "" }
        : {}),
    });
  } else if (frame.type === "CUSTOM" && "name" in frame && frame.name === "a2ui_surface") {
    set({ surface: frame.value as Surface });
  }
}

function bindAppMessages() {
  if (messageBound || typeof window === "undefined") return;
  messageBound = true;
  window.addEventListener("message", (event: MessageEvent) => {
    const url = state.snap?.app?.url;
    if (!url) return;
    let origin = "";
    try {
      origin = new URL(url).origin;
    } catch {
      return;
    }
    if (event.origin !== origin) return;
    const data = event.data as { type?: unknown; state?: unknown };
    if (data?.type === "visualizer-app-state" && typeof data.state === "string" && data.state.length < 40) {
      set({ liveState: data.state });
    }
  });
}

/** Open the event stream once and pick up a journey the runner already holds (reload keeps the place). */
export function connectJourney(): void {
  bindAppMessages();
  if (source || typeof EventSource === "undefined") return;
  source = new EventSource("/runner/journey/events");
  source.onmessage = (event) => {
    try {
      onFrame(JSON.parse(String(event.data)) as Frame);
    } catch {
      // Ignore a malformed frame; the next snapshot carries the whole state.
    }
  };
  void fetch("/runner/journey")
    .then((r) => (r.ok ? r.json() : null))
    .then((body: { journey?: JourneySnapshot | null } | null) => {
      if (isJourney(body?.journey)) set({ snap: state.snap ?? body.journey, view: "journey" });
    })
    .catch(() => undefined);
}

async function post(
  path: string,
  body: unknown,
): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }> {
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const parsed = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, status: res.status, body: parsed };
  } catch {
    return { ok: false, status: 0, body: { error: "The local runner is not reachable." } };
  }
}

function errorText(body: Record<string, unknown>, fallback: string): string {
  return typeof body.error === "string" && body.error ? body.error : fallback;
}

export async function startJourney(prompt: string) {
  connectJourney();
  set({ view: "journey", pending: "Starting", error: "", liveState: "", surface: null, snap: null });
  const res = await post("/runner/journey/start", { prompt });
  if (!res.ok) set({ error: errorText(res.body, "The journey did not start."), pending: "" });
  return res;
}

const PENDING: Partial<Record<JourneyActionId, string>> = {
  pick_design: "Switching the look",
  change: "Sending your change to SI",
  finish: "Saving",
  retry: "Starting again",
  start: "Starting",
  stop: "Stopping",
};

/**
 * Take one of the journey's next actions (`journeyActions(snapshot)`), the same entry an agent uses through
 * WebMCP or MCP. Start and retry begin a fresh journey.
 */
export async function actJourney(action: JourneyActionId, input?: string) {
  const label = PENDING[action];
  if (action === "start" || action === "retry")
    set({ view: "journey", pending: label ?? "", error: "", liveState: "", surface: null, snap: null });
  else if (label) set({ pending: label, error: "" });
  const res = await post("/runner/journey/act", { action, ...(input ? { input } : {}) });
  if (!res.ok) set({ error: errorText(res.body, "That did not go through."), pending: "" });
  else if (action !== "start" && action !== "retry") set({ pending: "" });
  return res;
}

export async function readJourneyFile(name: string): Promise<string | undefined> {
  try {
    const res = await fetch(`/runner/journey/file?name=${encodeURIComponent(name)}`);
    if (!res.ok) return undefined;
    return ((await res.json()) as { body?: string }).body;
  } catch {
    return undefined;
  }
}

export function setJourneyView(view: JourneyView) {
  set({ view });
}

/** Tests only. */
export function resetJourneyForTests(next: Partial<JourneyState> = {}) {
  source?.close();
  source = undefined;
  state = { snap: null, surface: null, view: "board", liveState: "", pending: "", error: "", ...next };
  for (const fn of listeners) fn();
}

type TravelRequest = { dimension: string; coordinate?: string; lens?: "solid" | "skeletal" };
const travelers = new Set<(req: TravelRequest) => void>();

/** A tool or another surface asks the open journey view to move. Returns false when no view is open. */
export function requestTravel(req: TravelRequest): boolean {
  if (travelers.size === 0) return false;
  set({ view: "journey" });
  for (const fn of travelers) fn(req);
  return true;
}

export function onTravelRequest(fn: (req: TravelRequest) => void): () => void {
  travelers.add(fn);
  return () => travelers.delete(fn);
}
