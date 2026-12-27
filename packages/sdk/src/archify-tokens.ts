export type ArchifyAppearance = "light" | "dark";

type TokenPreset =
  | "editorial"
  | "classic"
  | "signal-flow"
  | "blueprint"
  | "sketch"
  | "pastel"
  | "playbook"
  | "notebook";

type TokenRole = "frontend" | "backend" | "database" | "cloud" | "security" | "messagebus" | "external";

export type ArchifySvgTokens = {
  bg: string;
  mask: string;
  laneFill: string;
  laneStroke: string;
  arrow: string;
  arrowEmphasis: string;
  arrowSecurity: string;
  arrowDashed: string;
  foreground: string;
  mutedForeground: string;
  roles: Record<TokenRole, { fill: string; stroke: string; cardFill: string }>;
};

const HEX6_RE = /^#([0-9a-f]{6})$/i;
const HEX3_RE = /^#([0-9a-f]{3})$/i;
const HEX8_RE = /^#([0-9a-f]{8})$/i;
const RGB_RE = /^rgba?\(\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i;
const SRGB_RE = /^color\(\s*srgb\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/i;

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function toHex2(n: number): string {
  return clampByte(n).toString(16).padStart(2, "0");
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${toHex2(r)}${toHex2(g)}${toHex2(b)}`;
}

function parseHexRgb(hex: string): [number, number, number] {
  const m6 = HEX6_RE.exec(hex.trim());
  if (m6?.[1]) {
    const n = Number.parseInt(m6[1], 16);
    return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
  }
  const m3 = HEX3_RE.exec(hex.trim());
  if (m3?.[1]) {
    const [a, b, c] = m3[1];
    return [Number.parseInt(`${a}${a}`, 16), Number.parseInt(`${b}${b}`, 16), Number.parseInt(`${c}${c}`, 16)];
  }
  return [255, 255, 255];
}

function parseChannel(token: string): number {
  if (token.endsWith("%")) {
    return (Number.parseFloat(token.slice(0, -1)) / 100) * 255;
  }
  return Number.parseFloat(token);
}

function parseAlpha(token: string | undefined): number {
  if (!token) return 1;
  const raw = token.endsWith("%") ? Number.parseFloat(token.slice(0, -1)) / 100 : Number.parseFloat(token);
  if (!Number.isFinite(raw)) return 1;
  return Math.max(0, Math.min(1, raw));
}

function compositeOver(r: number, g: number, b: number, alpha: number, backdropHex: string): string {
  if (alpha >= 0.999) return rgbToHex(r, g, b);
  const [br, bg, bb] = parseHexRgb(backdropHex);
  return rgbToHex(r * alpha + br * (1 - alpha), g * alpha + bg * (1 - alpha), b * alpha + bb * (1 - alpha));
}

export function resolveCssColorToHex(raw: string, backdropHex: string, fallbackHex: string): string {
  const safeFallback = HEX6_RE.test(fallbackHex.trim())
    ? fallbackHex.trim().toLowerCase()
    : rgbToHex(...parseHexRgb(fallbackHex));
  const value = raw.trim();
  if (!value) {
    return safeFallback;
  }
  if (value.toLowerCase() === "transparent") {
    return rgbToHex(...parseHexRgb(backdropHex));
  }
  const m6 = HEX6_RE.exec(value);
  if (m6?.[1]) return `#${m6[1].toLowerCase()}`;
  const m3 = HEX3_RE.exec(value);
  if (m3?.[1]) {
    const [a, b, c] = m3[1].toLowerCase();
    return `#${a}${a}${b}${b}${c}${c}`;
  }
  const m8 = HEX8_RE.exec(value);
  if (m8?.[1]) {
    const hex = m8[1];
    const r = Number.parseInt(hex.slice(0, 2), 16);
    const g = Number.parseInt(hex.slice(2, 4), 16);
    const b = Number.parseInt(hex.slice(4, 6), 16);
    const a = Number.parseInt(hex.slice(6, 8), 16) / 255;
    return compositeOver(r, g, b, a, backdropHex);
  }
  const mRgb = RGB_RE.exec(value);
  if (mRgb?.[1] && mRgb[2] && mRgb[3]) {
    const r = parseChannel(mRgb[1]);
    const g = parseChannel(mRgb[2]);
    const b = parseChannel(mRgb[3]);
    const a = parseAlpha(mRgb[4]);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return compositeOver(r, g, b, a, backdropHex);
    }
  }
  const mSrgb = SRGB_RE.exec(value);
  if (mSrgb?.[1] && mSrgb[2] && mSrgb[3]) {
    const r = Number.parseFloat(mSrgb[1]) * 255;
    const g = Number.parseFloat(mSrgb[2]) * 255;
    const b = Number.parseFloat(mSrgb[3]) * 255;
    const a = parseAlpha(mSrgb[4]);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return compositeOver(r, g, b, a, backdropHex);
    }
  }
  return safeFallback;
}

