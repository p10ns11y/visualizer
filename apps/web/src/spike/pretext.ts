/**
 * @chenglou/pretext (MIT) used where the DOM cannot give us boxes up front:
 * 1. SVG flow-graph node labels: SVG <text> does not wrap, so we break lines with Pretext.
 * 2. The virtualized agent log: we need every row's height before rendering to place
 *    only the visible rows, without mounting and measuring 240 DOM nodes.
 * Both are pure arithmetic after one prepare() per string, so resizing never reflows the page.
 */
import { layout, layoutWithLines, prepare, prepareWithSegments, type PreparedText } from "@chenglou/pretext";

const labelCache = new Map<string, string[]>();

/** Wrap `text` for an SVG node of `maxWidth` px. Returns the line strings. */
export function wrapLabel(text: string, font: string, maxWidth: number, lineHeight: number): string[] {
  const key = `${font}|${maxWidth}|${text}`;
  const hit = labelCache.get(key);
  if (hit) return hit;
  let lines: string[];
  try {
    lines = layoutWithLines(prepareWithSegments(text, font), maxWidth, lineHeight).lines.map((l) => l.text);
  } catch {
    lines = [text];
  }
  labelCache.set(key, lines);
  return lines;
}

const preparedCache = new Map<string, PreparedText>();

/** Height in px of `text` at `maxWidth`, reusing the prepared segments across widths. */
export function textHeight(text: string, font: string, maxWidth: number, lineHeight: number): number {
  const key = `${font}|${text}`;
  let p = preparedCache.get(key);
  try {
    if (!p) {
      p = prepare(text, font);
      preparedCache.set(key, p);
    }
    return layout(p, Math.max(40, maxWidth), lineHeight).height;
  } catch {
    return lineHeight;
  }
}
