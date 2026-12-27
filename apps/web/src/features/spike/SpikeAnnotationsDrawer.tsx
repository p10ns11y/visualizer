import { GlobeIcon, MessageSquareIcon, PlusIcon, XIcon } from "lucide-react";
import { Badge, Button, CommentThread, JsonInspector, toast, type CommentRecord } from "@/ui";
import { nowStamp, updateSpike, useSpikeStore } from "./spikeStore";

export function SpikeAnnotationsDrawer({ onClose }: { onClose: () => void }) {
  const store = useSpikeStore();

  const simulateExtensionIngest = () => {
    const incoming: CommentRecord = {
      id: `ann-ext-${Date.now()}`,
      targetId: "pickup-slots",
      targetLabel: "Pickup Slot Pills (360px)",
      surface: "preview",
      author: "Chrome Extension · Send to Visualizer",
      roleLens: "Layout Prover",
      body: "Captured live DOM overflow witness from local Developer Mode extension over loopback POST /api/annotations.",
      version: "v3",
      status: "open",
      timestamp: nowStamp(),
      xPct: 38,
      yPct: 44,
      proof: {
        url: "https://bakery.local/pickup-slots",
        selector: "nav[aria-label='Preview app routes'] button",
        witnessWidth: 320,
        violation: "touch target height 36px < 44px mobile contract",
      },
    };
    updateSpike((cur) => ({
      ...cur,
      annotations: [incoming, ...cur.annotations],
      selectedAnnotationId: incoming.id,
    }));
    toast.success("Received layout-prover violation from Chrome extension bridge (ISS-257/ISS-258).");
  };

  const selected = store.annotations.find((a) => a.id === store.selectedAnnotationId) ?? store.annotations[0];

  return (
    <aside
      aria-label="Pinned Annotations and Extension Bridge"
      className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-lg"
    >
      <header className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <MessageSquareIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="type-strong truncate text-sm text-foreground">
              Annotations ({store.annotations.length})
            </h2>
            <p className="truncate font-mono text-[10px] text-muted-foreground">
              Versioned pins · Orphan recovery · Chrome bridge
            </p>
          </div>
        </div>
        <Button type="button" variant="ghost" size="xs" onClick={onClose} className="gap-1 font-mono text-[10px]">
          <span>Esc</span>
          <XIcon className="size-3.5" aria-hidden="true" />
        </Button>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/75 bg-muted/35 px-3 py-2 text-xs">
        <Button
          type="button"
          size="xs"
          variant={store.commentingMode ? "default" : "outline"}
          onClick={() =>
            updateSpike((cur) => ({
              ...cur,
              commentingMode: !cur.commentingMode,
              activeCanvas: "design",
            }))
          }
        >
          <PlusIcon className="size-3" aria-hidden="true" />
          <span>{store.commentingMode ? "Stop pinning" : "Pin on canvas"}</span>
        </Button>
        <Button type="button" variant="outline" size="xs" onClick={simulateExtensionIngest}>
          <GlobeIcon className="size-3 text-primary" aria-hidden="true" />
          <span>Receive Extension Proof</span>
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3">
        <div className="flex items-center justify-between rounded-xl border border-border/75 bg-background/60 px-2.5 py-1.5 font-mono text-[10px] text-muted-foreground">
          <span>POST 127.0.0.1/api/annotations</span>
          <Badge variant="outline" className="font-mono text-[9px]">
            Bearer token · loopback only
          </Badge>
        </div>

        {store.annotations.map((comment) => (
          <CommentThread
            key={comment.id}
            comment={comment}
            onJump={(c) => {
              updateSpike((cur) => ({
                ...cur,
                activeCanvas: c.surface === "preview" ? "preview" : "design",
                selectedAnnotationId: c.id,
              }));
            }}
            onResolve={(id) => {
              updateSpike((cur) => ({
                ...cur,
                annotations: cur.annotations.map((a) =>
                  a.id === id ? { ...a, status: a.status === "resolved" ? "open" : "resolved" } : a,
                ),
              }));
            }}
            onRepin={(id) => {
              updateSpike((cur) => ({
                ...cur,
                annotations: cur.annotations.map((a) =>
                  a.id === id
                    ? {
                        ...a,
                        status: "open",
                        targetId: "daily-menu",
                        targetLabel: "Daily Bake Menu (re-pinned)",
                        version: "v3",
                      }
                    : a,
                ),
              }));
              toast.success("Re-pinned orphaned note onto Daily Bake Menu (ISS-123).");
            }}
            onDelete={(id) => {
              updateSpike((cur) => ({
                ...cur,
                annotations: cur.annotations.filter((a) => a.id !== id),
              }));
              toast.info("Deleted annotation.");
            }}
          />
        ))}

        {selected?.proof ? (
          <JsonInspector title="Layout-Prover Violation Proof (ISS-258)" data={selected.proof} />
        ) : null}
      </div>
    </aside>
  );
}
