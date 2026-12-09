import type { FlowStage } from "../flow/schema.js";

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

export type Theme = "light" | "dark";

type Pair = Readonly<Record<Theme, string>>;

export type GemTone = { mid: string; light: string; glow: string };

export type Gem = GemTone & {
  id: GemId;
  name: string;
  meaning: string;
  where: string;
  dark: GemTone;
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
    dark: { mid: "#7094C8", light: "#223043", glow: "rgba(112, 148, 200, 0.26)" },
  },
  emerald: {
    id: "emerald",
    name: "Emerald",
    meaning: "Stage: editing",
    where: "Stage pip while editing",
    mid: "#2A6840",
    light: "#C9E3D3",
    glow: "rgba(42, 104, 64, 0.32)",
    dark: { mid: "#65AA7B", light: "#1C3624", glow: "rgba(101, 170, 123, 0.26)" },
  },
  amethyst: {
    id: "amethyst",
    name: "Amethyst",
    meaning: "Stage: choosing tools",
    where: "Stage pip while choosing tools",
    mid: "#6A4A78",
    light: "#DACDDF",
    glow: "rgba(106, 74, 120, 0.32)",
    dark: { mid: "#A985B9", light: "#37293E", glow: "rgba(169, 133, 185, 0.26)" },
  },
  topaz: {
    id: "topaz",
    name: "Topaz",
    meaning: "Stage: building",
    where: "Stage pip while building",
    mid: "#8F5A22",
    light: "#E7D7C6",
    glow: "rgba(143, 90, 34, 0.32)",
    dark: { mid: "#C78E56", light: "#3F2A16", glow: "rgba(199, 142, 86, 0.26)" },
  },
  pearl: {
    id: "pearl",
    name: "Pearl",
    meaning: "Stage: done",
    where: "Stage pip when done",
    mid: "#7E756A",
    light: "#E4DCCF",
    glow: "rgba(126, 117, 106, 0.32)",
    dark: { mid: "#A79D90", light: "#342E26", glow: "rgba(167, 157, 144, 0.26)" },
  },
  garnet: {
    id: "garnet",
    name: "Garnet",
    meaning: "Actor: you",
    where: "Log mark for you",
    mid: "#6E3336",
    light: "#E2CBCC",
    glow: "rgba(110, 51, 54, 0.32)",
    dark: { mid: "#BC7173", light: "#412727", glow: "rgba(188, 113, 115, 0.26)" },
  },
  aquamarine: {
    id: "aquamarine",
    name: "Aquamarine",
    meaning: "Actor: agent",
    where: "Log mark for the agent",
    mid: "#1E6A72",
    light: "#C6E3E6",
    glow: "rgba(30, 106, 114, 0.32)",
    dark: { mid: "#56A7B0", light: "#103539", glow: "rgba(86, 167, 176, 0.26)" },
  },
  peridot: {
    id: "peridot",
    name: "Peridot",
    meaning: "Open decision",
    where: "Gap card border",
    mid: "#5F702C",
    light: "#DDE3C9",
    glow: "rgba(95, 112, 44, 0.32)",
    dark: { mid: "#94A860", light: "#2B3318", glow: "rgba(148, 168, 96, 0.26)" },
  },
  citrine: {
    id: "citrine",
    name: "Citrine",
    meaning: "First answer",
    where: "First answer, kept off type",
    mid: "#8F7A18",
    light: "#E9E2C4",
    glow: "rgba(143, 122, 24, 0.32)",
    dark: { mid: "#BCA753", light: "#362F10", glow: "rgba(188, 167, 83, 0.26)" },
  },
  ruby: {
    id: "ruby",
    name: "Ruby",
    meaning: "Stop and error",
    where: "Stop and error",
    mid: "#9A3A48",
    light: "#E4C9CD",
    glow: "rgba(154, 58, 72, 0.32)",
    dark: { mid: "#D06D78", light: "#432528", glow: "rgba(208, 109, 120, 0.26)" },
  },
  onyx: {
    id: "onyx",
    name: "Onyx",
    meaning: "Paused",
    where: "Paused frame",
    mid: "#3A3530",
    light: "#D6D3CE",
    glow: "rgba(58, 53, 48, 0.32)",
    dark: { mid: "#7F7973", light: "#332E2A", glow: "rgba(127, 121, 115, 0.26)" },
  },
  "rose-quartz": {
    id: "rose-quartz",
    name: "Rose quartz",
    meaning: "Template change",
    where: "Template change",
    mid: "#9A606C",
    light: "#DFCDD1",
    glow: "rgba(154, 96, 108, 0.32)",
    dark: { mid: "#C78693", light: "#40272C", glow: "rgba(199, 134, 147, 0.26)" },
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
  reducedMs: 80,
} as const;

