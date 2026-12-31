import { useSyncExternalStore } from "react";
import {
  computeAvailableJourneyActions,
  type ArchifyLiteSpec,
  type JourneyAvailableAction,
  type JourneyState,
  type Snapshot,
  type Surface,
} from "@p10ns11y/sdk";

export type JourneyClientSnapshot = {
  journey: JourneyState | null;
  journeys: Record<string, JourneyState>;
  surface: Surface | null;
  surfaces: Record<string, Surface>;
  availableActions: JourneyAvailableAction[];
  loading: boolean;
  error: string;
  revisionTick: number;
};

let snapshot: JourneyClientSnapshot = {
  journey: null,
  journeys: {},
  surface: null,
  surfaces: {},
  availableActions: computeAvailableJourneyActions(null),
  loading: false,
  error: "",
  revisionTick: 0,
};

const listeners = new Set<() => void>();
let sseStarted = false;
let sseSource: EventSource | null = null;

function notify() {
  for (const listener of listeners) listener();
}

function setSnapshot(patch: Partial<JourneyClientSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  notify();
}

function isWorking(journey: JourneyState | null): boolean {
  if (!journey) return false;
  return journey.si.working || journey.stage === "building";
}

function mergeJourneysList(
  existing: Record<string, JourneyState>,
  list?: JourneyState[],
  single?: JourneyState | null,
): Record<string, JourneyState> {
  const next: Record<string, JourneyState> = list ? {} : { ...existing };
  if (list) {
    for (const item of list) {
      const key = item.projectId ?? item.id;
      next[key] = item;
    }
  }
  if (single) {
    const key = single.projectId ?? single.id;
    next[key] = single;
  }
  return next;
}

