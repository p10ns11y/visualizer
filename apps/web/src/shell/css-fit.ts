/** Native frame sizes. The stage-layout table is a hint; CSS still fits if a row is missing. */

export type FrameBox = { id: string; x: number; y: number; w: number; h: number };

export function headerHeightPx(viewportWidth: number): number {
  return viewportWidth < 768 ? 44 : 36;
}

export function dockHeightPx(viewportWidth: number): number {
  if (viewportWidth >= 768) return 98;
  if (viewportWidth >= 390) return 116;
  return 112;
}

export function cssFitBoxes(viewportWidth: number, viewportHeight: number): FrameBox[] {
  const pad = 12;
  const gap = 12;
  const headerH = headerHeightPx(viewportWidth);
  const dockH = dockHeightPx(viewportWidth);
  const innerW = viewportWidth - pad * 2;
  const headerY = viewportHeight - pad - headerH;
  const dockY = headerY - gap - dockH;
  const canvasH = dockY - gap - pad;
  return [
    { id: "canvas", x: pad, y: pad, w: innerW, h: canvasH },
    { id: "dock", x: pad, y: dockY, w: innerW, h: dockH },
    { id: "header", x: pad, y: headerY, w: innerW, h: headerH },
  ];
}

export function boxesOverlap(left: FrameBox, right: FrameBox): boolean {
  return (
    left.x < right.x + right.w && right.x < left.x + left.w && left.y < right.y + right.h && right.y < left.y + left.h
  );
}

export function cssFitHolds(viewportWidth: number, viewportHeight: number): boolean {
  const boxes = cssFitBoxes(viewportWidth, viewportHeight);
  for (const box of boxes) {
    if (box.x < 0 || box.y < 0) return false;
    if (box.x + box.w > viewportWidth || box.y + box.h > viewportHeight) return false;
    if (box.h <= 0 || box.w <= 0) return false;
  }
  for (let leftIndex = 0; leftIndex < boxes.length; leftIndex++) {
    const leftBox = boxes[leftIndex];
    if (!leftBox) return false;
    for (let rightIndex = leftIndex + 1; rightIndex < boxes.length; rightIndex++) {
      const rightBox = boxes[rightIndex];
      if (!rightBox) return false;
      if (boxesOverlap(leftBox, rightBox)) return false;
    }
  }
  return true;
}
