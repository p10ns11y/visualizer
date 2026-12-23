export const DESKTOP_SPLIT_MIN = 1024;
export const SPLIT_SIDEBAR_MIN = 320;
export const SPLIT_SIDEBAR_MAX = 460;
export const SPLIT_SIDEBAR_VW = 0.34;

export function desktopSplitSidebarPx(viewportWidth: number): number {
  return Math.min(SPLIT_SIDEBAR_MAX, Math.max(SPLIT_SIDEBAR_MIN, viewportWidth * SPLIT_SIDEBAR_VW));
}
