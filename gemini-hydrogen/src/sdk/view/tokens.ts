export const gemIds = [
  'sapphire',
  'emerald',
  'amethyst',
  'topaz',
  'pearl',
  'garnet',
  'aquamarine',
  'peridot',
  'citrine',
  'ruby',
  'onyx',
  'rose-quartz',
] as const;

export type GemId = (typeof gemIds)[number];
export type Theme = 'light' | 'dark';
export type ThemePreference = 'system' | 'light' | 'dark';

type Pair = Readonly<Record<Theme, string>>;

export type GemTone = {
  mid: string;
  light: string;
  glow: string;
};

export type Gem = GemTone & {
  id: GemId;
  name: string;
  meaning: string;
  where: string;
  dark: GemTone;
};

export const gems: Record<GemId, Gem> = {
  sapphire: {
    id: 'sapphire',
    name: 'Sapphire',
    meaning: 'Asking / active question',
    where: 'Focused question accent pip',
    mid: '#3A5680',
    light: '#CAD4E2',
    glow: 'rgba(58, 86, 128, 0.32)',
    dark: { mid: '#7094C8', light: '#223043', glow: 'rgba(112, 148, 200, 0.26)' },
  },
  emerald: {
    id: 'emerald',
    name: 'Emerald',
    meaning: 'Settled decision / editing',
    where: 'Settled card wash & check pip',
    mid: '#2A6840',
    light: '#C9E3D3',
    glow: 'rgba(42, 104, 64, 0.32)',
    dark: { mid: '#65AA7B', light: '#1C3624', glow: 'rgba(101, 170, 123, 0.26)' },
  },
  amethyst: {
    id: 'amethyst',
    name: 'Amethyst',
    meaning: 'System sheet & connectors',
    where: 'System node badge wash',
    mid: '#6A4A78',
    light: '#DACDDF',
    glow: 'rgba(106, 74, 120, 0.32)',
    dark: { mid: '#A985B9', light: '#37293E', glow: 'rgba(169, 133, 185, 0.26)' },
  },
  topaz: {
    id: 'topaz',
    name: 'Topaz',
    meaning: 'ACP harness activity',
    where: 'Harness sending / progress wash',
    mid: '#8F5A22',
    light: '#E7D7C6',
    glow: 'rgba(143, 90, 34, 0.32)',
    dark: { mid: '#C78E56', light: '#3F2A16', glow: 'rgba(199, 142, 86, 0.26)' },
  },
  pearl: {
    id: 'pearl',
    name: 'Pearl',
    meaning: 'Done / handoff ready',
    where: 'Handoff state wash',
    mid: '#7E756A',
    light: '#E4DCCF',
    glow: 'rgba(126, 117, 106, 0.32)',
    dark: { mid: '#A79D90', light: '#342E26', glow: 'rgba(167, 157, 144, 0.26)' },
  },
  garnet: {
    id: 'garnet',
    name: 'Garnet',
    meaning: 'Actor: human',
    where: 'Human decision border & pip',
    mid: '#6E3336',
    light: '#E2CBCC',
    glow: 'rgba(110, 51, 54, 0.32)',
    dark: { mid: '#BC7173', light: '#412727', glow: 'rgba(188, 113, 115, 0.26)' },
  },
  aquamarine: {
    id: 'aquamarine',
    name: 'Aquamarine',
    meaning: 'Actor: agent / A2UI',
    where: 'Agent suggestion border & wash',
    mid: '#1E6A72',
    light: '#C6E3E6',
    glow: 'rgba(30, 106, 114, 0.32)',
    dark: { mid: '#56A7B0', light: '#103539', glow: 'rgba(86, 167, 176, 0.26)' },
  },
  peridot: {
    id: 'peridot',
    name: 'Peridot',
    meaning: 'Open gap decision',
    where: 'Open gap card border & wash',
    mid: '#5F702C',
    light: '#DDE3C9',
    glow: 'rgba(95, 112, 44, 0.32)',
    dark: { mid: '#94A860', light: '#2B3318', glow: 'rgba(148, 168, 96, 0.26)' },
  },
  citrine: {
    id: 'citrine',
    name: 'Citrine',
    meaning: 'Drafting / first answer signal',
    where: 'Canvas highlight halo (never behind type)',
    mid: '#8F7A18',
    light: '#E9E2C4',
    glow: 'rgba(143, 122, 24, 0.32)',
    dark: { mid: '#BCA753', light: '#362F10', glow: 'rgba(188, 167, 83, 0.26)' },
  },
  ruby: {
    id: 'ruby',
    name: 'Ruby',
    meaning: 'Validation error / rejected',
    where: 'Inline error border & wash',
    mid: '#9A3A48',
    light: '#E4C9CD',
    glow: 'rgba(154, 58, 72, 0.32)',
    dark: { mid: '#D06D78', light: '#432528', glow: 'rgba(208, 109, 120, 0.26)' },
  },
  onyx: {
    id: 'onyx',
    name: 'Onyx',
    meaning: 'Neutral / disconnected',
    where: 'Paused or offline pip',
    mid: '#3A3530',
    light: '#D6D3CE',
    glow: 'rgba(58, 53, 48, 0.32)',
    dark: { mid: '#7F7973', light: '#332E2A', glow: 'rgba(127, 121, 115, 0.26)' },
  },
  'rose-quartz': {
    id: 'rose-quartz',
    name: 'Rose quartz',
    meaning: 'Template / wireframe seed',
    where: 'Seeded sheet halo',
    mid: '#9A606C',
    light: '#DFCDD1',
    glow: 'rgba(154, 96, 108, 0.32)',
    dark: { mid: '#C78693', light: '#40272C', glow: 'rgba(199, 134, 147, 0.26)' },
  },
};

