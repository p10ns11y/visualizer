import { useSyncExternalStore } from "react";

/**
 * Whether a local ACP harness is connected, shared between the Local agent panel (which owns the
 * connection) and the prompt dock (which routes free text to it). The panel can unmount while the
 * runner keeps the session, so the last published value stays until the panel or a failed prompt
 * replaces it.
 */
export type RunnerLink = {
  connected: boolean;
  label: string;
  /** The connected harness is working on a prompt, so the dock offers Stop. */
  working: boolean;
  /** A connected session ended without Disconnect. The dock keeps free text and asks to connect again. */
  ended: boolean;
};

const OFF: RunnerLink = { connected: false, label: "", working: false, ended: false };
let current: RunnerLink = OFF;
const listeners = new Set<() => void>();

export function publishRunnerLink(input: Partial<RunnerLink> & { connected: boolean; label: string }): void {
  const next: RunnerLink = input.connected
    ? { connected: true, label: input.label, working: Boolean(input.working), ended: false }
    : input.ended
      ? { connected: false, label: input.label, working: false, ended: true }
      : OFF;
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
