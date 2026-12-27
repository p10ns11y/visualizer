import {
  CheckIcon,
  Edit3Icon,
  EyeIcon,
  MessageSquarePlusIcon,
  MousePointer2Icon,
  SparklesIcon,
  WifiIcon,
  WifiOffIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import {
  AgentCursors,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ClarifyChoice,
  Input,
  QuestionCard,
  Switch,
  toast,
  type CommentRecord,
} from "@/ui";
import { AGENT_CURSORS_SEED, type MockStrategyMode } from "./spikeFixtures";
import { nowStamp, updateSpike, useSpikeStore } from "./spikeStore";

const MOCK_STRATEGY_META: Record<MockStrategyMode, { label: string; cost: string; note: string }> = {
  "text-spec": {
    label: "Text Spec (default)",
    cost: "$0.10 / 1M in · fastest",
    note: "Zero-asset structured spec for early flow validation.",
  },
  "static-html": {
    label: "Static HTML Mock in Canvas",
    cost: "$0.10 / 1M in · value winner",
    note: "Validates real layout, responsive breakpoints, and interaction flow.",
  },
  "visual-asset": {
    label: "Visual Assets Only",
    cost: "$0.02 / image · Grok Imagine",
    note: "Reserved strictly for brand marks, illustrations, and icons.",
  },
};

export function SpikeDesignCanvas() {
  const store = useSpikeStore();
  const [composerTarget, setComposerTarget] = useState<{
    id: string;
    label: string;
    xPct: number;
    yPct: number;
  } | null>(null);
  const [commentBody, setCommentBody] = useState("");
  const [removedPromo, setRemovedPromo] = useState(true);

  const designPins = store.annotations.filter((a) => a.surface === "design" && a.status !== "orphaned");

  const startPin = (id: string, label: string, xPct: number, yPct: number) => {
    if (!store.commentingMode) return;
    setComposerTarget({ id, label, xPct, yPct });
    setCommentBody("");
  };

  const commitPin = () => {
    if (!composerTarget || !commentBody.trim()) return;
    const next: CommentRecord = {
      id: `ann-${Date.now()}`,
      targetId: composerTarget.id,
      targetLabel: composerTarget.label,
      surface: "design",
      author: "Operator",
      body: commentBody.trim(),
      version: "v3",
      status: "open",
      timestamp: nowStamp(),
      xPct: composerTarget.xPct,
      yPct: composerTarget.yPct,
    };
    updateSpike((cur) => ({
      ...cur,
      annotations: [next, ...cur.annotations],
      activeDrawer: "annotations",
      saveStatus: "saved",
    }));
    setComposerTarget(null);
    setCommentBody("");
    toast.success(`Pinned comment to ${composerTarget.label}`);
  };

  const setPartStatus = (id: string, status: "accepted" | "edited" | "rejected") => {
    updateSpike((cur) => ({
      ...cur,
      streamParts: cur.streamParts.map((p) => (p.id === id ? { ...p, status } : p)),
      saveStatus: "saved",
    }));
    toast.success(`Part marked ${status}.`);
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-muted/35 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(["text-spec", "static-html", "visual-asset"] as const).map((mode) => (
            <Button
              key={mode}
              type="button"
              variant={store.mockStrategy === mode ? "default" : "outline"}
              size="xs"
              aria-pressed={store.mockStrategy === mode}
              onClick={() => updateSpike((cur) => ({ ...cur, mockStrategy: mode }))}
            >
              {MOCK_STRATEGY_META[mode].label}
            </Button>
          ))}
          <Badge variant="outline" className="hidden font-mono text-[10px] xl:inline-flex">
            {MOCK_STRATEGY_META[store.mockStrategy].cost}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant={store.siOnline ? "outline" : "secondary"}
            size="xs"
            onClick={() => updateSpike((cur) => ({ ...cur, siOnline: !cur.siOnline }))}
          >
            {store.siOnline ? (
              <WifiIcon className="size-3 text-primary" aria-hidden="true" />
            ) : (
              <WifiOffIcon className="size-3 text-muted-foreground" aria-hidden="true" />
            )}
            <span>{store.siOnline ? "SI A2UI Stream On" : "Offline Hand-Drawn Fallback"}</span>
          </Button>
          <Button
            type="button"
            variant={store.cursorsVisible ? "secondary" : "ghost"}
            size="xs"
            aria-pressed={store.cursorsVisible}
            onClick={() => updateSpike((cur) => ({ ...cur, cursorsVisible: !cur.cursorsVisible }))}
          >
            <MousePointer2Icon className="size-3" aria-hidden="true" />
            <span>SI Cursors</span>
          </Button>
          <Button
            type="button"
            variant={store.commentingMode ? "default" : "outline"}
            size="xs"
            aria-pressed={store.commentingMode}
            onClick={() => updateSpike((cur) => ({ ...cur, commentingMode: !cur.commentingMode }))}
          >
            <MessageSquarePlusIcon className="size-3" aria-hidden="true" />
            <span>{store.commentingMode ? "Commenting Active" : "Comment"}</span>
          </Button>
        </div>
      </div>

      <div className="relative grid min-h-0 flex-1 gap-3 overflow-y-auto p-3 lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,0.85fr)]">
        <div className="relative flex flex-col gap-3 rounded-2xl border border-border bg-background/70 p-4">
          {store.siOnline && store.cursorsVisible ? <AgentCursors cursors={AGENT_CURSORS_SEED} /> : null}

          {store.commentingMode ? (
            <div
              role="status"
              data-gem="sapphire"
              className="flex items-center justify-between gap-2 rounded-xl border border-gem/55 bg-gem-wash/60 px-3 py-1.5 text-xs"
            >
              <span>Commenting mode active — click any outlined element below to drop a versioned pin (ISS-123/ISS-257).</span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => updateSpike((cur) => ({ ...cur, commentingMode: false }))}
              >
                Done
              </Button>
            </div>
          ) : null}

          {store.mockStrategy === "text-spec" ? (
            <Card className="bg-card shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="type-display text-lg">Text Spec — {store.pinnedPrompt}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2 text-xs text-muted-foreground">
                <p>
                  <strong className="text-foreground">Goal:</strong> Morning pre-order web app for neighborhood sourdough
                  bakery with deterministic oven capacity.
                </p>
                <p>
                  <strong className="text-foreground">Primary Flow:</strong> Pick loaves → Choose 07:30 / 09:00 / 11:00
                  pickup window → Confirm pickup receipt (zero account friction).
                </p>
                <p>
                  <strong className="text-foreground">Decision Rule (ISS-120):</strong> Start with text spec; promote to
                  Static HTML Mock to validate mobile 360px slot wrapping before writing production code.
                </p>
              </CardContent>
            </Card>
          ) : store.mockStrategy === "visual-asset" ? (
            <Card className="bg-card shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="type-display text-lg">Visual Asset Sheet (Brand Marks &amp; Icons Only)</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-3">
                {[
                  { name: "Wheat Crest Mark", route: "Grok Imagine · $0.02", tag: "SVG + WebP" },
                  { name: "Warm Loaf Badge", route: "Grok Imagine · $0.02", tag: "2x Icon" },
                  { name: "Pickup Stamp", route: "Grok Imagine · $0.02", tag: "Receipt Asset" },
                ].map((asset) => (
                  <div
                    key={asset.name}
                    className="grid gap-2 rounded-xl border border-border/80 bg-background/70 p-3 text-center text-xs"
                  >
                    <div className="mx-auto flex size-14 items-center justify-center rounded-2xl border border-primary/35 bg-accent/60">
                      <SparklesIcon className="size-6 text-primary" aria-hidden="true" />
                    </div>
                    <p className="font-medium text-foreground">{asset.name}</p>
                    <p className="font-mono text-[10px] text-muted-foreground">{asset.route}</p>
                    <Badge variant="outline" className="mx-auto font-mono text-[10px]">
                      {asset.tag}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : (
            <div className="relative grid gap-3">
              {/* Interactive Static HTML Mock of the Bakery Order Web App */}
              <div
                className={
                  store.commentingMode
                    ? "rounded-xl border-2 border-dashed border-primary/65 bg-card p-4 transition-colors"
                    : "rounded-xl border border-border bg-card p-4"
                }
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      Static HTML Mock · v3
                    </Badge>
                    <h2 className="type-display mt-1 text-xl text-foreground">Hearth &amp; Crumb Morning Orders</h2>
                    <p className="text-xs text-muted-foreground">
                      Prompt pinned: <span className="font-medium text-foreground">{store.pinnedPrompt}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {store.commentingMode ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => startPin("bakery-hero", "Bakery Hero Header", 72, 16)}
                      >
                        Pin hero
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setRemovedPromo((v) => !v)}
                    >
                      {removedPromo ? "Restore v2 promo" : "Remove promo (orphan test)"}
                    </Button>
                  </div>
                </div>
                {!removedPromo ? (
                  <div className="mt-2 rounded-lg border border-border bg-muted/45 px-3 py-1.5 text-xs text-muted-foreground">
                    v2 Legacy Promo Banner — Free butter with 2 loaves
                  </div>
                ) : null}
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <div
                  className={
                    store.commentingMode
                      ? "grid gap-2 rounded-xl border-2 border-dashed border-primary/65 bg-card p-3.5"
                      : "grid gap-2 rounded-xl border border-border bg-card p-3.5"
                  }
                >
                  <div className="flex items-center justify-between">
                    <h3 className="type-strong text-xs text-foreground">Daily Bake Menu</h3>
                    {store.commentingMode ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => startPin("daily-menu", "Daily Bake Menu", 28, 52)}
                      >
                        Pin menu
                      </Button>
                    ) : (
                      <Badge variant="outline" className="font-mono text-[10px]">
                        /order/loafCount = {store.a2uiDataModel.loafCount}
                      </Badge>
                    )}
                  </div>
                  {[
                    { name: "Country Sourdough", price: "$8", left: "9 left" },
                    { name: "Cardamom Knot", price: "$5", left: "14 left" },
                    { name: "Seeded Rye Boule", price: "$9", left: "4 left" },
                  ].map((loaf) => (
                    <div
                      key={loaf.name}
                      className="flex items-center justify-between rounded-lg border border-border/75 bg-background/60 px-2.5 py-2 text-xs"
                    >
                      <div>
                        <p className="font-medium text-foreground">{loaf.name}</p>
                        <p className="font-mono text-[10px] text-muted-foreground">{loaf.left}</p>
                      </div>
                      <span className="type-mono-num text-foreground">{loaf.price}</span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between pt-1 text-xs">
                    <span className="text-muted-foreground">Loaf quantity (live A2UI model)</span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-xs"
                        aria-label="Decrease loaf count"
                        onClick={() =>
                          updateSpike((cur) => ({
                            ...cur,
                            a2uiDataModel: {
                              ...cur.a2uiDataModel,
                              loafCount: Math.max(1, cur.a2uiDataModel.loafCount - 1),
                            },
                          }))
                        }
                      >
                        −
                      </Button>
                      <span className="type-mono-num w-5 text-center">{store.a2uiDataModel.loafCount}</span>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-xs"
                        aria-label="Increase loaf count"
                        onClick={() =>
                          updateSpike((cur) => ({
                            ...cur,
                            a2uiDataModel: {
                              ...cur.a2uiDataModel,
                              loafCount: cur.a2uiDataModel.loafCount + 1,
                            },
                          }))
                        }
                      >
                        +
                      </Button>
                    </div>
                  </div>
                </div>

                <div
                  className={
                    store.commentingMode
                      ? "grid gap-2 rounded-xl border-2 border-dashed border-primary/65 bg-card p-3.5"
                      : "grid gap-2 rounded-xl border border-border bg-card p-3.5"
                  }
                >
                  <div className="flex items-center justify-between">
                    <h3 className="type-strong text-xs text-foreground">Pickup Window (A2UI Reactive)</h3>
                    {store.commentingMode ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => startPin("pickup-slots", "Pickup Window Selector", 74, 52)}
                      >
                        Pin slots
                      </Button>
                    ) : null}
                  </div>
                  <ClarifyChoice
                    prompt="Choose morning oven batch"
                    value={store.a2uiDataModel.pickupWindow}
                    options={[
                      { id: "07:30", label: "07:30 Early Batch", detail: "6 loaves remaining · warm from hearth" },
                      { id: "09:00", label: "09:00 Mid-Morning", detail: "12 loaves remaining · recommended" },
                      { id: "11:00", label: "11:00 Late Morning", detail: "8 loaves remaining" },
                    ]}
                    onSelect={(windowId) =>
                      updateSpike((cur) => ({
                        ...cur,
                        a2uiDataModel: { ...cur.a2uiDataModel, pickupWindow: windowId },
                      }))
                    }
                  />
                  <div className="flex items-center justify-between rounded-lg border border-border/75 bg-background/60 px-2.5 py-2 text-xs">
                    <span>SMS pickup ready alert</span>
                    <Switch
                      checked={store.a2uiDataModel.smsReminder}
                      onCheckedChange={(checked) =>
                        updateSpike((cur) => ({
                          ...cur,
                          a2uiDataModel: { ...cur.a2uiDataModel, smsReminder: checked },
                        }))
                      }
                      aria-label="SMS pickup ready alert"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/35 bg-accent/45 px-3.5 py-2.5 text-xs">
                <div>
                  <span className="type-strong text-foreground">
                    Order ready for {store.a2uiDataModel.pickupWindow} · {store.a2uiDataModel.loafCount} loaves ($
                    {store.a2uiDataModel.loafCount * 8})
                  </span>
                  <p className="text-[11px] text-muted-foreground">
                    One primary next step (ISS-119): inspect the interactive build inside Live Preview.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => updateSpike((cur) => ({ ...cur, activeCanvas: "preview", stageStep: "review" }))}
                >
                  <EyeIcon className="size-3.5" aria-hidden="true" />
                  <span>Open Live Preview</span>
                </Button>
              </div>

              {/* Floating Pin Markers on Design Mock */}
              {designPins.map((pin, idx) => (
                <Button
                  key={pin.id}
                  type="button"
                  size="icon-xs"
                  variant={pin.status === "resolved" ? "secondary" : "default"}
                  aria-label={`Pinned comment ${idx + 1} on ${pin.targetLabel}`}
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
                  {idx + 1}
                </Button>
              ))}
            </div>
          )}

          {composerTarget ? (
            <div className="grid gap-2 rounded-xl border border-primary bg-card p-3 shadow-md">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">Pin comment to {composerTarget.label}</span>
                <Button type="button" variant="ghost" size="icon-xs" aria-label="Close composer" onClick={() => setComposerTarget(null)}>
                  <XIcon className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
              <Input
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Write a review note that stays anchored across versions…"
                aria-label="Pinned comment body"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="xs" onClick={() => setComposerTarget(null)}>
                  Cancel
                </Button>
                <Button type="button" size="xs" onClick={commitPin}>
                  Pin comment
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Right Column: SI A2UI Stream Parts (Accept / Edit / Reject) + Reactive A2UI Data Model (ISS-119, ISS-164) */}
        <div className="flex flex-col gap-3">
          <QuestionCard
            eyebrow={store.siOnline ? "A2UI / AG-UI Stream (ISS-119)" : "Offline Fallback Active"}
            question="SI-drawn canvas parts"
            footer={
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => updateSpike((cur) => ({ ...cur, activeCanvas: "freehand" }))}
              >
                Switch to Freehand sketch
              </Button>
            }
          >
            <div className="grid gap-2">
              {store.streamParts.map((part) => (
                <div key={part.id} className="grid gap-1.5 rounded-xl border border-border/80 bg-background/70 p-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">{part.title}</span>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {part.sheet} · {part.status}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground">{part.summary}</p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <Button type="button" variant={part.status === "accepted" ? "default" : "outline"} size="xs" onClick={() => setPartStatus(part.id, "accepted")}>
                      <CheckIcon className="size-3" aria-hidden="true" />
                      <span>Accept</span>
                    </Button>
                    <Button type="button" variant="outline" size="xs" onClick={() => setPartStatus(part.id, "edited")}>
                      <Edit3Icon className="size-3" aria-hidden="true" />
                      <span>Edit</span>
                    </Button>
                    <Button type="button" variant="ghost" size="xs" onClick={() => setPartStatus(part.id, "rejected")}>
                      Reject
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </QuestionCard>

          <Card className="bg-card shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center justify-between text-xs">
                <span>Reactive A2UI Data Model (ISS-164)</span>
                <Badge variant="secondary" className="font-mono text-[10px]">
                  ui-sdk bridge
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-xs">
              <Input
                value={store.a2uiDataModel.dietaryNote}
                onChange={(e) =>
                  updateSpike((cur) => ({
                    ...cur,
                    a2uiDataModel: { ...cur.a2uiDataModel, dietaryNote: e.target.value },
                  }))
                }
                aria-label="Dietary bag note"
              />
              <pre className="type-log overflow-x-auto rounded-lg border border-border/75 bg-background/70 p-2 text-[11px] text-foreground">
                {JSON.stringify(store.a2uiDataModel, null, 2)}
              </pre>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
