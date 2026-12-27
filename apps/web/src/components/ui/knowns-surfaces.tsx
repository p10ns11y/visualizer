import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircle2Icon,
  FolderUpIcon,
  GlobeIcon,
  MessageSquareIcon,
  MicIcon,
  MicOffIcon,
  MousePointer2Icon,
  PhoneOffIcon,
  PinIcon,
  RotateCwIcon,
  SearchIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { wrapSvgLabel } from "@/lib/pretextLayout";
import { cn } from "@/lib/utils";
import { Badge } from "./badge";
import { Button } from "./button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./dialog";
import { StatusDot, type StatusTone } from "./knowns-agent";

/* ── CommandMenu (adapted from Knowns UI MIT: command-menu) ── */
export type CommandMenuAction = {
  id: string;
  group: string;
  label: string;
  shortcut?: string;
  issueRef?: string;
  onSelect: () => void;
};

export function CommandMenu({
  open,
  onOpenChange,
  actions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actions: readonly CommandMenuAction[];
}) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q) ||
        (a.issueRef && a.issueRef.toLowerCase().includes(q)),
    );
  }, [actions, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, CommandMenuAction[]>();
    for (const item of filtered) {
      const list = map.get(item.group) ?? [];
      list.push(item);
      map.set(item.group, list);
    }
    return [...map.entries()];
  }, [filtered]);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-0 overflow-hidden p-0">
        <DialogHeader className="sr-only">
          <DialogTitle>Command menu</DialogTitle>
          <DialogDescription>Jump to any canvas, session flow, or issue workspace.</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 border-b border-border px-3.5 py-2.5">
          <SearchIcon className="size-4 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search commands, canvases, or issue numbers (#118, #216)…"
            aria-label="Search commands"
            autoFocus
            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <DialogClose
            render={
              <Button type="button" variant="ghost" size="xs" className="gap-1 font-mono text-[10px]">
                <span>Esc</span>
                <XIcon className="size-3" aria-hidden="true" />
              </Button>
            }
          />
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {grouped.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">No matching commands.</p>
          ) : (
            grouped.map(([group, items]) => (
              <div key={group} className="mb-2 last:mb-0">
                <p className="type-eyebrow px-2.5 py-1 text-muted-foreground">{group}</p>
                <div className="grid gap-0.5">
                  {items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onOpenChange(false);
                        item.onSelect();
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent/70 focus-visible:bg-accent/70 focus-visible:outline-none"
                    >
                      <span className="truncate font-medium">{item.label}</span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {item.issueRef ? (
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {item.issueRef}
                          </Badge>
                        ) : null}
                        {item.shortcut ? (
                          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                            {item.shortcut}
                          </kbd>
                        ) : null}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ── DeviceFrame (adapted from Knowns UI MIT: device-frame, VIS-12) ── */
export type DeviceFrameTab = { id: string; title: string; url: string };

export function DeviceFrame({
  tabs,
  activeTabId,
  onSelectTab,
  url,
  onNavigate,
  onBack,
  onForward,
  onReload,
  canBack = false,
  canForward = false,
  viewport = "desktop",
  onViewportChange,
  liveBadge = "Live Preview",
  children,
  className,
}: {
  tabs: readonly DeviceFrameTab[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  url: string;
  onNavigate?: (url: string) => void;
  onBack?: () => void;
  onForward?: () => void;
  onReload?: () => void;
  canBack?: boolean;
  canForward?: boolean;
  viewport?: "desktop" | "tablet" | "mobile";
  onViewportChange?: (vp: "desktop" | "tablet" | "mobile") => void;
  liveBadge?: string;
  children: ReactNode;
  className?: string;
}) {
  const [draftUrl, setDraftUrl] = useState(url);
  useEffect(() => setDraftUrl(url), [url]);

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-muted/55 px-2.5 py-1.5">
        <div role="tablist" aria-label="Browser tabs" className="flex min-w-0 items-center gap-1 overflow-x-auto">
          {tabs.map((tab) => {
            const active = tab.id === activeTabId;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectTab(tab.id)}
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs transition-colors",
                  active
                    ? "border border-border bg-card font-medium text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <GlobeIcon className="size-3 text-primary" aria-hidden="true" />
                <span className="truncate">{tab.title}</span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-1.5">
          <StatusDot tone="online" label={liveBadge} />
          {onViewportChange ? (
            <div role="group" aria-label="Frame viewport" className="inline-flex rounded-lg border border-border bg-card p-0.5">
              {(["desktop", "tablet", "mobile"] as const).map((vp) => (
                <button
                  key={vp}
                  type="button"
                  aria-pressed={viewport === vp}
                  onClick={() => onViewportChange(vp)}
                  className={cn(
                    "rounded-md px-2 py-0.5 text-[11px] capitalize transition-colors",
                    viewport === vp ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {vp}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
      <div className="flex items-center gap-1.5 border-b border-border/75 bg-background/70 px-2.5 py-1.5">
        <Button type="button" variant="ghost" size="icon-xs" aria-label="Back" disabled={!canBack} onClick={onBack}>
          <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
        </Button>
        <Button type="button" variant="ghost" size="icon-xs" aria-label="Forward" disabled={!canForward} onClick={onForward}>
          <ArrowRightIcon className="size-3.5" aria-hidden="true" />
        </Button>
        <Button type="button" variant="ghost" size="icon-xs" aria-label="Reload preview" onClick={onReload}>
          <RotateCwIcon className="size-3.5" aria-hidden="true" />
        </Button>
        <form
          className="min-w-0 flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            onNavigate?.(draftUrl);
          }}
        >
          <input
            type="text"
            value={draftUrl}
            onChange={(e) => setDraftUrl(e.target.value)}
            aria-label="Preview address bar"
            className="w-full rounded-lg border border-input bg-card px-2.5 py-1 font-mono text-xs text-foreground focus:border-primary focus:outline-none"
          />
        </form>
      </div>
      <div className="flex min-h-0 flex-1 justify-center overflow-auto bg-muted/25 p-3">
        <div
          className={cn(
            "relative flex min-h-full flex-col overflow-hidden rounded-xl border border-border/85 bg-card shadow-sm transition-all duration-200",
            viewport === "desktop" && "w-full",
            viewport === "tablet" && "w-full max-w-[768px]",
            viewport === "mobile" && "w-full max-w-[390px]",
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

/* ── CommentThread (adapted from Knowns UI MIT: comment) ── */
export type CommentRecord = {
  id: string;
  targetId: string;
  targetLabel: string;
  surface: "design" | "preview" | "extension";
  author: string;
  roleLens?: string;
  body: string;
  version: string;
  status: "open" | "resolved" | "orphaned";
  timestamp: string;
  xPct: number;
  yPct: number;
  proof?: {
    url: string;
    selector: string;
    witnessWidth: number;
    violation: string;
  };
};

export function CommentThread({
  comment,
  onResolve,
  onRepin,
  onDelete,
  onJump,
  className,
}: {
  comment: CommentRecord;
  onResolve: (id: string) => void;
  onRepin?: (id: string) => void;
  onDelete: (id: string) => void;
  onJump?: (comment: CommentRecord) => void;
  className?: string;
}) {
  return (
    <article
      data-gem={comment.status === "orphaned" ? "topaz" : comment.status === "resolved" ? "emerald" : "sapphire"}
      className={cn(
        "grid gap-2 rounded-xl border border-gem/45 bg-card p-3 text-xs shadow-xs",
        comment.status === "resolved" && "opacity-75",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <MessageSquareIcon className="size-3.5 shrink-0 text-gem" aria-hidden="true" />
          <span className="truncate font-medium text-foreground">{comment.author}</span>
          {comment.roleLens ? (
            <Badge variant="secondary" className="font-mono text-[10px]">
              {comment.roleLens}
            </Badge>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          <Badge variant="outline" className="font-mono text-[10px]">
            {comment.version}
          </Badge>
          {comment.status === "orphaned" ? (
            <Badge variant="destructive" className="font-mono text-[10px]">
              Orphaned
            </Badge>
          ) : null}
        </div>
      </div>
      <p className="text-foreground">{comment.body}</p>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span className="truncate font-mono">
          #{comment.targetId} · {comment.targetLabel}
        </span>
        <span>{comment.timestamp}</span>
      </div>
      {comment.proof ? (
        <div className="rounded-lg border border-border/75 bg-muted/45 px-2.5 py-1.5 font-mono text-[10px] text-foreground">
          layout-prover · {comment.proof.witnessWidth}px · {comment.proof.selector} — {comment.proof.violation}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        {onJump ? (
          <Button type="button" variant="outline" size="xs" onClick={() => onJump(comment)}>
            <PinIcon className="size-3" aria-hidden="true" />
            <span>Focus</span>
          </Button>
        ) : null}
        {comment.status === "orphaned" && onRepin ? (
          <Button type="button" size="xs" onClick={() => onRepin(comment.id)}>
            Re-pin
          </Button>
        ) : (
          <Button type="button" variant="outline" size="xs" onClick={() => onResolve(comment.id)}>
            <CheckCircle2Icon className="size-3" aria-hidden="true" />
            <span>{comment.status === "resolved" ? "Reopen" : "Resolve"}</span>
          </Button>
        )}
        <Button type="button" variant="ghost" size="xs" aria-label="Delete comment" onClick={() => onDelete(comment.id)}>
          <Trash2Icon className="size-3" aria-hidden="true" />
        </Button>
      </div>
    </article>
  );
}

/* ── CallOverlay (adapted from Knowns UI MIT: call-overlay, #96 & #193) ── */
export function CallOverlay({
  open,
  muted,
  onToggleMute,
  onHangUp,
  transcript,
  onQuickCommand,
}: {
  open: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onHangUp: () => void;
  transcript: string;
  onQuickCommand: (phrase: string) => void;
}) {
  if (!open) return null;
  const phrases = [
    "Keep prompt pinned and move to Preview",
    "Pin a designer comment on pickup slots",
    "Open Flow Graph and assign Claude to Verify",
  ];
  return (
    <aside
      aria-label="Hands-off voice session"
      data-gem="rosequartz"
      className="fixed right-4 bottom-24 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-gem/60 bg-card/95 p-4 shadow-lg backdrop-blur"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="size-2.5 animate-pulse rounded-full bg-gem" aria-hidden="true" />
          <span className="type-strong text-xs text-foreground">Hands-Off Voice</span>
        </div>
        <Badge variant="outline" className="font-mono text-[10px]">
          {muted ? "Muted" : "Listening"}
        </Badge>
      </div>
      <div className="my-3 flex h-8 items-center justify-center gap-1" aria-hidden="true">
        {[14, 24, 18, 30, 22, 28, 16, 26, 20, 12].map((h, i) => (
          <span
            key={i}
            className={cn("w-1 rounded-full bg-gem/80 transition-all", muted ? "h-1.5 opacity-40" : "animate-pulse")}
            style={{ height: muted ? "6px" : `${h}px` }}
          />
        ))}
      </div>
      <p role="status" aria-live="polite" className="rounded-xl border border-border/75 bg-background/70 px-3 py-2 text-xs text-foreground">
        {transcript}
      </p>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {phrases.map((phrase) => (
          <Button
            key={phrase}
            type="button"
            variant="outline"
            size="xs"
            onClick={() => onQuickCommand(phrase)}
            className="h-auto py-1 text-left text-[11px] whitespace-normal"
          >
            “{phrase}”
          </Button>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/70 pt-2.5">
        <Button type="button" variant="outline" size="sm" onClick={onToggleMute} className="min-h-10 flex-1">
          {muted ? <MicOffIcon className="size-4" aria-hidden="true" /> : <MicIcon className="size-4" aria-hidden="true" />}
          <span>{muted ? "Unmute" : "Mute"}</span>
        </Button>
        <Button type="button" variant="destructive" size="sm" onClick={onHangUp} className="min-h-10 flex-1">
          <PhoneOffIcon className="size-4" aria-hidden="true" />
          <span>End voice</span>
        </Button>
      </div>
    </aside>
  );
}

/* ── AgentCursors (adapted from Knowns UI MIT: agent-cursors) ── */
export type AgentCursorItem = {
  id: string;
  label: string;
  gem: string;
  xPct: number;
  yPct: number;
  action: string;
};

export function AgentCursors({ cursors }: { cursors: readonly AgentCursorItem[] }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {cursors.map((c) => (
        <div
          key={c.id}
          data-gem={c.gem}
          className="absolute flex items-center gap-1 transition-all duration-500 ease-(--ease-gem)"
          style={{ left: `${c.xPct}%`, top: `${c.yPct}%` }}
        >
          <MousePointer2Icon className="size-4 fill-gem text-gem drop-shadow-xs" />
          <span className="rounded-full border border-gem/60 bg-card/95 px-2 py-0.5 font-mono text-[10px] font-medium text-foreground shadow-xs">
            {c.label} · {c.action}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ── FileDrop & SetupWizard (adapted from Knowns UI MIT: file-drop, setup-wizard) ── */
export function FileDrop({
  onSelectFolder,
  selectedPath,
  className,
}: {
  onSelectFolder: (folderPath: string) => void;
  selectedPath?: string;
  className?: string;
}) {
  const presets = [
    { path: "~/projects/bakery-orders", label: "bakery-orders (Vite + React + .elyx)" },
    { path: "~/projects/inventory-api", label: "inventory-api (Node + no design files)" },
  ];
  return (
    <div className={cn("grid gap-2.5 rounded-xl border border-dashed border-border bg-muted/25 p-4 text-center", className)}>
      <FolderUpIcon className="mx-auto size-6 text-primary" aria-hidden="true" />
      <div className="grid gap-0.5">
        <p className="type-strong text-xs text-foreground">Connect a local project folder</p>
        <p className="text-xs text-muted-foreground">
          Opening inspects files strictly inside the sandbox boundary and never runs a dev server until you click Preview.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {presets.map((p) => (
          <Button
            key={p.path}
            type="button"
            variant={selectedPath === p.path ? "default" : "outline"}
            size="sm"
            onClick={() => onSelectFolder(p.path)}
          >
            {p.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function SetupWizard({
  open,
  onOpenChange,
  onComplete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: (result: { folderPath: string; designSource: string; startPreviewOnDemand: boolean }) => void;
}) {
  const [step, setStep] = useState(0);
  const [folderPath, setFolderPath] = useState("~/projects/bakery-orders");
  const [designSource, setDesignSource] = useState(".elyx screens detected");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="type-display text-lg">Open folder &amp; project import</DialogTitle>
          <DialogDescription>
            Connect any local folder into Visualizer with read-only inspection and opt-in preview.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 py-2">
          <div className="flex items-center gap-2 text-xs">
            {["1. Choose folder", "2. Reflect design", "3. Sandbox check"].map((label, idx) => (
              <Badge key={label} variant={step === idx ? "default" : "outline"} className="font-mono text-[10px]">
                {label}
              </Badge>
            ))}
          </div>
          {step === 0 ? (
            <FileDrop selectedPath={folderPath} onSelectFolder={setFolderPath} />
          ) : step === 1 ? (
            <div className="grid gap-2 rounded-xl border border-border bg-background/60 p-3 text-xs">
              <p className="font-medium text-foreground">Detected in {folderPath}</p>
              <div className="grid gap-1.5">
                {[
                  ".elyx screens detected (design/screens/bakery.elyx)",
                  "Link Figma design file (read-only)",
                  "Generate static HTML mock from text spec",
                ].map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={designSource === opt}
                    onClick={() => setDesignSource(opt)}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-left transition-colors",
                      designSource === opt ? "border-primary bg-accent/60 text-foreground" : "border-border bg-card text-muted-foreground",
                    )}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid gap-2 rounded-xl border border-border bg-background/60 p-3 text-xs">
              <p className="font-medium text-foreground">Non-disableable sandbox scope confirmed</p>
              <p className="text-muted-foreground">
                Reads are confined to <code className="font-mono">{folderPath}</code> via <code className="font-mono">createSandboxBoundary</code>. Any crossing outside this folder is labeled <code className="font-mono">outside</code> and requires explicit confirmation.
              </p>
            </div>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>
            Back
          </Button>
          {step < 2 ? (
            <Button type="button" size="sm" onClick={() => setStep((s) => s + 1)}>
              Next
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                onComplete({ folderPath, designSource, startPreviewOnDemand: false });
                onOpenChange(false);
                setStep(0);
              }}
            >
              Connect project
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ── OnboardingChecklist (adapted from Knowns UI MIT: onboarding-checklist) ── */
export type ChecklistStep = { id: string; label: string; done: boolean; onRun?: () => void };

export function OnboardingChecklist({
  title,
  items,
  className,
}: {
  title: string;
  items: readonly ChecklistStep[];
  className?: string;
}) {
  const completed = items.filter((i) => i.done).length;
  return (
    <section className={cn("grid gap-2 rounded-xl border border-border bg-card p-3 text-xs", className)}>
      <div className="flex items-center justify-between">
        <span className="type-strong text-foreground">{title}</span>
        <span className="type-mono-num text-[11px] text-muted-foreground">
          {completed}/{items.length} ready
        </span>
      </div>
      <ul className="grid gap-1.5">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={item.onRun}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/60 px-2.5 py-1.5 text-left transition-colors hover:border-primary/45"
            >
              <span className="flex items-center gap-2">
                <CheckCircle2Icon
                  className={cn("size-3.5", item.done ? "text-primary" : "text-muted-foreground/45")}
                  aria-hidden="true"
                />
                <span className={cn(item.done && "line-through text-muted-foreground")}>{item.label}</span>
              </span>
              <span className="font-mono text-[10px] text-muted-foreground">{item.done ? "Done" : "Open"}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ── ResizableSplit (adapted from Knowns UI MIT: resizable) ── */
export function ResizableSplit({
  left,
  right,
  initialPct = 62,
  minPct = 35,
  maxPct = 78,
  className,
}: {
  left: ReactNode;
  right: ReactNode;
  initialPct?: number;
  minPct?: number;
  maxPct?: number;
  className?: string;
}) {
  const [pct, setPct] = useState(initialPct);
  const containerRef = useRef<HTMLDivElement>(null);

  const onPointerDown = () => {
    const onMove = (e: PointerEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const next = ((e.clientX - rect.left) / rect.width) * 100;
      setPct(Math.max(minPct, Math.min(maxPct, Math.round(next))));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div ref={containerRef} className={cn("flex min-h-0 flex-1 flex-col gap-2 lg:flex-row lg:gap-0", className)}>
      <div className="flex min-h-0 min-w-0 flex-col lg:pr-2" style={{ flexBasis: `${pct}%`, flexGrow: 1 }}>
        {left}
      </div>
      <button
        type="button"
        aria-label="Resize split panes"
        onPointerDown={onPointerDown}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setPct((p) => Math.max(minPct, p - 4));
          if (e.key === "ArrowRight") setPct((p) => Math.min(maxPct, p + 4));
        }}
        className="hidden w-2 shrink-0 cursor-col-resize items-center justify-center rounded-full hover:bg-border/60 focus-visible:bg-primary/30 focus-visible:outline-none lg:flex"
      >
        <span className="h-10 w-0.5 rounded-full bg-border" aria-hidden="true" />
      </button>
      <div className="flex min-h-0 min-w-0 flex-col lg:pl-2" style={{ flexBasis: `${100 - pct}%`, flexGrow: 0 }}>
        {right}
      </div>
    </div>
  );
}

/* ── AgentLanes / AgentFleet / AgentMonitor / AgentGraph (adapted from Knowns UI MIT) ── */
export type SdlcRoleLane = {
  id: string;
  role: string;
  model: string;
  modelVersion: string;
  hostAlias: string;
  status: StatusTone;
  startedAt: string;
  outputSummary: string;
  gem: string;
};

export function AgentLanes({
  lanes,
  selectedRoleId,
  onSelectRole,
  onChangeModel,
  modelOptions,
  className,
}: {
  lanes: readonly SdlcRoleLane[];
  selectedRoleId?: string;
  onSelectRole: (roleId: string) => void;
  onChangeModel?: (roleId: string, nextModel: string) => void;
  modelOptions?: readonly string[];
  className?: string;
}) {
  return (
    <div className={cn("grid gap-2 sm:grid-cols-2", className)}>
      {lanes.map((lane) => {
        const active = selectedRoleId === lane.id;
        return (
          <div
            key={lane.id}
            data-gem={lane.gem}
            className={cn(
              "grid gap-2 rounded-xl border p-3 text-xs transition-colors",
              active ? "border-gem bg-gem-wash/60 shadow-xs" : "border-border bg-card",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="type-strong text-foreground">{lane.role}</span>
              <StatusDot tone={lane.status} label={lane.status} />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-muted-foreground">
              <span>{lane.hostAlias}</span>
              <span>·</span>
              <span>{lane.startedAt}</span>
            </div>
            {onChangeModel && modelOptions ? (
              <label className="grid gap-1">
                <span className="sr-only">Model for {lane.role}</span>
                <select
                  value={lane.model}
                  onChange={(e) => onChangeModel(lane.id, e.target.value)}
                  className="rounded-lg border border-input bg-background px-2 py-1 font-mono text-[11px] text-foreground"
                >
                  {modelOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <Badge variant="secondary" className="w-fit font-mono text-[10px]">
                {lane.model} ({lane.modelVersion})
              </Badge>
            )}
            <p className="text-muted-foreground">{lane.outputSummary}</p>
            <Button type="button" variant="outline" size="xs" onClick={() => onSelectRole(lane.id)} className="w-fit">
              Open live ACP stream
            </Button>
          </div>
        );
      })}
    </div>
  );
}

export function AgentMonitor({
  activeCount,
  idleTeardownSec,
  permissionLocked,
  onTeardownIdle,
  className,
}: {
  activeCount: number;
  idleTeardownSec: number;
  permissionLocked: boolean;
  onTeardownIdle: () => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs", className)}>
      <div className="flex flex-wrap items-center gap-3">
        <StatusDot tone={activeCount > 0 ? "running" : "idle"} label={`${activeCount} active harness`} />
        <span className="font-mono text-[11px] text-muted-foreground">
          Idle teardown: {idleTeardownSec}s
        </span>
        <Badge variant="outline" className="font-mono text-[10px]">
          {permissionLocked ? "Turn permission locked" : "Mode editable between turns"}
        </Badge>
      </div>
      <Button type="button" variant="ghost" size="xs" onClick={onTeardownIdle}>
        Sweep idle services
      </Button>
    </div>
  );
}

export type FlowGraphNode = {
  id: string;
  title: string;
  subtitle: string;
  layer: "SI" | "Deterministic" | "Decision Model" | "Human";
  x: number;
  y: number;
  w: number;
};

export type FlowGraphEdge = {
  id: string;
  from: string;
  to: string;
  label: string;
  dashed?: boolean;
};

/* Uses @chenglou/pretext via wrapSvgLabel to lay out multiline SVG node text cleanly without DOM reflows. */
export function AgentGraph({
  nodes,
  edges,
  selectedId,
  onSelect,
  className,
}: {
  nodes: readonly FlowGraphNode[];
  edges: readonly FlowGraphEdge[];
  selectedId?: string;
  onSelect?: (node: FlowGraphNode) => void;
  className?: string;
}) {
  const laidOut = useMemo(() => {
    return nodes.map((node) => {
      const titleWrap = wrapSvgLabel(node.title, node.w - 24, '600 12px "Inter Variable", sans-serif', 16);
      const subWrap = wrapSvgLabel(node.subtitle, node.w - 24, '400 11px "Inter Variable", sans-serif', 14);
      const h = 28 + titleWrap.height + subWrap.height + 16;
      return { node, titleLines: titleWrap.lines, subLines: subWrap.lines, h };
    });
  }, [nodes]);

  const byId = useMemo(() => new Map(laidOut.map((item) => [item.node.id, item])), [laidOut]);

  return (
    <div className={cn("overflow-auto rounded-xl border border-border bg-background/60 p-3", className)}>
      <div className="mb-2 flex items-center justify-between text-xs">
        <span className="type-eyebrow text-muted-foreground">Interconnected Flow &amp; Constraint Graph</span>
        <Badge variant="outline" className="font-mono text-[10px]">
          @chenglou/pretext SVG text layout
        </Badge>
      </div>
      <svg
        viewBox="0 0 860 320"
        role="img"
        aria-label="Interconnected SI, Deterministic, and Decision Model flow graph"
        className="h-auto w-full min-w-[640px]"
      >
        <defs>
          <marker id="spike-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" className="fill-muted-foreground" />
          </marker>
        </defs>
        {edges.map((edge) => {
          const from = byId.get(edge.from);
          const to = byId.get(edge.to);
          if (!from || !to) return null;
          const x1 = from.node.x + from.node.w;
          const y1 = from.node.y + from.h / 2;
          const x2 = to.node.x;
          const y2 = to.node.y + to.h / 2;
          const mx = (x1 + x2) / 2;
          return (
            <g key={edge.id}>
              <path
                d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
                fill="none"
                strokeWidth="1.75"
                strokeDasharray={edge.dashed ? "5 4" : undefined}
                markerEnd="url(#spike-arrow)"
                className="stroke-muted-foreground/75"
              />
              <text
                x={mx}
                y={(y1 + y2) / 2 - 6}
                textAnchor="middle"
                className="fill-muted-foreground font-mono text-[10px]"
              >
                {edge.label}
              </text>
            </g>
          );
        })}
        {laidOut.map(({ node, titleLines, subLines, h }) => {
          const selected = selectedId === node.id;
          return (
            <g
              key={node.id}
              transform={`translate(${node.x}, ${node.y})`}
              role="button"
              tabIndex={0}
              aria-label={`${node.title} (${node.layer})`}
              onClick={() => onSelect?.(node)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect?.(node);
                }
              }}
              className="cursor-pointer focus:outline-none"
            >
              <rect
                width={node.w}
                height={h}
                rx="12"
                className={cn(
                  "fill-card transition-colors",
                  selected ? "stroke-primary stroke-2" : "stroke-border stroke-[1.25]",
                )}
              />
              <text x="12" y="17" className="fill-primary font-mono text-[9px] font-medium uppercase tracking-wider">
                {node.layer}
              </text>
              {titleLines.map((line, i) => (
                <text key={`t-${i}`} x="12" y={34 + i * 16} className="fill-foreground text-[12px] font-semibold">
                  {line}
                </text>
              ))}
              {subLines.map((line, i) => (
                <text
                  key={`s-${i}`}
                  x="12"
                  y={36 + titleLines.length * 16 + i * 14}
                  className="fill-muted-foreground text-[11px]"
                >
                  {line}
                </text>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