function ensureSse() {
  if (sseStarted || typeof window === "undefined" || typeof EventSource === "undefined") return;
  sseStarted = true;
  try {
    sseSource = new EventSource("/runner/events");
    sseSource.onmessage = (event) => {
      try {
        const frame = JSON.parse(event.data as string) as { type?: string; name?: string; value?: unknown };
        if (
          frame.type === "CUSTOM" &&
          frame.name === "journey_state" &&
          frame.value &&
          typeof frame.value === "object"
        ) {
          const next = frame.value as JourneyState;
          const key = next.projectId ?? next.id;
          const nextMap = { ...snapshot.journeys, [key]: next };
          const curKey = snapshot.journey ? (snapshot.journey.projectId ?? snapshot.journey.id) : null;
          const matchesActive = !curKey || curKey === key;
          const active = matchesActive ? next : snapshot.journey;
          setSnapshot({
            journey: active,
            journeys: nextMap,
            availableActions: active
              ? (active.availableActions ?? computeAvailableJourneyActions(active))
              : snapshot.availableActions,
            loading: isWorking(active),
            error: active?.error ?? active?.app.error ?? "",
            revisionTick: snapshot.revisionTick + 1,
          });
        } else if (
          frame.type === "CUSTOM" &&
          frame.name === "a2ui_surface" &&
          frame.value &&
          typeof frame.value === "object"
        ) {
          const surf = frame.value as Surface;
          if (typeof surf.surfaceId === "string" && surf.surfaceId.startsWith("journey-")) {
            const nextSurfaces = { ...snapshot.surfaces, [surf.surfaceId]: surf };
            const activeId = snapshot.journey ? `journey-${snapshot.journey.id}` : null;
            setSnapshot({
              surfaces: nextSurfaces,
              surface: !activeId || activeId === surf.surfaceId ? surf : snapshot.surface,
            });
          }
        }
      } catch {
        // ignore non-journey frames
      }
    };
    sseSource.onerror = () => {
      // keep silent when runner is offline in unit tests
    };
  } catch {
    // EventSource unavailable
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  ensureSse();
  return () => {
    listeners.delete(listener);
  };
}

export function getJourneySnapshot(): JourneyClientSnapshot {
  return snapshot;
}

export function getJourneyForProject(projectId?: string): JourneyState | null {
  if (projectId && snapshot.journeys[projectId]) {
    return snapshot.journeys[projectId] ?? null;
  }
  if (!projectId) return snapshot.journey;
  if (snapshot.journey && (!snapshot.journey.projectId || snapshot.journey.projectId === projectId)) {
    return snapshot.journey;
  }
  return null;
}

export function listJourneysSnapshot(): JourneyState[] {
  const values = Object.values(snapshot.journeys);
  if (values.length > 0) return values;
  return snapshot.journey ? [snapshot.journey] : [];
}

export function useJourneyState(): JourneyClientSnapshot {
  return useSyncExternalStore(subscribe, getJourneySnapshot, getJourneySnapshot);
}

type JourneyResponse = {
  journey?: JourneyState | null;
  journeys?: JourneyState[];
  surface?: Surface | null;
  availableActions?: JourneyAvailableAction[];
  error?: string;
};

function applyResponse(payload: JourneyResponse, fallbackJourney: JourneyState | null): JourneyState | null {
  const nextJourney = payload.journey !== undefined ? payload.journey : fallbackJourney;
  const nextJourneys = mergeJourneysList(snapshot.journeys, payload.journeys, nextJourney);
  const nextSurfaces = { ...snapshot.surfaces };
  if (payload.surface && typeof payload.surface.surfaceId === "string") {
    nextSurfaces[payload.surface.surfaceId] = payload.surface;
  }
  const nextSurface =
    payload.surface !== undefined
      ? payload.surface
      : nextJourney
        ? (nextSurfaces[`journey-${nextJourney.id}`] ?? snapshot.surface)
        : null;
  setSnapshot({
    journey: nextJourney,
    journeys: nextJourneys,
    availableActions: payload.availableActions ?? computeAvailableJourneyActions(nextJourney),
    surface: nextSurface,
    surfaces: nextSurfaces,
    loading: isWorking(nextJourney),
    error: nextJourney?.error ?? "",
    revisionTick: snapshot.revisionTick + 1,
  });
  return nextJourney;
}

async function postJourney(path: string, body: unknown): Promise<JourneyState | null> {
  setSnapshot({ loading: true, error: "" });
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = (await res.json().catch(() => ({}))) as JourneyResponse;
    if (!res.ok) {
      setSnapshot({ loading: false, error: payload.error ?? "Journey request did not finish." });
      return snapshot.journey;
    }
    return applyResponse(payload, snapshot.journey);
  } catch {
    setSnapshot({ loading: false, error: "" });
    return null;
  }
}

export async function fetchJourney(projectId?: string): Promise<JourneyState | null> {
  try {
    const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : "";
    const res = await fetch(`/runner/journey${query}`);
    if (!res.ok) return null;
    const payload = (await res.json()) as JourneyResponse;
    return applyResponse(payload, null);
  } catch {
    return null;
  }
}

export function startJourney(prompt: string, opts: { projectId?: string } = {}): Promise<JourneyState | null> {
  return postJourney("/runner/journey/start", {
    prompt,
    ...(opts.projectId ? { projectId: opts.projectId } : {}),
  });
}

export function startFolderJourney(opts: {
  projectId?: string;
  useOpenFolder?: boolean;
  folderPath?: string;
}): Promise<JourneyState | null> {
  return postJourney("/runner/journey/start", {
    ...(opts.useOpenFolder ? { useOpenFolder: true } : {}),
    ...(opts.folderPath ? { folderPath: opts.folderPath } : {}),
    ...(opts.projectId ? { projectId: opts.projectId } : {}),
  });
}

export function focusJourney(projectId: string): Promise<JourneyState | null> {
  return postJourney("/runner/journey/focus", { projectId });
}

export function openSessionJourney(projectId: string, boardSnapshot: Snapshot): Promise<JourneyState | null> {
  return postJourney("/runner/journey/open-session", { projectId, snapshot: boardSnapshot });
}

export function advanceJourney(projectId?: string): Promise<JourneyState | null> {
  return postJourney("/runner/journey/advance", projectId ? { projectId } : {});
}