const RAW_PALETTES: Record<TokenPreset, Record<ArchifyAppearance, ArchifySvgTokens>> = {
  editorial: {
    light: {
      bg: "#f2eee5",
      mask: "#fbf8f1",
      laneFill: "rgba(229, 221, 207, 0.42)",
      laneStroke: "#b8aa94",
      arrow: "#8a806f",
      arrowEmphasis: "#bb4c23",
      arrowSecurity: "#9e463f",
      arrowDashed: "#765d86",
      foreground: "#242018",
      mutedForeground: "#6f6658",
      roles: {
        frontend: {
          fill: "rgba(31, 117, 126, 0.09)",
          stroke: "#287e84",
          cardFill: "#eef1ea",
        },
        backend: {
          fill: "rgba(42, 119, 75, 0.09)",
          stroke: "#397b53",
          cardFill: "#eff0e8",
        },
        database: {
          fill: "rgba(105, 75, 130, 0.09)",
          stroke: "#765d86",
          cardFill: "#f4f0ec",
        },
        cloud: {
          fill: "rgba(157, 103, 31, 0.1)",
          stroke: "#9a671f",
          cardFill: "#f6f1e6",
        },
        security: {
          fill: "rgba(153, 58, 52, 0.09)",
          stroke: "#9e463f",
          cardFill: "#f6efe8",
        },
        messagebus: {
          fill: "rgba(182, 70, 27, 0.09)",
          stroke: "#ad4b25",
          cardFill: "#f6eee5",
        },
        external: {
          fill: "rgba(101, 91, 75, 0.09)",
          stroke: "#746b5e",
          cardFill: "#f3f0e8",
        },
      },
    },
    dark: {
      bg: "#181611",
      mask: "#231f18",
      laneFill: "rgba(52, 46, 35, 0.46)",
      laneStroke: "#726957",
      arrow: "#948978",
      arrowEmphasis: "#dd6b3d",
      arrowSecurity: "#df9085",
      arrowDashed: "#c0a4d0",
      foreground: "#f4eddf",
      mutedForeground: "#b9ae9b",
      roles: {
        frontend: {
          fill: "rgba(43, 133, 142, 0.16)",
          stroke: "#7fc6c7",
          cardFill: "rgba(43, 133, 142, 0.16)",
        },
        backend: {
          fill: "rgba(63, 132, 92, 0.16)",
          stroke: "#8fc29e",
          cardFill: "rgba(63, 132, 92, 0.16)",
        },
        database: {
          fill: "rgba(117, 91, 141, 0.17)",
          stroke: "#c0a4d0",
          cardFill: "rgba(117, 91, 141, 0.17)",
        },
        cloud: {
          fill: "rgba(170, 119, 49, 0.16)",
          stroke: "#d8ad68",
          cardFill: "rgba(170, 119, 49, 0.16)",
        },
        security: {
          fill: "rgba(157, 69, 65, 0.17)",
          stroke: "#df9085",
          cardFill: "rgba(157, 69, 65, 0.17)",
        },
        messagebus: {
          fill: "rgba(174, 79, 42, 0.16)",
          stroke: "#df946f",
          cardFill: "rgba(174, 79, 42, 0.16)",
        },
        external: {
          fill: "rgba(126, 115, 96, 0.18)",
          stroke: "#b8ad99",
          cardFill: "rgba(126, 115, 96, 0.18)",
        },
      },
    },
  },
  classic: {
    light: {
      bg: "#f4f5f7",
      mask: "#ffffff",
      laneFill: "rgba(248, 250, 252, 0.65)",
      laneStroke: "#cbd5e1",
      arrow: "#64748b",
      arrowEmphasis: "#059669",
      arrowSecurity: "#b43b57",
      arrowDashed: "#6d4fc2",
      foreground: "#111827",
      mutedForeground: "#5b6474",
      roles: {
        frontend: {
          fill: "rgba(34, 211, 238, 0.15)",
          stroke: "#0891b2",
          cardFill: "#f0f8fa",
        },
        backend: {
          fill: "rgba(52, 211, 153, 0.18)",
          stroke: "#059669",
          cardFill: "#f0f9f6",
        },
        database: {
          fill: "rgba(167, 139, 250, 0.2)",
          stroke: "#7c3aed",
          cardFill: "#f8f5fe",
        },
        cloud: {
          fill: "rgba(251, 191, 36, 0.18)",
          stroke: "#d97706",
          cardFill: "#fdf8f3",
        },
        security: {
          fill: "rgba(251, 113, 133, 0.15)",
          stroke: "#e11d48",
          cardFill: "#fef4f6",
        },
        messagebus: {
          fill: "rgba(251, 146, 60, 0.15)",
          stroke: "#ea580c",
          cardFill: "#fef5f0",
        },
        external: {
          fill: "rgba(148, 163, 184, 0.18)",
          stroke: "#64748b",
          cardFill: "#f6f7f8",
        },
      },
    },
    dark: {
      bg: "#020617",
      mask: "#0f172a",
      laneFill: "rgba(15, 23, 42, 0.22)",
      laneStroke: "#334155",
      arrow: "#94a3b8",
      arrowEmphasis: "#34d399",
      arrowSecurity: "#e28295",
      arrowDashed: "#9d8df1",
      foreground: "#f8fafc",
      mutedForeground: "#94a3b8",
      roles: {
        frontend: {
          fill: "rgba(8, 51, 68, 0.4)",
          stroke: "#22d3ee",
          cardFill: "rgba(8, 51, 68, 0.4)",
        },
        backend: {
          fill: "rgba(6, 78, 59, 0.4)",
          stroke: "#34d399",
          cardFill: "rgba(6, 78, 59, 0.4)",
        },
        database: {
          fill: "rgba(76, 29, 149, 0.4)",
          stroke: "#a78bfa",
          cardFill: "rgba(76, 29, 149, 0.4)",
        },
        cloud: {
          fill: "rgba(120, 53, 15, 0.3)",
          stroke: "#fbbf24",
          cardFill: "rgba(120, 53, 15, 0.3)",
        },
        security: {
          fill: "rgba(136, 19, 55, 0.4)",
          stroke: "#fb7185",
          cardFill: "rgba(136, 19, 55, 0.4)",
        },
        messagebus: {
          fill: "rgba(251, 146, 60, 0.3)",
          stroke: "#fb923c",
          cardFill: "rgba(251, 146, 60, 0.3)",
        },
        external: {
          fill: "rgba(30, 41, 59, 0.5)",
          stroke: "#94a3b8",
          cardFill: "rgba(30, 41, 59, 0.5)",
        },
      },
    },
  },
  "signal-flow": {
    light: {
      bg: "#f4f9fc",
      mask: "#ffffff",
      laneFill: "rgba(232, 243, 248, 0.62)",
      laneStroke: "#a9c5d5",
      arrow: "#7b97aa",
      arrowEmphasis: "#0d9488",
      arrowSecurity: "#c53a59",
      arrowDashed: "#7254c7",
      foreground: "#102638",
      mutedForeground: "#587287",
      roles: {
        frontend: {
          fill: "rgba(6, 182, 212, 0.09)",
          stroke: "#0789a1",
          cardFill: "#f0f8f9",
        },
        backend: {
          fill: "rgba(5, 150, 105, 0.09)",
          stroke: "#087f69",
          cardFill: "#f0f7f6",
        },
        database: {
          fill: "rgba(124, 58, 237, 0.09)",
          stroke: "#7254c7",
          cardFill: "#f8f6fc",
        },
        cloud: {
          fill: "rgba(217, 119, 6, 0.08)",
          stroke: "#b9670b",
          cardFill: "#fcf7f3",
        },
        security: {
          fill: "rgba(225, 29, 72, 0.08)",
          stroke: "#c53a59",
          cardFill: "#fcf5f7",
        },
        messagebus: {
          fill: "rgba(234, 88, 12, 0.08)",
          stroke: "#c65f27",
          cardFill: "#fcf5f2",
        },
        external: {
          fill: "rgba(100, 116, 139, 0.1)",
          stroke: "#607a8c",
          cardFill: "#f5f7f8",
        },
      },
    },
    dark: {
      bg: "#030711",
      mask: "#07101e",
      laneFill: "rgba(9, 22, 40, 0.5)",
      laneStroke: "#2c4564",
      arrow: "#7890ad",
      arrowEmphasis: "#2dd4bf",
      arrowSecurity: "#fda4af",
      arrowDashed: "#c4b5fd",
      foreground: "#f5fbff",
      mutedForeground: "#9eb0c7",
      roles: {
        frontend: {
          fill: "rgba(6, 182, 212, 0.14)",
          stroke: "#67e8f9",
          cardFill: "rgba(6, 182, 212, 0.14)",
        },
        backend: {
          fill: "rgba(16, 185, 129, 0.14)",
          stroke: "#5eead4",
          cardFill: "rgba(16, 185, 129, 0.14)",
        },
        database: {
          fill: "rgba(139, 92, 246, 0.16)",
          stroke: "#c4b5fd",
          cardFill: "rgba(139, 92, 246, 0.16)",
        },
        cloud: {
          fill: "rgba(245, 158, 11, 0.13)",
          stroke: "#fcd34d",
          cardFill: "rgba(245, 158, 11, 0.13)",
        },
        security: {
          fill: "rgba(244, 63, 94, 0.13)",
          stroke: "#fda4af",
          cardFill: "rgba(244, 63, 94, 0.13)",
        },
        messagebus: {
          fill: "rgba(249, 115, 22, 0.13)",
          stroke: "#fdba74",
          cardFill: "rgba(249, 115, 22, 0.13)",
        },
        external: {
          fill: "rgba(71, 85, 105, 0.24)",
          stroke: "#a5b4c7",
          cardFill: "rgba(71, 85, 105, 0.24)",
        },
      },
    },
  },
  blueprint: {
    light: {
      bg: "#edf7fa",
      mask: "#f9fdff",
      laneFill: "rgba(210, 232, 240, 0.42)",
      laneStroke: "#83b2c4",
      arrow: "#6d93a5",
      arrowEmphasis: "#087f69",
      arrowSecurity: "#b32f50",
      arrowDashed: "#6757a8",
      foreground: "#123344",
      mutedForeground: "#4e7486",
      roles: {
        frontend: {
          fill: "rgba(8, 145, 178, 0.08)",
          stroke: "#087f9c",
          cardFill: "#ebf5f9",
        },
        backend: {
          fill: "rgba(5, 128, 101, 0.08)",
          stroke: "#08755f",
          cardFill: "#ebf5f5",
        },
        database: {
          fill: "rgba(100, 75, 180, 0.08)",
          stroke: "#6757a8",
          cardFill: "#f2f5fb",
        },
        cloud: {
          fill: "rgba(181, 120, 15, 0.08)",
          stroke: "#a86609",
          cardFill: "#f5f5f3",
        },
        security: {
          fill: "rgba(190, 48, 80, 0.07)",
          stroke: "#b32f50",
          cardFill: "#f5f3f6",
        },
        messagebus: {
          fill: "rgba(196, 81, 22, 0.07)",
          stroke: "#b65120",
          cardFill: "#f5f3f2",
        },
        external: {
          fill: "rgba(79, 112, 128, 0.08)",
          stroke: "#506f7e",
          cardFill: "#eff4f7",
        },
      },
    },
    dark: {
      bg: "#06131f",
      mask: "#0a2031",
      laneFill: "rgba(10, 43, 66, 0.36)",
      laneStroke: "#34799a",
      arrow: "#78a3b7",
      arrowEmphasis: "#64dfc1",
      arrowSecurity: "#ff8da1",
      arrowDashed: "#b4a8ff",
      foreground: "#e3f6ff",
      mutedForeground: "#91b8ca",
      roles: {
        frontend: {
          fill: "rgba(26, 157, 193, 0.14)",
          stroke: "#66d9ef",
          cardFill: "rgba(26, 157, 193, 0.14)",
        },
        backend: {
          fill: "rgba(31, 155, 124, 0.13)",
          stroke: "#69dfbd",
          cardFill: "rgba(31, 155, 124, 0.13)",
        },
        database: {
          fill: "rgba(120, 105, 196, 0.14)",
          stroke: "#b4a8ff",
          cardFill: "rgba(120, 105, 196, 0.14)",
        },
        cloud: {
          fill: "rgba(197, 145, 43, 0.13)",
          stroke: "#ffd166",
          cardFill: "rgba(197, 145, 43, 0.13)",
        },
        security: {
          fill: "rgba(199, 76, 104, 0.13)",
          stroke: "#ff8da1",
          cardFill: "rgba(199, 76, 104, 0.13)",
        },
        messagebus: {
          fill: "rgba(207, 112, 49, 0.13)",
          stroke: "#ffad66",
          cardFill: "rgba(207, 112, 49, 0.13)",
        },
        external: {
          fill: "rgba(84, 119, 139, 0.18)",
          stroke: "#a7cad9",
          cardFill: "rgba(84, 119, 139, 0.18)",
        },
      },
    },
  },
  sketch: {
    light: {
      bg: "#ffffff",
      mask: "#ffffff",
      laneFill: "rgba(248, 249, 250, 0.78)",
      laneStroke: "#adb5bd",
      arrow: "#495057",
      arrowEmphasis: "#237a36",
      arrowSecurity: "#c92a2a",
      arrowDashed: "#5f3dc4",
      foreground: "#1e1e1e",
      mutedForeground: "#495057",
      roles: {
        frontend: {
          fill: "#c5f6fa",
          stroke: "#0b7285",
          cardFill: "#f0f7f8",
        },
        backend: {
          fill: "#d3f9d8",
          stroke: "#237a36",
          cardFill: "#f2f7f3",
        },
        database: {
          fill: "#e5dbff",
          stroke: "#5f3dc4",
          cardFill: "#f7f5fc",
        },
        cloud: {
          fill: "#fff3bf",
          stroke: "#b85d00",
          cardFill: "#fbf7f2",
        },
        security: {
          fill: "#ffe3e3",
          stroke: "#c92a2a",
          cardFill: "#fcf4f4",
        },
        messagebus: {
          fill: "#ffe8cc",
          stroke: "#c2410c",
          cardFill: "#fbf4f0",
        },
        external: {
          fill: "#f1f3f5",
          stroke: "#495057",
          cardFill: "#f4f4f5",
        },
      },
    },
    dark: {
      bg: "#162922",
      mask: "#162922",
      laneFill: "rgba(255, 255, 255, 0.035)",
      laneStroke: "#4c6b5f",
      arrow: "#e9e5d6",
      arrowEmphasis: "#8ce99a",
      arrowSecurity: "#ffa8a8",
      arrowDashed: "#d0bfff",
      foreground: "#f4f1e6",
      mutedForeground: "#cdd6cf",
      roles: {
        frontend: {
          fill: "rgba(125, 226, 235, 0.16)",
          stroke: "#8ce9f0",
          cardFill: "rgba(125, 226, 235, 0.16)",
        },
        backend: {
          fill: "rgba(134, 239, 172, 0.16)",
          stroke: "#8ce99a",
          cardFill: "rgba(134, 239, 172, 0.16)",
        },
        database: {
          fill: "rgba(196, 181, 253, 0.18)",
          stroke: "#d0bfff",
          cardFill: "rgba(196, 181, 253, 0.18)",
        },
        cloud: {
          fill: "rgba(253, 224, 71, 0.16)",
          stroke: "#ffe066",
          cardFill: "rgba(253, 224, 71, 0.16)",
        },
        security: {
          fill: "rgba(252, 165, 165, 0.18)",
          stroke: "#ffa8a8",
          cardFill: "rgba(252, 165, 165, 0.18)",
        },
        messagebus: {
          fill: "rgba(253, 186, 116, 0.18)",
          stroke: "#ffc078",
          cardFill: "rgba(253, 186, 116, 0.18)",
        },
        external: {
          fill: "rgba(244, 241, 230, 0.11)",
          stroke: "#e9e5d6",
          cardFill: "rgba(244, 241, 230, 0.11)",
        },
      },
    },
  },
  pastel: {
    light: {
      bg: "#f7f8fb",
      mask: "#ffffff",
      laneFill: "rgba(255, 255, 255, 0.72)",
      laneStroke: "#cbd5e1",
      arrow: "#475569",
      arrowEmphasis: "#15803d",
      arrowSecurity: "#be123c",
      arrowDashed: "#6d28d9",
      foreground: "#1f2328",
      mutedForeground: "#505964",
      roles: {
        frontend: {
          fill: "#e0f7fa",
          stroke: "#007d8c",
          cardFill: "#f0f7f8",
        },
        backend: {
          fill: "#e6f9ed",
          stroke: "#15803d",
          cardFill: "#f1f7f3",
        },
        database: {
          fill: "#f0e8ff",
          stroke: "#6d28d9",
          cardFill: "#f8f4fd",
        },
        cloud: {
          fill: "#fff8db",
          stroke: "#b45309",
          cardFill: "#fbf6f3",
        },
        security: {
          fill: "#ffe8ec",
          stroke: "#be123c",
          cardFill: "#fcf3f5",
        },
        messagebus: {
          fill: "#fff0e0",
          stroke: "#c2410c",
          cardFill: "#fbf4f0",
        },
        external: {
          fill: "#ffffff",
          stroke: "#526071",
          cardFill: "#f5f5f6",
        },
      },
    },
    dark: {
      bg: "#171920",
      mask: "#1b1e27",
      laneFill: "rgba(255, 255, 255, 0.03)",
      laneStroke: "#464e63",
      arrow: "#cbd5e1",
      arrowEmphasis: "#6ee7b7",
      arrowSecurity: "#fda4af",
      arrowDashed: "#c4b5fd",
      foreground: "#f1f3f7",
      mutedForeground: "#bcc3d4",
      roles: {
        frontend: {
          fill: "#123640",
          stroke: "#5eead4",
          cardFill: "#123640",
        },
        backend: {
          fill: "#143626",
          stroke: "#6ee7b7",
          cardFill: "#143626",
        },
        database: {
          fill: "#291e47",
          stroke: "#c4b5fd",
          cardFill: "#291e47",
        },
        cloud: {
          fill: "#3d2e10",
          stroke: "#fcd34d",
          cardFill: "#3d2e10",
        },
        security: {
          fill: "#421923",
          stroke: "#fda4af",
          cardFill: "#421923",
        },
        messagebus: {
          fill: "#422412",
          stroke: "#fdba74",
          cardFill: "#422412",
        },
        external: {
          fill: "#242834",
          stroke: "#cbd5e1",
          cardFill: "#242834",
        },
      },
    },
  },
  playbook: {
    light: {
      bg: "#fcfcfd",
      mask: "#ffffff",
      laneFill: "rgba(243, 244, 246, 0.72)",
      laneStroke: "#cbd5e1",
      arrow: "#374151",
      arrowEmphasis: "#15803d",
      arrowSecurity: "#be123c",
      arrowDashed: "#6d28d9",
      foreground: "#111827",
      mutedForeground: "#4b5563",
      roles: {
        frontend: {
          fill: "#bae6fd",
          stroke: "#0369a1",
          cardFill: "#f0f6f9",
        },
        backend: {
          fill: "#bbf7d0",
          stroke: "#15803d",
          cardFill: "#f1f7f3",
        },
        database: {
          fill: "#ddd6fe",
          stroke: "#6d28d9",
          cardFill: "#f8f4fd",
        },
        cloud: {
          fill: "#fef08a",
          stroke: "#b45309",
          cardFill: "#fbf6f3",
        },
        security: {
          fill: "#fecdd3",
          stroke: "#be123c",
          cardFill: "#fcf3f5",
        },
        messagebus: {
          fill: "#fed7aa",
          stroke: "#c2410c",
          cardFill: "#fbf4f0",
        },
        external: {
          fill: "#f3f4f6",
          stroke: "#374151",
          cardFill: "#f3f4f5",
        },
      },
    },
    dark: {
      bg: "#13161d",
      mask: "#161a23",
      laneFill: "rgba(255, 255, 255, 0.03)",
      laneStroke: "#485269",
      arrow: "#e2e8f0",
      arrowEmphasis: "#86efac",
      arrowSecurity: "#fda4af",
      arrowDashed: "#c4b5fd",
      foreground: "#f8fafc",
      mutedForeground: "#cbd5e1",
      roles: {
        frontend: {
          fill: "#0f3a4f",
          stroke: "#7dd3fc",
          cardFill: "#0f3a4f",
        },
        backend: {
          fill: "#123d28",
          stroke: "#86efac",
          cardFill: "#123d28",
        },
        database: {
          fill: "#2d1f57",
          stroke: "#c4b5fd",
          cardFill: "#2d1f57",
        },
        cloud: {
          fill: "#45310b",
          stroke: "#fde047",
          cardFill: "#45310b",
        },
        security: {
          fill: "#4c1724",
          stroke: "#fda4af",
          cardFill: "#4c1724",
        },
        messagebus: {
          fill: "#4a260c",
          stroke: "#fdba74",
          cardFill: "#4a260c",
        },
        external: {
          fill: "#252b38",
          stroke: "#e2e8f0",
          cardFill: "#252b38",
        },
      },
    },
  },
  notebook: {
    light: {
      bg: "#faf6ee",
      mask: "#faf6ee",
      laneFill: "rgba(236, 228, 211, 0.45)",
      laneStroke: "#b9ac94",
      arrow: "#2b241d",
      arrowEmphasis: "#246b45",
      arrowSecurity: "#9c3026",
      arrowDashed: "#58428c",
      foreground: "#2b241d",
      mutedForeground: "#584e43",
      roles: {
        frontend: {
          fill: "#cfe8ef",
          stroke: "#1b6577",
          cardFill: "#edede7",
        },
        backend: {
          fill: "#d4ead9",
          stroke: "#246b45",
          cardFill: "#edeee4",
        },
        database: {
          fill: "#e1d7f0",
          stroke: "#58428c",
          cardFill: "#f2ede9",
        },
        cloud: {
          fill: "#f7e6b5",
          stroke: "#8c621b",
          cardFill: "#f4efe3",
        },
        security: {
          fill: "#f6d0cc",
          stroke: "#9c3026",
          cardFill: "#f5ece4",
        },
        messagebus: {
          fill: "#f5d9bf",
          stroke: "#a14b16",
          cardFill: "#f5ece1",
        },
        external: {
          fill: "#ece6da",
          stroke: "#574d42",
          cardFill: "#f0ece4",
        },
      },
    },
    dark: {
      bg: "#151c27",
      mask: "#151c27",
      laneFill: "rgba(255, 255, 255, 0.03)",
      laneStroke: "#4f6078",
      arrow: "#d6cfc2",
      arrowEmphasis: "#9fd8b1",
      arrowSecurity: "#eba09a",
      arrowDashed: "#cbb9eb",
      foreground: "#f2ede2",
      mutedForeground: "#c8c1b4",
      roles: {
        frontend: {
          fill: "#1b3642",
          stroke: "#95d5e0",
          cardFill: "#1b3642",
        },
        backend: {
          fill: "#1d382c",
          stroke: "#9fd8b1",
          cardFill: "#1d382c",
        },
        database: {
          fill: "#2e2545",
          stroke: "#cbb9eb",
          cardFill: "#2e2545",
        },
        cloud: {
          fill: "#3d331a",
          stroke: "#ebd08c",
          cardFill: "#3d331a",
        },
        security: {
          fill: "#452224",
          stroke: "#eba09a",
          cardFill: "#452224",
        },
        messagebus: {
          fill: "#422b1b",
          stroke: "#ebba91",
          cardFill: "#422b1b",
        },
        external: {
          fill: "#242c38",
          stroke: "#d6cfc2",
          cardFill: "#242c38",
        },
      },
    },
  },
};

