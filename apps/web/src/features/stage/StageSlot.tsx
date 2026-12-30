import { mountPlan, visibleDynamic, type StageId } from "@p10ns11y/sdk";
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

export function StageSlot(p: { stage: StageId; openDrawers: number; hidden?: boolean }) {
  const viewport = useViewport();
  const plan = mountPlan(p.stage, viewport.width, undefined, viewport.height);
  const slot = visibleDynamic(plan, p.openDrawers)[0];

  useEffect(() => {
    void warmStage(p.stage, viewport.width);
  }, [p.stage, viewport.width]);

  if (p.hidden) return null;

  return (
    <div
      className="shell-stage-slot"
      data-stage-slot={slot?.id ?? "reserved"}
      data-stage-source={plan.source}
      data-stage={p.stage}
      hidden={!slot}
      aria-hidden={!slot}
    >
      {slot ? (
        <p className="type-ui-label px-3 py-2 text-muted-foreground">{LABEL[slot.id] ?? slot.id}</p>
      ) : (
        <span className="sr-only">Reserved stage slot</span>
      )}
    </div>
  );
}
