import { addTransitionType, startTransition } from "react";

export function commit(
  update: () => void,
  types: readonly string[] = [],
  edge?: string,
  start: (scope: () => void) => void = startTransition,
): void {
  if (edge !== undefined) document.documentElement.style.setProperty("--vt-edge", edge);
  start(() => {
    for (const type of types) addTransitionType(type);
    update();
  });
}
