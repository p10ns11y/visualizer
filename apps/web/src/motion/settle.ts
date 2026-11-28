import { reducedMotion } from "./reduce.js";

const settleEase = "linear(0, 0.42 12%, 0.86 28%, 1.04 44%, 0.99 60%, 1)";

export function cancelSettle(node: HTMLElement): void {
  if (typeof node.getAnimations !== "function") return;
  for (const animation of node.getAnimations()) animation.cancel();
  delete node.dataset.settling;
}

export function settleNode(node: HTMLElement): void {
  if (typeof node.animate !== "function") return;
  if (reducedMotion()) return;
  cancelSettle(node);
  node.dataset.settling = "true";
  const animation = node.animate(
    [
      { transform: "scale(1.02)", outlineColor: "transparent" },
      { transform: "scale(1.04)", outlineColor: "rgba(42, 104, 64, 0.32)", offset: 0.44 },
      { transform: "scale(1)", outlineColor: "transparent" },
    ],
    { duration: 200, easing: settleEase, fill: "both" },
  );
  void animation.finished.then(
    () => {
      delete node.dataset.settling;
    },
    () => {
      delete node.dataset.settling;
    },
  );
}
