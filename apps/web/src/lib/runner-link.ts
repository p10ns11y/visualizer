import { useSyncExternalStore } from "react";
import { RUNNER_LINK_OFF, nextRunnerLink, type RunnerLink, type RunnerLinkInput } from "./runner-link-state";

export type { RunnerLink } from "./runner-link-state";

/**
 * The link is shared between the Local agent panel (which owns the connection) and the prompt dock
 * (which routes free text to it). The panel can unmount while the runner keeps the session, so the
 * last published value stays until the panel or a failed prompt replaces it.
 */
let current: RunnerLink = RUNNER_LINK_OFF;
const listeners = new Set<() => void>();

export function publishRunnerLink(input: RunnerLinkInput): void {
  const next = nextRunnerLink(current, input);
  if (
    next.connected === current.connected &&
    next.label === current.label &&
    next.working === current.working &&
    next.ended === current.ended
  )
    return;
  current = next;
  for (const listener of listeners) listener();
}

export function getRunnerLink(): RunnerLink {
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useRunnerLink(): RunnerLink {
  return useSyncExternalStore(subscribe, getRunnerLink, getRunnerLink);
}

const revealListeners = new Set<() => void>();

/** Asks whichever view hosts the Local agent panel to show it, so a dock prompt's reply is on screen. */
export function revealAgent(): void {
  for (const listener of revealListeners) listener();
}

export function onAgentReveal(listener: () => void): () => void {
  revealListeners.add(listener);
  return () => revealListeners.delete(listener);
}

/** Drops every link value, including an ended session. Tests reset with it between cases. */
export function forgetRunnerLink(): void {
  if (current === RUNNER_LINK_OFF) return;
  current = RUNNER_LINK_OFF;
  for (const listener of listeners) listener();
}