export const colorPairs = {
  '--paper': { light: '#F3EDE4', dark: '#16120D' },
  '--card': { light: '#FFF9F0', dark: '#221D18' },
  '--surface-raised': { light: '#FFFDF9', dark: '#29241F' },
  '--inset': { light: '#F6F0E5', dark: '#1C1712' },
  '--tint': { light: '#E2EEE7', dark: '#172F2A' },
  '--tint-strong': { light: '#CEE2D7', dark: '#1D3E37' },
  '--teal': { light: '#0F5C50', dark: '#55AA9A' },
  '--teal-hover': { light: '#0B4A40', dark: '#64BEAD' },
  '--on-teal': { light: '#FFF9F0', dark: '#081613' },
  '--line-ui': { light: '#5E8782', dark: '#658E89' },
  '--teal-line': { light: '#A4C3C0', dark: '#335450' },
  '--warm-line': { light: '#E3D9C9', dark: '#322D26' },
  '--ink': { light: '#1F1B16', dark: '#F1ECE4' },
  '--muted': { light: '#5E574C', dark: '#BBB3A6' },
  '--disabled': { light: '#8A8376', dark: '#7A736A' },
  '--scrim': { light: 'rgba(31, 27, 22, 0.18)', dark: 'rgba(6, 4, 2, 0.6)' },
  '--shadow-tone-1': { light: 'rgba(74, 58, 34, 0.06)', dark: 'rgba(0, 0, 0, 0.3)' },
  '--shadow-tone-soft': { light: 'rgba(74, 58, 34, 0.07)', dark: 'rgba(0, 0, 0, 0.3)' },
  '--shadow-highlight': { light: '#ffffff', dark: 'rgba(255, 255, 255, 0.04)' },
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
  ...gemPairs('sapphire'),
  ...gemPairs('emerald'),
  ...gemPairs('amethyst'),
  ...gemPairs('topaz'),
  ...gemPairs('pearl'),
  ...gemPairs('garnet', ['--gem-garnet-light']),
  ...gemPairs('aquamarine'),
  ...gemPairs('peridot'),
  ...gemPairs('citrine'),
  ...gemPairs('ruby'),
  ...gemPairs('onyx'),
  ...gemPairs('rose-quartz', ['--gem-rose-quartz']),
};

export const themePairs: Record<string, Pair> = { ...colorPairs, ...gemOnlyPairs };

function side(theme: Theme): Record<string, string> {
  return Object.fromEntries(Object.entries(themePairs).map(([name, pair]) => [name, pair[theme]]));
}

export const themes = {
  light: side('light'),
  dark: side('dark'),
} as const;

export const layoutTokens = {
  canvasRatio: 0.62,
  sidebarRatio: 0.38,
  sidebarMinPx: 320,
  sidebarMaxPx: 560,
  narrowBreakpointPx: 720,
  motionPressMs: 120,
  motionMoveMs: 220,
  motionMorphMs: 280,
  motionStageMs: 240,
  motionReduceMs: 80,
} as const;

/** Contrast math helpers for AC-12 / AC-13 verification */
function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4),
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}
