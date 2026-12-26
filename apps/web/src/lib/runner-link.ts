import { useSyncExternalStore } from "react";

/**
 * Whether a local ACP harness is connected, shared between the Local agent panel (which owns the
 * connection) and the prompt dock (which routes free text to it). The panel can unmount while the
 * runner keeps the session, so the last published value stays until the panel or a failed prompt
 * replaces it.
 */
export type RunnerLink = { connected: boolean; label: string };

const OFF: RunnerLink = { connected: false, label: "" };
let current: RunnerLink = OFF;
const listeners = new Set<() => void>();

export function publishRunnerLink(next: RunnerLink): void {
  if (next.connected === current.connected && next.label === current.label) return;
  current = next.connected ? next : OFF;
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
