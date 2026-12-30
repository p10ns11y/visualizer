import { COMMITTED_STAGE_LAYOUT, findStageLayoutRow, type Flow, type StageLayoutRow } from "@p10ns11y/sdk";

export const STAGE_VIEWPORTS = [1280, 1024, 390, 360, 320] as const;

export type StageChrome = {
  headerH: number;
  dockH: number;
  canvasMinH: number;
  hintDockY: number | undefined;
};

export function nearestStageViewport(width: number): (typeof STAGE_VIEWPORTS)[number] {
  return STAGE_VIEWPORTS.reduce((best, viewport) =>
    Math.abs(viewport - width) < Math.abs(best - width) ? viewport : best,
  );
}

/** Native fallbacks measured on the live AppShell. The table is a hint and never shrinks these. */
export function chromeFallback(width: number): { headerH: number; dockH: number; pad: number; gap: number } {
  const mobile = width < 600;
  return {
    headerH: mobile ? 44 : 36,
    dockH: mobile ? 114 : 98,
    pad: 12,
    gap: 12,
  };
}

export function readStageRow(stage: Flow, width: number): StageLayoutRow | undefined {
  return findStageLayoutRow(COMMITTED_STAGE_LAYOUT, stage, nearestStageViewport(width));
}

export function fitStage(width: number, height: number, row?: StageLayoutRow): StageChrome {
  const fallback = chromeFallback(width);
  const header = row?.components.find((component) => component.id === "header");
  const dock = row?.components.find((component) => component.id === "prompt");
  const headerH = Math.max(fallback.headerH, header?.h ?? 0);
  const dockH = Math.max(fallback.dockH, dock?.h ?? 0);
  const canvasMinH = Math.max(120, height - fallback.pad * 2 - fallback.gap * 2 - headerH - dockH);
  return { headerH, dockH, canvasMinH, hintDockY: dock?.y };
}

export function applyStageHint(stage: Flow, width: number, height: number): StageChrome {
  const fitted = fitStage(width, height, readStageRow(stage, width));
  const root = document.documentElement;
  root.style.setProperty("--stage-header-h", `${fitted.headerH}px`);
  root.style.setProperty("--stage-dock-h", `${fitted.dockH}px`);
  root.style.setProperty("--stage-canvas-min-h", `${fitted.canvasMinH}px`);
  return fitted;
}
