import { CheckCircle2Icon, ClockIcon, ShoppingBagIcon } from "lucide-react";
import { useState } from "react";
import { Badge, Button, DeviceFrame, toast, type DeviceFrameTab } from "@/ui";
import { updateSpike, useSpikeStore } from "./spikeStore";

const TABS: readonly DeviceFrameTab[] = [
  { id: "orders", title: "Today's Orders", url: "https://bakery.local/orders/today" },
  { id: "slots", title: "Pickup Slots", url: "https://bakery.local/pickup-slots" },
  { id: "kitchen", title: "Kitchen Queue", url: "https://bakery.local/kitchen" },
];

export function SpikePreviewCanvas() {
  const store = useSpikeStore();
  const [activeTabId, setActiveTabId] = useState("orders");
  const [history, setHistory] = useState<string[]>(["https://bakery.local/orders/today"]);
  const [histIdx, setHistIdx] = useState(0);
  const [viewport, setViewport] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [reserved, setReserved] = useState(false);

  const currentUrl = history[histIdx] ?? "https://bakery.local/orders/today";
  const routePath = currentUrl.replace(/^https?:\/\/[^/]+/, "") || "/";
  const previewPins = store.annotations.filter((a) => a.surface === "preview" && a.status !== "orphaned");

  const navigate = (nextUrl: string) => {
    const clean = nextUrl.startsWith("http") ? nextUrl : `https://bakery.local${nextUrl.startsWith("/") ? "" : "/"}${nextUrl}`;
    const trimmed = history.slice(0, histIdx + 1);
    trimmed.push(clean);
    setHistory(trimmed);
    setHistIdx(trimmed.length - 1);
    updateSpike((cur) => ({ ...cur, previewRoute: clean.replace("https://bakery.local", "") }));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col p-2.5">
      <DeviceFrame
        tabs={TABS}
        activeTabId={activeTabId}
        onSelectTab={(id) => {
          setActiveTabId(id);
          const tab = TABS.find((t) => t.id === id);
          if (tab) navigate(tab.url);
        }}
        url={currentUrl}
        onNavigate={navigate}
        canBack={histIdx > 0}
        canForward={histIdx < history.length - 1}
        onBack={() => setHistIdx((i) => Math.max(0, i - 1))}
        onForward={() => setHistIdx((i) => Math.min(history.length - 1, i + 1))}
        onReload={() => toast.success(`Reloaded ${routePath}`)}
        viewport={viewport}
        onViewportChange={setViewport}
        liveBadge="Live App · sandbox=allow-scripts"
      >
        <div className="relative flex min-h-full flex-col justify-between bg-background p-4">
          <div className="grid gap-4">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div>
                <p className="type-eyebrow text-muted-foreground">Hearth &amp; Crumb Bakery</p>
                <h2 className="type-display text-xl text-foreground">{store.pinnedPrompt}</h2>
              </div>
              <nav aria-label="Preview app routes" className="flex flex-wrap gap-1.5">
                {[
                  { label: "Menu", path: "/orders/today" },
                  { label: "Pickup Slots", path: "/pickup-slots" },
                  { label: "Kitchen Queue", path: "/kitchen" },
                ].map((link) => (
                  <Button
                    key={link.path}
                    type="button"
                    variant={routePath === link.path ? "default" : "outline"}
                    size="xs"
                    onClick={() => navigate(link.path)}
                  >
                    {link.label}
                  </Button>
                ))}
              </nav>
            </header>

            {routePath === "/pickup-slots" ? (
              <div className="grid gap-2.5">
                <p className="text-xs text-muted-foreground">
                  Live client-side route <code className="font-mono">/pickup-slots</code> — address bar updates on every
                  route change (ISS-198).
                </p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {["07:30", "09:00", "11:00"].map((slot) => (
                    <Button
                      key={slot}
                      type="button"
                      variant={store.a2uiDataModel.pickupWindow === slot ? "default" : "outline"}
                      className="min-h-14 flex-col"
                      onClick={() =>
                        updateSpike((cur) => ({
                          ...cur,
                          a2uiDataModel: { ...cur.a2uiDataModel, pickupWindow: slot },
                        }))
                      }
                    >
                      <span className="flex items-center gap-1 font-mono text-sm">
                        <ClockIcon className="size-3.5" aria-hidden="true" />
                        {slot}
                      </span>
                      <span className="text-[11px] opacity-80">Fresh batch ready</span>
                    </Button>
                  ))}
                </div>
              </div>
            ) : routePath === "/kitchen" ? (
              <div className="grid gap-2 text-xs">
                <p className="text-muted-foreground">Baker&apos;s morning oven ticket queue (route <code className="font-mono">/kitchen</code>):</p>
                {[
                  { id: "Order 408", window: "07:30", items: "2× Country Sourdough · Paid" },
                  { id: "Order 409", window: store.a2uiDataModel.pickupWindow, items: `${store.a2uiDataModel.loafCount}× Sourdough · ${store.a2uiDataModel.dietaryNote}` },
                ].map((ticket) => (
                  <div key={ticket.id} className="flex items-center justify-between rounded-xl border border-border bg-card px-3 py-2.5">
                    <span className="font-mono font-medium text-foreground">
                      {ticket.id} · {ticket.window}
                    </span>
                    <span className="text-muted-foreground">{ticket.items}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { title: "Country Sourdough", desc: "36-hour cold ferment, crisp blistered crust", price: "$8" },
                  { title: "Cardamom Morning Knot", desc: "Fresh-ground green cardamom, pearl sugar", price: "$5" },
                ].map((item) => (
                  <div key={item.title} className="grid gap-1.5 rounded-xl border border-border bg-card p-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-foreground">{item.title}</span>
                      <span className="type-mono-num text-foreground">{item.price}</span>
                    </div>
                    <p className="text-muted-foreground">{item.desc}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      className="mt-1 w-fit"
                      onClick={() =>
                        updateSpike((cur) => ({
                          ...cur,
                          a2uiDataModel: { ...cur.a2uiDataModel, loafCount: cur.a2uiDataModel.loafCount + 1 },
                        }))
                      }
                    >
                      Add to pickup bag
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <footer className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <ShoppingBagIcon className="size-4 text-primary" aria-hidden="true" />
              <span className="font-medium text-foreground">
                {store.a2uiDataModel.loafCount} loaves · Pickup {store.a2uiDataModel.pickupWindow}
              </span>
              <Badge variant="outline" className="font-mono text-[10px]">
                {store.a2uiDataModel.dietaryNote}
              </Badge>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setReserved(true);
                toast.success(`Pickup reserved for ${store.a2uiDataModel.pickupWindow}`);
              }}
            >
              {reserved ? <CheckCircle2Icon className="size-3.5" aria-hidden="true" /> : null}
              <span>{reserved ? "Reserved" : "Reserve pickup"}</span>
            </Button>
          </footer>

          {/* Shared Pinned Annotation Markers on Rendered Preview (ISS-123, ISS-258) */}
          {previewPins.map((pin, idx) => (
            <Button
              key={pin.id}
              type="button"
              size="icon-xs"
              variant="destructive"
              aria-label={`Preview annotation ${idx + 1}: ${pin.targetLabel}`}
              onClick={() =>
                updateSpike((cur) => ({
                  ...cur,
                  activeDrawer: "annotations",
                  selectedAnnotationId: pin.id,
                }))
              }
              style={{ left: `${pin.xPct}%`, top: `${pin.yPct}%` }}
              className="absolute z-10 size-6 -translate-x-1/2 -translate-y-1/2 rounded-full font-mono text-[10px] shadow-md"
            >
              !
            </Button>
          ))}
        </div>
      </DeviceFrame>
    </div>
  );
}
