import { COMMITTED_STAGE_LAYOUT, type StageLayoutComponent, type StageLayoutRow } from "./stageLayout";

export const SLOT_GAP = 12;

export type Box = { left: number; top: number; width: number; height: number };

export function viewportBucket(width: number, viewports: readonly number[] = [320, 360, 390, 1024, 1280]): number {
  let pick = viewports[0] ?? 320;
  for (const viewport of viewports) if (viewport <= width) pick = viewport;
  return pick;
}

export function stageRow(stage: string, width: number, table = COMMITTED_STAGE_LAYOUT): StageLayoutRow | undefined {
  const viewports = [...new Set(table.rows.map((row) => row.viewport))].sort((a, b) => a - b);
  return table.rows.find((row) => row.stage === stage && row.viewport === viewportBucket(width, viewports));
}

export function slotOf(row: StageLayoutRow, id: string): StageLayoutComponent | undefined {
  return row.components.find((c) => c.id === id);
}

/**
 * Reserved box for a stage slot. Depends only on the solved row and real frame size,
 * never on content, so filling the slot cannot move static chrome. `floor` is the
 * measured top edge of the real dock, which keeps the slot clear of live controls.
 */
export function reserveStageBox(
  slot: StageLayoutComponent,
  plan: { viewport: number; height: number },
  real: { width: number; height: number },
  floor?: number,
): Box {
  const sx = real.width / plan.viewport;
  const sy = real.height / plan.height;
  const left = Math.round(slot.x * sx);
  const top = Math.round(slot.y * sy);
  const width = Math.round(slot.w * sx);
  let height = Math.round(slot.h * sy);
  if (floor !== undefined && Number.isFinite(floor)) {
    height = Math.max(0, Math.min(height, Math.round(floor) - SLOT_GAP - top));
  }
  return {
    left,
    top,
    width: Math.max(0, Math.min(width, real.width - left)),
    height: Math.max(0, Math.min(height, real.height - top)),
  };
}

/** True when a reserved box fits inside the real frame and stays clear of the dock floor. */
export function boxFits(box: Box, real: { width: number; height: number }, floor?: number): boolean {
  if (box.left < 0 || box.top < 0 || box.width < 0 || box.height < 0) return false;
  if (box.left + box.width > real.width || box.top + box.height > real.height) return false;
  if (floor !== undefined && box.height > 0 && box.top + box.height > floor - SLOT_GAP) return false;
  return true;
}
