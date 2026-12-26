export type HarnessReach = "live" | "installed" | "signed-out" | "missing";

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
  missing: 3,
};

export function spawnPreview(command: string): string {
  return `Starting ${command}`;
}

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
    reason: "Installed. It does not say whether you are signed in until it runs.",
    spawn: FALLBACK_SPAWN[key],
  };
}

export function spawnForChoice(key: ConnectKey, card: ConnectCard | undefined): string {
  return card?.spawn?.trim() || FALLBACK_SPAWN[key];
}

export function canConnect(card: ConnectCard | undefined): boolean {
  return Boolean(card && (card.reach === "live" || card.reach === "installed"));
}
