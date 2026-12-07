let inflight = 0;
let installed = false;

function setPhase(phase: "idle" | "running"): void {
  document.documentElement.dataset.viewTransition = phase;
}

export function installViewTransitionSignal(): void {
  if (installed) return;
  if (typeof document === "undefined") return;
  installed = true;
  if (typeof document.startViewTransition !== "function") {
    setPhase("idle");
    return;
  }
  const doc = document;
  const orig = doc.startViewTransition.bind(doc);
  doc.startViewTransition = ((update?: ViewTransitionUpdateCallback) => {
    inflight += 1;
    setPhase("running");
    const transition = orig(update);
    const settle = () => {
      inflight = Math.max(0, inflight - 1);
      if (inflight === 0) setPhase("idle");
    };
    void transition.finished.then(settle, settle);
    return transition;
  }) as typeof doc.startViewTransition;
  setPhase("idle");
}

installViewTransitionSignal();
