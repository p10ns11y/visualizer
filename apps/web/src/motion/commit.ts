import { addTransitionType, startTransition } from "react";

function reducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function commit(
  update: () => void,
  types: readonly string[] = [],
  edge?: string,
  start: (scope: () => void) => void = startTransition,
): void {
  if (reducedMotion()) {
    update();
    return;
  }
  if (edge !== undefined) document.documentElement.style.setProperty("--vt-edge", edge);
  start(() => {
    for (const type of types) addTransitionType(type);
    update();
  });
}
