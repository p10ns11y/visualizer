export const gemIds = [
  "sapphire",
  "emerald",
  "amethyst",
  "topaz",
  "pearl",
  "garnet",
  "aquamarine",
  "peridot",
  "citrine",
  "ruby",
  "onyx",
  "rose-quartz",
] as const;

export type GemId = (typeof gemIds)[number];

export type Gem = {
  id: GemId;
  name: string;
  meaning: string;
  where: string;
  mid: string;
  light: string;
  glow: string;
};

export const gems = {
  sapphire: {
    id: "sapphire",
    name: "Sapphire",
    meaning: "Stage: asking",
    where: "Stage pip while asking",
    mid: "#3A5680",
    light: "#CAD4E2",
    glow: "rgba(58, 86, 128, 0.32)",
  },
  emerald: {
    id: "emerald",
    name: "Emerald",
    meaning: "Stage: editing",
    where: "Stage pip while editing",
    mid: "#2A6840",
    light: "#C9E3D3",
    glow: "rgba(42, 104, 64, 0.32)",
  },
  amethyst: {
    id: "amethyst",
    name: "Amethyst",
    meaning: "Stage: choosing tools",
    where: "Stage pip while choosing tools",
    mid: "#6A4A78",
    light: "#DACDDF",
    glow: "rgba(106, 74, 120, 0.32)",
  },
  topaz: {
    id: "topaz",
    name: "Topaz",
    meaning: "Stage: building",
    where: "Stage pip while building",
    mid: "#8F5A22",
    light: "#E7D7C6",
    glow: "rgba(143, 90, 34, 0.32)",
  },
  pearl: {
    id: "pearl",
    name: "Pearl",
    meaning: "Stage: done",
    where: "Stage pip when done",
    mid: "#7E756A",
    light: "#E4DCCF",
    glow: "rgba(126, 117, 106, 0.32)",
  },
  garnet: {
    id: "garnet",
    name: "Garnet",
    meaning: "Actor: you",
    where: "Log mark for you",
    mid: "#6E3336",
    light: "#E2CBCC",
    glow: "rgba(110, 51, 54, 0.32)",
  },
  aquamarine: {
    id: "aquamarine",
    name: "Aquamarine",
    meaning: "Actor: agent",
    where: "Log mark for the agent",
    mid: "#1E6A72",
    light: "#C6E3E6",
    glow: "rgba(30, 106, 114, 0.32)",
  },
  peridot: {
    id: "peridot",
    name: "Peridot",
    meaning: "Open decision",
    where: "Gap card border",
    mid: "#5F702C",
    light: "#DDE3C9",
    glow: "rgba(95, 112, 44, 0.32)",
  },
  citrine: {
    id: "citrine",
    name: "Citrine",
    meaning: "First answer",
    where: "First answer, kept off type",
    mid: "#8F7A18",
    light: "#E9E2C4",
    glow: "rgba(143, 122, 24, 0.32)",
  },
  ruby: {
    id: "ruby",
    name: "Ruby",
    meaning: "Stop and error",
    where: "Stop and error",
    mid: "#9A3A48",
    light: "#E4C9CD",
    glow: "rgba(154, 58, 72, 0.32)",
  },
  onyx: {
    id: "onyx",
    name: "Onyx",
    meaning: "Paused",
    where: "Paused frame",
    mid: "#3A3530",
    light: "#D6D3CE",
    glow: "rgba(58, 53, 48, 0.32)",
  },
  "rose-quartz": {
    id: "rose-quartz",
    name: "Rose quartz",
    meaning: "Template change",
    where: "Template change",
    mid: "#9A606C",
    light: "#DFCDD1",
    glow: "rgba(154, 96, 108, 0.32)",
  },
} as const satisfies Record<GemId, Gem>;

export const gemGroups = [
  {
    id: "stages",
    label: "Stages",
    ids: ["sapphire", "emerald", "amethyst", "topaz", "pearl"],
  },
  {
    id: "actors",
    label: "Actors",
    ids: ["garnet", "aquamarine"],
  },
  {
    id: "moments",
    label: "Moments and states",
    ids: ["peridot", "citrine", "ruby", "onyx", "rose-quartz"],
  },
] as const satisfies readonly { id: string; label: string; ids: readonly GemId[] }[];

const burstCount = {
  firstAnswer: 3,
  lastGapClosed: 5,
  done: 4,
  agentTouch: 1,
} as const;

const burstSize = {
  firstAnswer: [20, 14, 10],
  lastGapClosed: [34, 26, 22, 22, 18],
  done: [28, 20, 16, 12],
  agentTouch: [10],
} as const;

