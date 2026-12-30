import { STAGE_REQUIRED, mountPlan, type StageId, type StageLayoutTable } from "@p10ns11y/sdk";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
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

const EMPTY_TABLE: StageLayoutTable = {
  solver: "gecode",
  solverId: "",
  solverVersion: "",
  minizinc: "",
  rows: [],
};

export function layoutHintMissing(): boolean {
  if (typeof document === "undefined") return false;
  const hint = document.documentElement.dataset.stageLayout;
  return hint === "missing" || hint === "suboptimal";
}

function layoutTable(): StageLayoutTable | undefined {
  return layoutHintMissing() ? EMPTY_TABLE : undefined;
}

export function StageSlot(p: { stage: StageId; openDrawers: number; hidden?: boolean; children?: ReactNode }) {
  const viewport = useViewport();
  const plan = mountPlan(p.stage, viewport.width, layoutTable(), viewport.height);
  const allowed = new Set(STAGE_REQUIRED[p.stage]);
  const slot = plan.dynamic.find((item) => allowed.has(item.id));

  useEffect(() => {
    void warmStage(p.stage, viewport.width);
  }, [p.stage, viewport.width]);

  if (p.hidden || !slot || p.openDrawers > 0 || !p.children) return null;

  return (
    <div
      className="shell-stage-slot"
      data-stage-slot={slot.id}
      data-stage-place={slot.slot}
      data-stage-source={plan.source}
      data-stage={p.stage}
    >
      {p.children}
    </div>
  );
}
