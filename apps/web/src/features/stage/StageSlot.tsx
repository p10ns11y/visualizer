import { STAGE_REQUIRED, mountPlan, type StageId, type StageLayoutTable } from "@p10ns11y/sdk";
import { useEffect, useSyncExternalStore } from "react";
import { warmStage } from "./stageClient";

type Size = { width: number; height: number };

let size: Size =
  typeof window === "undefined"
    ? { width: 1280, height: 800 }
    : { width: window.innerWidth, height: window.innerHeight };

function subscribe(onChange: () => void): () => void {
  const read = () => {
    size = { width: window.innerWidth, height: window.innerHeight };
    onChange();
  };
  window.addEventListener("resize", read);
  return () => window.removeEventListener("resize", read);
}

const useViewport = () =>
  useSyncExternalStore(
    subscribe,
    () => size,
    () => size,
  );

const LABEL: Record<string, string> = { review: "Review", handoff: "Handoff" };

const EMPTY_TABLE: StageLayoutTable = {
  solver: "gecode",
  solverId: "",
  solverVersion: "",
  minizinc: "",
  rows: [],
};

function layoutTable(): StageLayoutTable | undefined {
  if (typeof document === "undefined") return undefined;
  return document.documentElement.dataset.stageLayout === "missing" ? EMPTY_TABLE : undefined;
}

export function StageSlot(p: { stage: StageId; openDrawers: number; hidden?: boolean }) {
  const viewport = useViewport();
  const plan = mountPlan(p.stage, viewport.width, layoutTable(), viewport.height);
  const allowed = new Set(STAGE_REQUIRED[p.stage]);
  const slot = plan.dynamic.find((item) => allowed.has(item.id));

  useEffect(() => {
    void warmStage(p.stage, viewport.width);
  }, [p.stage, viewport.width]);

  if (p.hidden || !slot) return null;

  const showContent = p.openDrawers === 0;

  return (
    <div className="shell-stage-slot" data-stage-slot={slot.id} data-stage-source={plan.source} data-stage={p.stage}>
      {showContent ? (
        <p className="type-ui-label px-3 py-2 text-muted-foreground">{LABEL[slot.id] ?? slot.id}</p>
      ) : (
        <span className="sr-only">Reserved stage slot</span>
      )}
    </div>
  );
}
