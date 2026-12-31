import { layout, layoutWithLines, prepare, prepareWithSegments, type PreparedText } from "@chenglou/pretext";

const preparedCache = new Map<string, PreparedText>();

export type WrappedSvgText = {
  lines: string[];
  height: number;
  maxWidth: number;
};

let canvasMeasurementSupported: boolean | undefined;

function canUseCanvasMeasurement(): boolean {
  if (canvasMeasurementSupported !== undefined) return canvasMeasurementSupported;
  if (typeof document === "undefined") {
    canvasMeasurementSupported = false;
    return false;
  }
  if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) {
    canvasMeasurementSupported = false;
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    canvasMeasurementSupported = Boolean(canvas.getContext("2d"));
    return canvasMeasurementSupported;
  } catch {
    canvasMeasurementSupported = false;
    return false;
  }
}

function fallbackWrap(text: string, maxWidth: number, charPx: number, lineHeight: number): WrappedSvgText {
  const maxChars = Math.max(8, Math.floor(maxWidth / Math.max(charPx, 4)));
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length === 0) lines.push("");
  return {
    lines,
    height: lines.length * lineHeight,
    maxWidth,
  };
}

/**
 * Reflow-free multiline SVG label wrapping using @chenglou/pretext.
 * Used for SVG flow-graph nodes so labels fit exact box widths without DOM getBBox calls.
 */
export function wrapSvgLabel(
  text: string,
  maxWidth: number,
  font = '500 12px "Inter Variable", sans-serif',
  lineHeight = 16,
): WrappedSvgText {
  if (!text.trim()) return { lines: [""], height: lineHeight, maxWidth: 0 };
  if (!canUseCanvasMeasurement()) {
    return fallbackWrap(text, maxWidth, 7, lineHeight);
  }
  try {
    const prepared = prepareWithSegments(text, font);
    const result = layoutWithLines(prepared, maxWidth, lineHeight);
    let widest = 0;
    for (const line of result.lines) {
      if (line.width > widest) widest = line.width;
    }
    return {
      lines: result.lines.map((line) => line.text),
      height: Math.max(lineHeight, result.height),
      maxWidth: Math.ceil(widest),
    };
  } catch {
    return fallbackWrap(text, maxWidth, 7, lineHeight);
  }
}

/**
 * Reflow-free text height estimation using @chenglou/pretext for virtualized
 * streaming ACP logs and trace outputs without DOM reads.
 */
export function measureLogBlockHeight(
  text: string,
  containerWidth: number,
  font = '300 12px "JetBrains Mono Variable", ui-monospace, monospace',
  lineHeight = 18,
  verticalPadding = 16,
): { height: number; lineCount: number } {
  const safeWidth = Math.max(120, containerWidth);
  if (!text) return { height: lineHeight + verticalPadding, lineCount: 1 };
  if (!canUseCanvasMeasurement()) {
    const wrapped = fallbackWrap(text, safeWidth, 7.2, lineHeight);
    return { height: wrapped.height + verticalPadding, lineCount: wrapped.lines.length };
  }
  try {
    const cacheKey = `${font}\0${text}`;
    let prepared = preparedCache.get(cacheKey);
    if (!prepared) {
      prepared = prepare(text, font, { whiteSpace: "pre-wrap" });
      if (preparedCache.size > 400) preparedCache.clear();
      preparedCache.set(cacheKey, prepared);
    }
    const res = layout(prepared, safeWidth, lineHeight);
    return {
      height: Math.max(lineHeight, res.height) + verticalPadding,
      lineCount: Math.max(1, res.lineCount),
    };
  } catch {
    const wrapped = fallbackWrap(text, safeWidth, 7.2, lineHeight);
    return { height: wrapped.height + verticalPadding, lineCount: wrapped.lines.length };
  }
}