const colorPairs = {
  "--paper": { light: "#F3EDE4", dark: "#16120D" },
  "--card": { light: "#FFF9F0", dark: "#221D18" },
  "--surface-raised": { light: "#FFF9F0", dark: "#29241F" },
  "--inset": { light: "#F6F0E5", dark: "#1C1712" },
  "--tint": { light: "#E2EEE7", dark: "#172F2A" },
  "--tint-strong": { light: "#CFE3DA", dark: "#1A3832" },
  "--teal": { light: "#0F5C50", dark: "#55AA9A" },
  "--teal-hover": { light: "#0B4A40", dark: "#64BEAD" },
  "--line-ui": { light: "#5E8782", dark: "#658E89" },
  "--teal-line": { light: "#A4C3C0", dark: "#335450" },
  "--warm-line": { light: "#E3D9C9", dark: "#322D26" },
  "--ink": { light: "#1F1B16", dark: "#F1ECE4" },
  "--muted": { light: "#5E574C", dark: "#BBB3A6" },
  "--disabled": { light: "#8A8376", dark: "#7A736A" },
  "--on-teal": { light: "#FFF9F0", dark: "#081613" },
  "--scrim": { light: "rgba(31, 27, 22, 0.18)", dark: "rgba(6, 4, 2, 0.6)" },
  "--shadow-tone-1": { light: "rgba(74, 58, 34, 0.06)", dark: "rgba(0, 0, 0, 0.3)" },
  "--shadow-tone-soft": { light: "rgba(74, 58, 34, 0.07)", dark: "rgba(0, 0, 0, 0.3)" },
  "--shadow-highlight": { light: "#ffffff", dark: "rgba(255, 255, 255, 0.04)" },
} as const satisfies Record<string, Pair>;

function gemPairs(id: GemId, drop: readonly string[] = []): Record<string, Pair> {
  const gem = gems[id];
  const pairs: Record<string, Pair> = {
    [`--gem-${id}`]: { light: gem.mid, dark: gem.dark.mid },
    [`--gem-${id}-light`]: { light: gem.light, dark: gem.dark.light },
    [`--gem-${id}-glow`]: { light: gem.glow, dark: gem.dark.glow },
  };
  for (const name of drop) delete pairs[name];
  return pairs;
}

const gemOnlyPairs: Record<string, Pair> = {
  ...gemPairs("sapphire"),
  ...gemPairs("emerald"),
  ...gemPairs("amethyst"),
  ...gemPairs("topaz"),
  ...gemPairs("pearl"),
  ...gemPairs("garnet", ["--gem-garnet-light"]),
  ...gemPairs("aquamarine"),
  ...gemPairs("peridot"),
  ...gemPairs("citrine"),
  ...gemPairs("ruby"),
  ...gemPairs("onyx"),
  ...gemPairs("rose-quartz", ["--gem-rose-quartz"]),
};

const themePairs: Record<string, Pair> = { ...colorPairs, ...gemOnlyPairs };

export const stageGem = {
  asking: "sapphire",
  editing: "emerald",
  choosingTools: "amethyst",
  building: "topaz",
  done: "pearl",
} as const satisfies Record<FlowStage, GemId>;

type Tone = "mid" | "light" | "glow";

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