export const burstTokens = {
  count: burstCount,
  sizePx: burstSize,
  durationMs: 600,
  agentDurationMs: 500,
  staggerMs: 40,
  reducedMs: 400,
} as const;

function pxList(values: readonly number[]): string {
  return values.map((value) => `${value}px`).join(" ");
}

function gemVars(id: GemId): Record<string, string> {
  const gem = gems[id];
  return {
    [`--gem-${id}`]: gem.mid,
    [`--gem-${id}-light`]: gem.light,
    [`--gem-${id}-glow`]: gem.glow,
  };
}

export const cssTokens = {
  "--paper": "#F3EDE4",
  "--card": "#FFF9F0",
  "--inset": "#F6F0E5",
  "--tint": "#E2EEE7",
  "--tint-strong": "#CFE3DA",
  "--teal": "#0F5C50",
  "--teal-hover": "#0B4A40",
  "--line-ui": "#5E8782",
  "--teal-line": "#A4C3C0",
  "--warm-line": "#E3D9C9",
  "--ink": "#1F1B16",
  "--muted": "#5E574C",
  "--disabled": "#8A8376",
  "--danger": "#A33A2E",
  "--on-teal": "#FFF9F0",
  "--scrim": "rgba(31, 27, 22, 0.18)",
  ...gemVars("sapphire"),
  ...gemVars("emerald"),
  ...gemVars("amethyst"),
  ...gemVars("topaz"),
  ...gemVars("pearl"),
  ...gemVars("garnet"),
  ...gemVars("aquamarine"),
  ...gemVars("peridot"),
  ...gemVars("citrine"),
  ...gemVars("ruby"),
  ...gemVars("onyx"),
  ...gemVars("rose-quartz"),
  "--font-display": '"Newsreader", Georgia, serif',
  "--font-question": '"Newsreader", Georgia, serif',
  "--font-ui": '"Inter", ui-sans-serif, system-ui, sans-serif',
  "--font-mono": '"JetBrains Mono", ui-monospace, monospace',
  "--size-display": "1.5rem",
  "--size-display-narrow": "1.375rem",
  "--size-question": "1rem",
  "--size-ui": "0.9375rem",
  "--size-ui-min": "0.8125rem",
  "--size-mono": "0.72rem",
  "--size-mono-min": "0.65625rem",
  "--size-micro": "0.656rem",
  "--tracking-micro": "0.14em",
  "--weight-regular": "400",
  "--weight-medium": "500",
  "--weight-semibold": "600",
  "--space-1": "4px",
  "--space-2": "8px",
  "--space-3": "12px",
  "--space-4": "16px",
  "--space-5": "20px",
  "--space-6": "24px",
  "--space-7": "32px",
  "--pad-wide": "24px",
  "--pad-narrow": "12px",
  "--r-chip": "999px",
  "--r-card": "16px",
  "--r-frame": "20px",
  "--shadow-soft": "0 10px 30px rgba(74, 58, 34, 0.07), inset 0 1px 0 #ffffff",
  "--shadow-bar": "0 -8px 24px rgba(74, 58, 34, 0.06)",
  "--ease-out": "cubic-bezier(0.16, 1, 0.3, 1)",
  "--ease-in": "cubic-bezier(0.3, 0, 0.7, 0.4)",
  "--ease-settle": "linear(0, 0.42 12%, 0.86 28%, 1.04 44%, 0.99 60%, 1)",
  "--dur-press": "120ms",
  "--dur-hover": "160ms",
  "--dur-move": "220ms",
  "--dur-morph": "280ms",
  "--dur-stage": "380ms",
  "--dur-reduce": "80ms",
  "--agent-pace": "1.25",
  "--agent-pace-cap": "320ms",
  "--burst-count-first-answer": String(burstCount.firstAnswer),
  "--burst-size-first-answer": pxList(burstSize.firstAnswer),
  "--burst-count-last-gap": String(burstCount.lastGapClosed),
  "--burst-size-last-gap": pxList(burstSize.lastGapClosed),
  "--burst-count-done": String(burstCount.done),
  "--burst-size-done": pxList(burstSize.done),
  "--burst-count-agent-touch": String(burstCount.agentTouch),
  "--burst-size-agent-touch": pxList(burstSize.agentTouch),
  "--burst-duration": "600ms",
  "--burst-duration-agent": "500ms",
  "--burst-stagger": "40ms",
  "--burst-duration-reduced": "400ms",
} as const;

export const cssTokenNames = Object.keys(cssTokens);

export function tokenCss(): string {
  const lines = Object.entries(cssTokens).map(([name, value]) => `  ${name}: ${value};`);
  return `:root {\n${lines.join("\n")}\n}\n`;
}
