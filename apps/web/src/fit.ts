export type Bounds = { left: number; top: number; right: number; bottom: number };
export type View = { zoom: number; scrollX: number; scrollY: number };

// Board labels are 20 to 22px; below this zoom they are too small to read at arm's length.
export const READABLE_ZOOM = 0.75;

// Tablet: fill the canvas width, never below a readable zoom or above 100%, and start at the top
// of the sketch. Pan or pinch for the rest. Excalidraw draws a scene point at (x + scrollX) * zoom.
export function tabletView(viewport: { width: number; height: number }, bounds: Bounds, pad = { top: 64, side: 16 }): View {
  const contentWidth = bounds.right - bounds.left;
  const fill = contentWidth > 0 ? (viewport.width - 2 * pad.side) / contentWidth : 1;
  const zoom = Math.min(1, Math.max(READABLE_ZOOM, fill));
  const offsetX = Math.max(pad.side, (viewport.width - contentWidth * zoom) / 2);
  return { zoom, scrollX: offsetX / zoom - bounds.left, scrollY: pad.top / zoom - bounds.top };
}