export function setJourneyPaused(paused: boolean, projectId?: string): Promise<JourneyState | null> {
  return postJourney("/runner/journey/pause", { paused, ...(projectId ? { projectId } : {}) });
}

export function resolveJourneyChoice(
  choiceId: string,
  value: string,
  by: "human" | "agent" = "human",
  projectId?: string,
): Promise<JourneyState | null> {
  return postJourney("/runner/journey/choice", { choiceId, value, by, ...(projectId ? { projectId } : {}) });
}

export function selectJourneyCandidate(candidateId: string, projectId?: string): Promise<JourneyState | null> {
  return postJourney("/runner/journey/candidate", { candidateId, ...(projectId ? { projectId } : {}) });
}

export function mutateJourney(patch: {
  promptEdit?: string;
  architecture?: ArchifyLiteSpec;
  projectId?: string;
}): Promise<JourneyState | null> {
  return postJourney("/runner/journey/mutate", patch);
}

export function rewindJourney(decisionId: string, projectId?: string): Promise<JourneyState | null> {
  return postJourney("/runner/journey/rewind", { decisionId, ...(projectId ? { projectId } : {}) });
}

export function finishJourney(input?: {
  title?: string;
  detail?: string;
  command?: string;
  scope?: "sandbox" | "outside";
  projectId?: string;
}): Promise<JourneyState | null> {
  return postJourney("/runner/journey/finish", input ?? {});
}

export function decideJourneyApproval(
  approvalId: string,
  allow: boolean,
  projectId?: string,
): Promise<JourneyState | null> {
  return postJourney("/runner/journey/approval/decide", {
    approvalId,
    allow,
    ...(projectId ? { projectId } : {}),
  });
}

export function actOnJourney(input: {
  action: string;
  projectId?: string;
  prompt?: string;
  folderPath?: string;
  choiceId?: string;
  value?: string;
  candidateId?: string;
  text?: string;
  decisionId?: string;
  approvalId?: string;
}): Promise<JourneyState | null> {
  return postJourney("/runner/journey/act", input);
}

export async function stopJourney(projectId?: string): Promise<JourneyState | null> {
  const nextJourneys = { ...snapshot.journeys };
  if (projectId) {
    delete nextJourneys[projectId];
  } else if (snapshot.journey) {
    delete nextJourneys[snapshot.journey.projectId ?? snapshot.journey.id];
  }
  const activeKey = snapshot.journey ? (snapshot.journey.projectId ?? snapshot.journey.id) : null;
  const clearingActive = !projectId || activeKey === projectId;
  setSnapshot({
    journey: clearingActive ? null : snapshot.journey,
    journeys: nextJourneys,
    surface: clearingActive ? null : snapshot.surface,
    availableActions: clearingActive ? computeAvailableJourneyActions(null) : snapshot.availableActions,
    loading: false,
    error: "",
  });
  return postJourney("/runner/journey/stop", projectId ? { projectId } : {});
}

export async function dispatchJourneyA2UiAction(
  surfaceId: string,
  action: { name: string; context: Record<string, unknown> },
): Promise<void> {
  try {
    const res = await fetch("/runner/action", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        surfaceId,
        action: { event: { name: action.name, context: action.context } },
      }),
    });
    const payload = (await res.json().catch(() => ({}))) as JourneyResponse;
    if (res.ok && payload.journey) {
      applyResponse(payload, snapshot.journey);
    }
  } catch {
    // ignore network failure when runner is offline
  }
}

export async function fetchJourneyArtifact(name: string, projectId?: string): Promise<string | null> {
  try {
    const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : "";
    const res = await fetch(`/runner/journey/artifacts/${encodeURIComponent(name)}${query}`);
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

export function resetJourneyClientForTest() {
  snapshot = {
    journey: null,
    journeys: {},
    surface: null,
    surfaces: {},
    availableActions: computeAvailableJourneyActions(null),
    loading: false,
    error: "",
    revisionTick: 0,
  };
  notify();
}