const roles: readonly (readonly [role: string, gem: GemId, tones: readonly Tone[]])[] = [
  ...Object.entries(stageGem).map(([stage, gem]) => [`stage-${kebab(stage)}`, gem, ["mid", "light", "glow"]] as const),
  ["actor-agent", "aquamarine", ["mid", "light"]],
  ["moment-open-decision", "peridot", ["mid", "light", "glow"]],
  ["moment-first-answer", "citrine", ["light", "glow"]],
  ["moment-template-change", "rose-quartz", ["light", "glow"]],
  ["moment-paused", "onyx", ["mid", "light"]],
];

const roleTokens: Record<string, string> = Object.fromEntries(
  roles.flatMap(([role, gem, tones]) =>
    tones.map((tone) => [`--${role}-${tone}`, `var(--gem-${gem}${tone === "mid" ? "" : `-${tone}`})`]),
  ),
);

function side(theme: Theme): Record<string, string> {
  return Object.fromEntries(Object.entries(themePairs).map(([name, pair]) => [name, pair[theme]]));
}

export const themes = { light: side("light"), dark: side("dark") } as const;

function lightColors<T extends Record<string, Pair>>(pairs: T): { [K in keyof T]: T[K]["light"] } {
  return Object.fromEntries(Object.entries(pairs).map(([name, pair]) => [name, pair.light])) as {
    [K in keyof T]: T[K]["light"];
  };
}

export const cssTokens = {
  ...lightColors(colorPairs),
  ...lightColors(gemOnlyPairs),
  ...roleTokens,
  "--font-display": '"Newsreader", Georgia, serif',
  "--font-ui": '"Inter", ui-sans-serif, system-ui, sans-serif',
  "--font-mono": '"JetBrains Mono", ui-monospace, monospace',
  "--size-display": "1.5rem",
  "--size-display-narrow": "1.375rem",
  "--size-question": "1rem",
  "--size-ui": "0.9375rem",
  "--size-ui-min": "0.8125rem",
  "--size-mono-min": "0.65625rem",
  "--size-micro": "0.656rem",
  "--weight-regular": "400",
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
  "--shadow-soft": "0 10px 30px var(--shadow-tone-soft), inset 0 1px 0 var(--shadow-highlight)",
  "--shadow-bar": "0 -8px 24px var(--shadow-tone-1)",
  "--ease-out": "cubic-bezier(0.16, 1, 0.3, 1)",
  "--ease-settle": "linear(0, 0.42 12%, 0.86 28%, 1.04 44%, 0.99 60%, 1)",
  "--dur-press": "120ms",
  "--dur-move": "220ms",
  "--dur-morph": "280ms",
  "--dur-stage": "240ms",
  "--dur-reduce": "80ms",
  "--burst-duration": "600ms",
} as const;

export const cssTokenNames = Object.keys(cssTokens);

const plainTokens = Object.entries(cssTokens).filter(([name]) => !(name in themePairs));

function rule(selector: string, lines: readonly string[], depth = 0): string {
  const pad = "  ".repeat(depth);
  return [`${pad}${selector} {`, ...lines.map((line) => `${pad}  ${line}`), `${pad}}`].join("\n");
}

export function tokenCss(): string {
  const pairs = Object.entries(themePairs);
  const paired = pairs.map(([name, pair]) => `${name}: light-dark(${pair.light}, ${pair.dark});`);
  const plain = plainTokens.map(([name, value]) => `${name}: ${value};`);
  const fallback = (theme: Theme) => pairs.map(([name, pair]) => `${name}: ${pair[theme]};`);
  const support = [
    "@supports not (color: light-dark(white, black)) {",
    rule(":root", fallback("light"), 1),
    "",
    rule(':root[data-theme="dark"]', fallback("dark"), 1),
    "}",
  ].join("\n");
  return `${[rule(":root", ["color-scheme: light;", ...paired, ...plain]), rule(':root[data-theme="dark"]', ["color-scheme: dark;"]), support].join("\n\n")}\n`;
}
