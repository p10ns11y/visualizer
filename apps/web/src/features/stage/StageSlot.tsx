// One dynamic stage slot. Which component mounts, where, and how big all come from the solved stage table for
// the current flow stage and viewport. The box is reserved before any content arrives and never depends on it,
// so filling it cannot shift the page. The content is server-rendered json-render markup: no client renderer.
import { mountPlan, reserveBox, visibleDynamic, type StageId } from "@p10ns11y/sdk";
import { XIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button, Skeleton } from "@/ui";
import { stageFragment } from "./sanitize";
import { loadStage, warmStage, watchStageVersion } from "./stageClient";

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

/** Top edge of the board dock: static chrome, observed once and on resize, never derived from slot content. */
function useDockTop(active: boolean): number | undefined {
  const [top, setTop] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    if (!active) return;
    const dock = document.querySelector<HTMLElement>('[data-name="board-dock"]');
    if (!dock) return;
    const read = () => setTop(dock.getBoundingClientRect().top);
    read();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(read) : null;
    observer?.observe(dock);
    window.addEventListener("resize", read);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", read);
    };
  }, [active]);
  return top;
}

const LABEL: Record<string, string> = { review: "Review", handoff: "Handoff" };

let firstPaint = false;

export function StageSlot(p: { stage: StageId; openDrawers: number; hidden?: boolean }) {
  const viewport = useViewport();
  const plan = mountPlan(p.stage, viewport.width);
  const slot = visibleDynamic(plan, p.openDrawers)[0];
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [html, setHtml] = useState<{ key: string; html: string } | null>(null);
  const [tick, setTick] = useState(0);
  const body = useRef<HTMLDivElement>(null);
  const key = slot ? `${p.stage}|${slot.id}` : "";
  const shown = Boolean(slot) && !p.hidden && dismissed !== key;
  const dockTop = useDockTop(shown);

  useEffect(() => watchStageVersion(() => setTick((n) => n + 1)), []);

  useEffect(() => {
    if (!slot) return;
    let live = true;
    void Promise.all(warmStage(p.stage, viewport.width));
    void loadStage(p.stage, slot.id, "high").then((result) => {
      if (live && result) setHtml({ key, html: result.html });
    });
    return () => {
      live = false;
    };
    // viewport.width changes the bucket, and the bucket can change the slot; tick follows agent writes.
  }, [p.stage, slot?.id, viewport.width, tick, key]);

  const ready = html?.key === key;
  useLayoutEffect(() => {
    if (!body.current) return;
    body.current.replaceChildren(ready && html ? stageFragment(html.html) : document.createDocumentFragment());
    if (ready && !firstPaint) {
      firstPaint = true;
      performance.mark("stage:first-paint");
    }
  }, [ready, html, shown]);

  if (!slot || !shown) return null;
  const box = reserveBox(slot, plan, viewport, dockTop);
  if (box.height < 120) return null;
  const label = LABEL[slot.id] ?? slot.id;

  return (
    <aside
      data-slot="stage-slot"
      data-stage={p.stage}
      data-component={slot.id}
      data-viewport={plan.viewport}
      data-ready={ready ? "true" : "false"}
      aria-label={`${label} panel`}
      aria-busy={!ready}
      className="stage-slot anim-drawer-left pointer-events-auto fixed z-30 flex flex-col overflow-hidden rounded-2xl border border-border bg-card/95 shadow-md backdrop-blur"
      style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setDismissed(key);
      }}
    >
      <div className="flex items-center justify-between gap-2 px-4 pt-3">
        <p className="type-eyebrow text-muted-foreground">{label}</p>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1.5 rounded-lg px-2 text-xs text-muted-foreground hover:text-foreground"
          aria-label={`Esc, close ${label.toLowerCase()} panel`}
          onClick={() => setDismissed(key)}
        >
          <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono text-foreground">
            Esc
          </kbd>
          <XIcon className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
      <div ref={body} className="stage-body min-h-0 flex-1 overflow-y-auto px-4 pb-4" />
      {ready ? null : (
        <div className="absolute inset-x-4 top-12 grid gap-3" aria-hidden="true">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </div>
      )}
    </aside>
  );
}
