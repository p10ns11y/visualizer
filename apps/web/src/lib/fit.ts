export type Bounds = { left: number; top: number; right: number; bottom: number };
export type View = { zoom: number; scrollX: number; scrollY: number };
export const READABLE_ZOOM = 0.75;

export function tabletView(
  viewport: { width: number; height: number },
  bounds: Bounds,
  pad = { top: 64, side: 16 },
): View {
  const w = bounds.right - bounds.left;
  const zoom = Math.min(1, Math.max(READABLE_ZOOM, w > 0 ? (viewport.width - 2 * pad.side) / w : 1));
  const offsetX = Math.max(pad.side, (viewport.width - w * zoom) / 2);
  return { zoom, scrollX: offsetX / zoom - bounds.left, scrollY: pad.top / zoom - bounds.top };
}