function normalizePalette(raw: ArchifySvgTokens, fallback: ArchifySvgTokens): ArchifySvgTokens {
  const bg = resolveCssColorToHex(raw.bg, fallback.bg, fallback.bg);
  const mask = resolveCssColorToHex(raw.mask, bg, fallback.mask);
  const roles = {} as ArchifySvgTokens["roles"];
  for (const role of Object.keys(fallback.roles) as TokenRole[]) {
    const src = raw.roles[role] ?? fallback.roles[role];
    const fb = fallback.roles[role];
    roles[role] = {
      fill: resolveCssColorToHex(src.fill, mask, fb.fill),
      stroke: resolveCssColorToHex(src.stroke, mask, fb.stroke),
      cardFill: resolveCssColorToHex(src.cardFill, mask, fb.cardFill),
    };
  }
  return {
    bg,
    mask,
    laneFill: resolveCssColorToHex(raw.laneFill, bg, fallback.laneFill),
    laneStroke: resolveCssColorToHex(raw.laneStroke, bg, fallback.laneStroke),
    arrow: resolveCssColorToHex(raw.arrow, bg, fallback.arrow),
    arrowEmphasis: resolveCssColorToHex(raw.arrowEmphasis, bg, fallback.arrowEmphasis),
    arrowSecurity: resolveCssColorToHex(raw.arrowSecurity, bg, fallback.arrowSecurity),
    arrowDashed: resolveCssColorToHex(raw.arrowDashed, bg, fallback.arrowDashed),
    foreground: resolveCssColorToHex(raw.foreground, mask, fallback.foreground),
    mutedForeground: resolveCssColorToHex(raw.mutedForeground, mask, fallback.mutedForeground),
    roles,
  };
}

const PALETTES = Object.fromEntries(
  (Object.keys(RAW_PALETTES) as TokenPreset[]).map((preset) => [
    preset,
    {
      light: normalizePalette(RAW_PALETTES[preset].light, RAW_PALETTES[preset].light),
      dark: normalizePalette(RAW_PALETTES[preset].dark, RAW_PALETTES[preset].dark),
    },
  ]),
) as Record<TokenPreset, Record<ArchifyAppearance, ArchifySvgTokens>>;

export function archifySvgTokens(preset: TokenPreset, appearance: ArchifyAppearance = "light"): ArchifySvgTokens {
  return PALETTES[preset][appearance];
}
