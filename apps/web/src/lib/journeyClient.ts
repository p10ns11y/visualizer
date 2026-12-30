import { useSyncExternalStore } from "react";
import {
  computeAvailableJourneyActions,
  type ArchifyLiteSpec,
  type JourneyAvailableAction,
  type JourneyState,
  type Surface,
} from "@p10ns11y/sdk";

export type JourneyClientSnapshot = {
  journey: JourneyState | null;
  surface: Surface | null;
  availableActions: JourneyAvailableAction[];
  loading: boolean;
  error: string;
  revisionTick: number;
};

let snapshot: JourneyClientSnapshot = {
  journey: null,
  surface: null,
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
          setSnapshot({
            journey: next,
            availableActions: next.availableActions ?? computeAvailableJourneyActions(next),
            loading: isWorking(next),
            error: next.error ?? next.app.error ?? "",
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
            setSnapshot({ surface: surf });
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

export function useJourneyState(): JourneyClientSnapshot {
  return useSyncExternalStore(subscribe, getJourneySnapshot, getJourneySnapshot);
}

async function postJourney<
  T extends {
    journey?: JourneyState | null;
    surface?: Surface | null;
    availableActions?: JourneyAvailableAction[];
    error?: string;
  },
>(path: string, body: unknown): Promise<JourneyState | null> {
  setSnapshot({ loading: true, error: "" });
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = (await res.json().catch(() => ({}))) as T;
    if (!res.ok) {
      setSnapshot({ loading: false, error: payload.error ?? "Journey request did not finish." });
      return snapshot.journey;
    }
    const nextJourney = payload.journey !== undefined ? payload.journey : snapshot.journey;
    setSnapshot({
      journey: nextJourney,
      availableActions: payload.availableActions ?? computeAvailableJourneyActions(nextJourney),
      surface: payload.surface !== undefined ? payload.surface : snapshot.surface,
      loading: isWorking(nextJourney),
      error: nextJourney?.error ?? "",
      revisionTick: snapshot.revisionTick + 1,
    });
    return nextJourney;
  } catch {
    setSnapshot({ loading: false, error: "" });
    return snapshot.journey;
  }
}

export async function fetchJourney(): Promise<JourneyState | null> {
  try {
    const res = await fetch("/runner/journey");
    if (!res.ok) return null;
    const payload = (await res.json()) as {
      journey?: JourneyState | null;
      surface?: Surface | null;
      availableActions?: JourneyAvailableAction[];
    };
    const next = payload.journey ?? null;
    setSnapshot({
      journey: next,
      availableActions: payload.availableActions ?? computeAvailableJourneyActions(next),
      surface: payload.surface ?? null,
      loading: isWorking(next),
      error: next?.error ?? "",
    });
    return next;
  } catch {
    return null;
  }
}

export function startJourney(prompt: string): Promise<JourneyState | null> {
  return postJourney("/runner/journey/start", { prompt });
}

export function advanceJourney(): Promise<JourneyState | null> {
  return postJourney("/runner/journey/advance", {});
}

export function setJourneyPaused(paused: boolean): Promise<JourneyState | null> {
  return postJourney("/runner/journey/pause", { paused });
}

export function resolveJourneyChoice(
  choiceId: string,
  value: string,
  by: "human" | "agent" = "human",
): Promise<JourneyState | null> {
  return postJourney("/runner/journey/choice", { choiceId, value, by });
}

export function selectJourneyCandidate(candidateId: string): Promise<JourneyState | null> {
  return postJourney("/runner/journey/candidate", { candidateId });
}

export function mutateJourney(patch: {
  promptEdit?: string;
  architecture?: ArchifyLiteSpec;
}): Promise<JourneyState | null> {
  return postJourney("/runner/journey/mutate", patch);
}

export function rewindJourney(decisionId: string): Promise<JourneyState | null> {
  return postJourney("/runner/journey/rewind", { decisionId });
}

export function finishJourney(input?: {
  title?: string;
  detail?: string;
  command?: string;
  scope?: "sandbox" | "outside";
}): Promise<JourneyState | null> {
  return postJourney("/runner/journey/finish", input ?? {});
}

export function decideJourneyApproval(approvalId: string, allow: boolean): Promise<JourneyState | null> {
  return postJourney("/runner/journey/approval/decide", { approvalId, allow });
}

export function actOnJourney(input: {
  action: string;
  prompt?: string;
  choiceId?: string;
  value?: string;
  candidateId?: string;
  text?: string;
  decisionId?: string;
  approvalId?: string;
}): Promise<JourneyState | null> {
  return postJourney("/runner/journey/act", input);
}

export async function stopJourney(): Promise<JourneyState | null> {
  setSnapshot({
    journey: null,
    surface: null,
    availableActions: computeAvailableJourneyActions(null),
    loading: false,
    error: "",
  });
  return postJourney("/runner/journey/stop", {});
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
    const payload = (await res.json().catch(() => ({}))) as {
      journey?: JourneyState;
      surface?: Surface | null;
    };
    if (res.ok && payload.journey) {
      setSnapshot({
        journey: payload.journey,
        availableActions: payload.journey.availableActions ?? computeAvailableJourneyActions(payload.journey),
        surface: payload.surface !== undefined ? payload.surface : snapshot.surface,
        loading: isWorking(payload.journey),
        error: payload.journey.error ?? "",
        revisionTick: snapshot.revisionTick + 1,
      });
    }
  } catch {
    // ignore network failure when runner is offline
  }
}

export async function fetchJourneyArtifact(name: string): Promise<string | null> {
  try {
    const res = await fetch(`/runner/journey/artifacts/${encodeURIComponent(name)}`);
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

export function resetJourneyClientForTest() {
  snapshot = {
    journey: null,
    surface: null,
    availableActions: computeAvailableJourneyActions(null),
    loading: false,
    error: "",
    revisionTick: 0,
  };
  notify();
}
