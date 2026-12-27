import type { ConnectionState } from "./harnessConnectionMachine";

export type HarnessReach = "live" | "installed" | "signed-out" | "missing" | "elsewhere";

export type ConnectCard = {
  id: string;
  label: string;
  reach: HarnessReach;
  reason: string;
  spawn?: string;
};

export const CONNECT_CHOICES = [
  { key: "grok", label: "Grok", ids: ["grok-4-7", "grok-tui", "grok"] },
  { key: "claude-code", label: "Claude Code", ids: ["claude-mac-mini"] },
  { key: "claude-agent", label: "Claude Agent", ids: ["claude-agent", "claude"] },
  { key: "gemini", label: "Gemini", ids: ["gemini-4-neon", "gemini"] },
] as const;

export type ConnectKey = (typeof CONNECT_CHOICES)[number]["key"];

const FALLBACK_SPAWN: Record<ConnectKey, string> = {
  grok: "grok agent stdio",
  "claude-code": "npx -y @agentclientprotocol/claude-agent-acp@0.114.0",
  "claude-agent": "npx -y @agentclientprotocol/claude-agent-acp@0.114.0",
  gemini: "npx -y @google/gemini-cli@0.74.0 --acp",
};

const REACH_RANK: Record<HarnessReach, number> = {
  live: 0,
  installed: 1,
  "signed-out": 2,
  elsewhere: 3,
  missing: 4,
};

/** Short label beside each harness. It names the real blocker instead of folding it into Not installed. */
export function reachLabel(card: ConnectCard | undefined): string {
  switch (card?.reach) {
    case "live":
    case "installed":
      return "Installed";
    case "signed-out":
      return "Not signed in";
    case "elsewhere":
      return "Only on mac-mini";
    default:
      return "Not installed";
  }
}

export type ConnectCopy = {
  status: string;
  button: "Connect" | "Connecting…" | "Disconnect" | "Try again";
  action: "connect" | "disconnect" | "none";
};

/** Status line and primary button for each connection state. Both come from this one table. */
export function connectCopy(state: ConnectionState, label: string, error = "", ended = false): ConnectCopy {
  switch (state) {
    case "starting":
      return { status: `Connecting to ${label}.`, button: "Connecting…", action: "none" };
    case "connected":
      return {
        status: `Connected to ${label}. Write below to talk to it.`,
        button: "Disconnect",
        action: "disconnect",
      };
    case "failed":
      return { status: error || `${label} did not connect.`, button: "Try again", action: "connect" };
    default:
      return ended
        ? { status: `The ${label} session ended. Connect again to keep going.`, button: "Connect", action: "connect" }
        : { status: "Not connected.", button: "Connect", action: "connect" };
  }
}

export type CommandStage = "before" | "running" | "ended";

/** The eyebrow over the command line: what it is now, never a generic "spawn" label. */
export const COMMAND_LABEL: Record<CommandStage, string> = {
  before: "Command to run",
  running: "Running command",
  ended: "Last command",
};

export const COMMAND_HELPER = "Runs on this machine when you press Connect.";

export function choiceForAgent(agent: string | undefined): ConnectKey | undefined {
  if (!agent) return undefined;
  return CONNECT_CHOICES.find((choice) => (choice.ids as readonly string[]).includes(agent))?.key;
}

export function cardForChoice(
  key: ConnectKey,
  cards: readonly ConnectCard[],
  agents: readonly string[],
): ConnectCard | undefined {
  const choice = CONNECT_CHOICES.find((item) => item.key === key);
  if (!choice) return undefined;
  const matched = cards
    .filter((card) => (choice.ids as readonly string[]).includes(card.id))
    .sort((a, b) => REACH_RANK[a.reach] - REACH_RANK[b.reach]);
  if (matched[0]) return matched[0];
  const listed = choice.ids.find((id) => agents.includes(id));
  if (!listed) return undefined;
  return {
    id: listed,
    label: choice.label,
    reach: "installed",
    reason: "Installed. Connect starts the ACP handshake for this harness.",
    spawn: FALLBACK_SPAWN[key],
  };
}

/** The exact executable and flags Connect runs. Never a sentence, never a status line. */
export function spawnForChoice(key: ConnectKey, card: ConnectCard | undefined): string {
  return card?.spawn?.trim() || FALLBACK_SPAWN[key];
}

export function canConnect(card: ConnectCard | undefined): boolean {
  return Boolean(card && (card.reach === "live" || card.reach === "installed"));
}
