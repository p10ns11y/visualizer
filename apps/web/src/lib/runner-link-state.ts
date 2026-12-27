/**
 * Whether a local ACP harness is connected, as the prompt dock sees it. Pure, so the Liturgy PBT
 * layer can sample it without React.
 */
export type RunnerLink = {
  connected: boolean;
  label: string;
  /** The connected harness is working on a prompt, so the dock offers Stop. */
  working: boolean;
  /** A connected session ended without Disconnect. The dock keeps free text and asks to connect again. */
  ended: boolean;
};

export type RunnerLinkInput = Partial<RunnerLink> & { connected: boolean; label: string };

export const RUNNER_LINK_OFF: RunnerLink = { connected: false, label: "", working: false, ended: false };

/**
 * The next link value. An ended session is sticky (INV-021): a panel that mounts again starts with
 * no session and an unknown runner, and its first "not connected" must not turn dock text back into
 * board notes. Only a new connection clears it.
 */
export function nextRunnerLink(current: RunnerLink, input: RunnerLinkInput): RunnerLink {
  if (input.connected) return { connected: true, label: input.label, working: Boolean(input.working), ended: false };
  if (input.ended) return { connected: false, label: input.label || current.label, working: false, ended: true };
  return current.ended ? current : RUNNER_LINK_OFF;
}
