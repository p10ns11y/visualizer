import type { ElyxDiagnosticsResponse, ElyxHitboxLayer } from "@p10ns11y/sdk";
import {
  CheckIcon,
  ChevronDownIcon,
  Code2Icon,
  ComponentIcon,
  CopyIcon,
  FileCodeIcon,
  LayersIcon,
  MinusIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  XIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchElyxDiagnostics,
  fetchElyxTokens,
  fetchElyxTree,
  renderElyxFile,
  type ElyxRenderSuccess,
} from "@/lib/elyxClient";
import { cn } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  ErrorFallbackCard,
  MonoLabel,
  Popover,
  PopoverContent,
  PopoverTrigger,
  StatusPill,
} from "@/ui";

export type ElyxAnnotatePayload = {
  file: string;
  dataURL: string;
  width: number;
  height: number;
};

export type ElyxCanvasProps = {
  files: string[];
  activeFile: string;
  activeRef?: string;
  appearance: "light" | "dark";
  themeOverride?: "light" | "dark";
  availableContexts?: Record<string, string[]>;
  zen?: boolean;
  onSelectFile: (file: string) => void;
  onAnnotateInSketch: (payload: ElyxAnnotatePayload) => void;
  onStatus?: (message: string) => void;
};

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 3;
const DEFAULT_WIDTH = 1280;
const DEFAULT_HEIGHT = 800;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  ) {
    return true;
  }
  return Boolean(target.closest('[contenteditable="true"], [contenteditable=""], [role="textbox"]'));
}

function basenameOf(filePath: string): string {
  const parts = filePath.split("/");
  return parts[parts.length - 1] || filePath;
}

function formatCodeLink(code: NonNullable<NonNullable<ElyxHitboxLayer["meta"]>["code"]>): string {
  if (typeof code === "string") return code;
  const base = [code.file, code.symbol ? `#${code.symbol}` : ""].filter(Boolean).join("");
  const withLine = code.line ? `${base}:${code.line}` : base;
  return withLine || "Linked code";
}

function compactPath(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const parts = normalized.split("/").filter(Boolean);
  if (parts.length <= 2) return normalized;
  return parts.slice(-2).join("/");
}

function formatInstanceOf(instanceOf: NonNullable<ElyxHitboxLayer["instanceOf"]>): string {
  const file = instanceOf.file ? compactPath(instanceOf.file) : "";
  const symbol = instanceOf.symbol ?? "";
  if (file && symbol) return `${file}#${symbol}`;
  return file || symbol || "Component instance";
}

function deriveCanvasDimensions(
  naturalSize: { width: number; height: number } | null,
  hitboxes: readonly ElyxHitboxLayer[],
): { width: number; height: number } {
  const root = hitboxes[0]?.absoluteBounds;
  if (root && root.width > 0 && root.height > 0) {
    return { width: root.width, height: root.height };
  }
  if (naturalSize && naturalSize.width > 0 && naturalSize.height > 0) {
    return naturalSize;
  }
  let maxX = 0;
  let maxY = 0;
  for (const box of hitboxes) {
    maxX = Math.max(maxX, box.absoluteBounds.x + box.absoluteBounds.width);
    maxY = Math.max(maxY, box.absoluteBounds.y + box.absoluteBounds.height);
  }
  if (maxX > 0 && maxY > 0) {
    return { width: Math.ceil(maxX), height: Math.ceil(maxY) };
  }
  return { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
}

export function ElyxCanvas({
  files,
  activeFile,
  activeRef,
  appearance,
  themeOverride,
  availableContexts,
  zen = false,
  onSelectFile,
  onAnnotateInSketch,
  onStatus,
}: ElyxCanvasProps) {
  const effectiveTheme = themeOverride ?? appearance;
  const [renderResult, setRenderResult] = useState<ElyxRenderSuccess | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [hitboxes, setHitboxes] = useState<ElyxHitboxLayer[]>([]);
  const [diagnostics, setDiagnostics] = useState<ElyxDiagnosticsResponse | null>(null);
  const [diagLoading, setDiagLoading] = useState<boolean>(false);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [hoveredLayerId, setHoveredLayerId] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });
  const [imgSize, setImgSize] = useState({ left: 0, top: 0, width: 0, height: 0 });
  const [fileMenuOpen, setFileMenuOpen] = useState(false);
  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const [selectedContextMap, setSelectedContextMap] = useState<Record<string, string>>({});
  const [copiedCode, setCopiedCode] = useState(false);
  const [resolvedCss, setResolvedCss] = useState<{
    layerId: string;
    loading: boolean;
    data?: unknown;
    error?: string;
  } | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const extraContextAxes = useMemo(
    () =>
      Object.entries(availableContexts ?? {}).filter(
        ([axis, values]) => axis !== "appearance" && axis !== "theme" && values.length > 0,
      ),
    [availableContexts],
  );

  const activeContextPairs = useMemo(
    () =>
      Object.entries(selectedContextMap)
        .filter(([, value]) => value.length > 0)
        .map(([axis, value]) => `${axis}=${value}`),
    [selectedContextMap],
  );
  const contextKey = activeContextPairs.join("|");

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const fitView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const zoomBy = useCallback((delta: number) => {
    setZoom((prev) => {
      const next = Math.round((prev + delta) * 100) / 100;
      return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    });
  }, []);

  useEffect(() => {
    if (!activeFile) {
      setRenderResult(null);
      setRenderError("No .elyx file selected.");
      setHitboxes([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    let active = true;

    setLoading(true);
    setRenderError(null);
    setSelectedLayerId(null);
    setResolvedCss(null);
    setNaturalSize(null);
    setDiagLoading(true);

    const contextsPayload = activeContextPairs.length > 0 ? activeContextPairs : undefined;

    void renderElyxFile(
      { file: activeFile, ref: activeRef, theme: effectiveTheme, contexts: contextsPayload },
      { signal: controller.signal },
    ).then((res) => {
      if (!active || controller.signal.aborted) return;
      if (res.ok) {
        setRenderResult(res);
        setRenderError(null);
        if (reloadNonce > 0) onStatus?.("");
      } else {
        setRenderResult(null);
        setRenderError(res.error);
      }
      setLoading(false);
    });

    void fetchElyxTree(
      { file: activeFile, ref: activeRef, depth: "full", theme: effectiveTheme, contexts: contextsPayload },
      { signal: controller.signal },
    ).then((res) => {
      if (!active || controller.signal.aborted) return;
      if (res.ok) {
        setHitboxes(res.hitboxes);
      } else {
        setHitboxes([]);
      }
    });

    void fetchElyxDiagnostics({ file: activeFile }, { signal: controller.signal }).then((res) => {
      if (!active || controller.signal.aborted) return;
      setDiagnostics(res);
      setDiagLoading(false);
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [activeFile, activeRef, effectiveTheme, contextKey, reloadNonce]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) return;
      if (event.key === "Escape" && selectedLayerId !== null) {
        event.preventDefault();
        setSelectedLayerId(null);
        return;
      }
      if (event.key === "0") {
        event.preventDefault();
        fitView();
        return;
      }
      if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        zoomBy(0.2);
        return;
      }
      if (event.key === "-") {
        event.preventDefault();
        zoomBy(-0.2);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedLayerId, fitView, zoomBy]);

  const selectedLayer = useMemo(
    () => (selectedLayerId ? (hitboxes.find((layer) => layer.id === selectedLayerId) ?? null) : null),
    [hitboxes, selectedLayerId],
  );
  const hoveredLayer = useMemo(
    () => (hoveredLayerId ? (hitboxes.find((layer) => layer.id === hoveredLayerId) ?? null) : null),
    [hitboxes, hoveredLayerId],
  );

  const visibleFiles = useMemo(() => {
    const screensAndFlows = files.filter((f) => /\/(screens|flows)\//i.test(f) && !/\/footer\.elyx$/i.test(f));
    if (screensAndFlows.length === 0) return files;
    if (activeFile && !screensAndFlows.includes(activeFile)) {
      return [activeFile, ...screensAndFlows];
    }
    return screensAndFlows;
  }, [files, activeFile]);

  const canvasDims = useMemo(() => deriveCanvasDimensions(naturalSize, hitboxes), [naturalSize, hitboxes]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const syncFrame = () => setFrameSize({ width: frame.clientWidth, height: frame.clientHeight });
    syncFrame();
    const observer = new ResizeObserver(syncFrame);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [renderResult]);

  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    const syncImg = () =>
      setImgSize({
        left: img.offsetLeft,
        top: img.offsetTop,
        width: img.offsetWidth,
        height: img.offsetHeight,
      });
    syncImg();
    const observer = new ResizeObserver(syncImg);
    observer.observe(img);
    return () => observer.disconnect();
  }, [renderResult, frameSize, naturalSize]);

  const handleAnnotate = () => {
    if (!renderResult || !activeFile) return;
    onAnnotateInSketch({
      file: activeFile,
      dataURL: renderResult.dataURL,
      width: canvasDims.width,
      height: canvasDims.height,
    });
    onStatus?.(`Pinned ${basenameOf(activeFile)} onto Sketch.`);
  };

  const handleRefresh = () => {
    setReloadNonce((n) => n + 1);
    onStatus?.(`Refreshing ${basenameOf(activeFile)}…`);
  };

  const handleCopyCodeLink = async (codeText: string) => {
    try {
      await navigator.clipboard?.writeText(codeText);
      setCopiedCode(true);
      onStatus?.(`Copied ${codeText}`);
      window.setTimeout(() => setCopiedCode(false), 1500);
    } catch {
      onStatus?.(`Code link: ${codeText}`);
    }
  };

  const handleInspectCss = async (layer: ElyxHitboxLayer) => {
    setResolvedCss({ layerId: layer.id, loading: true });
    const res = await fetchElyxTokens({
      file: activeFile,
      ref: layer.ref ?? layer.id,
      theme: effectiveTheme,
      contexts: activeContextPairs.length > 0 ? activeContextPairs : undefined,
    });
    if (res.ok) {
      setResolvedCss({ layerId: layer.id, loading: false, data: res.tokens });
    } else {
      setResolvedCss({ layerId: layer.id, loading: false, error: res.error });
    }
  };

  const renderDiagnosticsBadge = () => {
    if (diagLoading && !diagnostics) {
      return (
        <StatusPill gem="pearl" dot className="h-6 px-2.5 text-xs">
          Scanning…
        </StatusPill>
      );
    }
    if (!diagnostics) return null;
    if (diagnostics.status === "clean") {
      return (
        <StatusPill gem="emerald" dot className="h-6 px-2.5 text-xs">
          Clean
        </StatusPill>
      );
    }
    if (diagnostics.status === "issues") {
      const count = diagnostics.issues.length;
      return (
        <StatusPill gem="citrine" dot className="h-6 px-2.5 text-xs">
          {count} {count === 1 ? "issue" : "issues"}
        </StatusPill>
      );
    }
    return (
      <StatusPill gem="ruby" dot className="h-6 px-2.5 text-xs">
        Scan failed
      </StatusPill>
    );
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-background/40" data-slot="elyx-canvas">
      {!zen ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-card/80 px-3 py-1.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {visibleFiles.length > 1 ? (
              <Popover open={fileMenuOpen} onOpenChange={setFileMenuOpen}>
                <PopoverTrigger
                  type="button"
                  aria-label="Switch Elyx file"
                  className="inline-flex h-7 max-w-52 cursor-pointer items-center gap-1.5 rounded-lg border border-border/80 bg-background/70 px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/80"
                >
                  <FileCodeIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate font-mono">{basenameOf(activeFile)}</span>
                  <ChevronDownIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                </PopoverTrigger>
                <PopoverContent
                  side="bottom"
                  align="start"
                  sideOffset={6}
                  className="z-50 w-56 rounded-xl border border-border bg-card p-1.5 shadow-lg"
                >
                  <div className="flex items-center justify-between px-2 py-1">
                    <span className="text-xs font-medium text-muted-foreground">Designs</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 gap-1 rounded-md px-1.5 text-xs text-muted-foreground hover:text-foreground"
                      aria-label="Close design switcher"
                      onClick={() => setFileMenuOpen(false)}
                    >
                      <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono">Esc</kbd>
                      <XIcon className="size-3" aria-hidden="true" />
                    </Button>
                  </div>
                  <div
                    className="flex max-h-72 flex-col gap-0.5 overflow-y-auto"
                    role="menu"
                    aria-label="Elyx design files"
                  >
                    {visibleFiles.map((file) => {
                      const isCurrent = file === activeFile;
                      return (
                        <Button
                          key={file}
                          type="button"
                          variant="ghost"
                          size="sm"
                          title={file}
                          className="h-8 w-full justify-between gap-2 px-2 font-mono text-xs"
                          onClick={() => {
                            onSelectFile(file);
                            setFileMenuOpen(false);
                          }}
                        >
                          <span className="truncate">{basenameOf(file)}</span>
                          {isCurrent ? (
                            <CheckIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                          ) : null}
                        </Button>
                      );
                    })}
                  </div>
                </PopoverContent>
              </Popover>
            ) : (
              <div className="flex min-w-0 items-center gap-1.5 px-1">
                <FileCodeIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <MonoLabel as="span" className="truncate text-foreground">
                  {basenameOf(activeFile)}
                </MonoLabel>
              </div>
            )}
            {activeRef ? (
              <Badge variant="secondary" className="font-mono text-xs">
                #{activeRef}
              </Badge>
            ) : null}
            {extraContextAxes.length > 0 ? (
              <Popover open={contextMenuOpen} onOpenChange={setContextMenuOpen}>
                <PopoverTrigger
                  type="button"
                  aria-label="Switch Elyx context"
                  className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-border/80 bg-background/70 px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/80"
                >
                  <LayersIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="font-mono">
                    {activeContextPairs.length > 0 ? activeContextPairs.join(", ") : "Context"}
                  </span>
                  <ChevronDownIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                </PopoverTrigger>
                <PopoverContent
                  side="bottom"
                  align="start"
                  sideOffset={6}
                  className="z-50 w-64 rounded-xl border border-border bg-card p-2 shadow-lg"
                >
                  <div className="flex items-center justify-between px-1 pb-2">
                    <span className="text-xs font-medium text-muted-foreground">Contexts</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 gap-1 rounded-md px-1.5 text-xs text-muted-foreground hover:text-foreground"
                      aria-label="Close context switcher"
                      onClick={() => setContextMenuOpen(false)}
                    >
                      <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono">Esc</kbd>
                      <XIcon className="size-3" aria-hidden="true" />
                    </Button>
                  </div>
                  <div className="grid gap-2">
                    {extraContextAxes.map(([axis, values]) => {
                      const current = selectedContextMap[axis] ?? "";
                      return (
                        <div key={axis} className="grid gap-1">
                          <MonoLabel as="span" className="px-1 text-muted-foreground">
                            {axis}
                          </MonoLabel>
                          <div className="flex flex-wrap gap-1">
                            <Button
                              type="button"
                              variant={current === "" ? "secondary" : "ghost"}
                              size="sm"
                              aria-pressed={current === ""}
                              className="h-7 px-2 font-mono text-xs"
                              onClick={() =>
                                setSelectedContextMap((prev) => {
                                  const next = { ...prev };
                                  delete next[axis];
                                  return next;
                                })
                              }
                            >
                              default
                            </Button>
                            {values.map((val) => {
                              const activeVal = current === val;
                              return (
                                <Button
                                  key={val}
                                  type="button"
                                  variant={activeVal ? "secondary" : "ghost"}
                                  size="sm"
                                  aria-pressed={activeVal}
                                  className="h-7 px-2 font-mono text-xs"
                                  onClick={() => setSelectedContextMap((prev) => ({ ...prev, [axis]: val }))}
                                >
                                  {val}
                                </Button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </PopoverContent>
              </Popover>
            ) : null}
            {renderDiagnosticsBadge()}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1">
            <div
              role="group"
              aria-label="Zoom controls"
              className="flex items-center gap-0.5 rounded-lg border border-border/80 bg-muted/50 p-0.5"
            >
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="h-6 w-6"
                aria-label="Zoom out"
                onClick={() => zoomBy(-0.2)}
              >
                <MinusIcon className="size-3.5" aria-hidden="true" />
              </Button>
              <span className="type-mono-num min-w-10 text-center text-xs text-muted-foreground">
                {Math.round(zoom * 100)}%
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="h-6 w-6"
                aria-label="Zoom in"
                onClick={() => zoomBy(0.2)}
              >
                <PlusIcon className="size-3.5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 gap-1 px-2 text-xs"
                aria-label="Fit to view"
                onClick={fitView}
              >
                <RotateCcwIcon className="size-3" aria-hidden="true" />
                <span>Fit</span>
              </Button>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1.5 px-2 text-xs"
              aria-label="Refresh Elyx render"
              onClick={handleRefresh}
            >
              <RefreshCwIcon className={cn("size-3.5", loading && "animate-spin")} aria-hidden="true" />
              <span className="max-sm:hidden">Refresh</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 px-2.5 text-xs"
              disabled={!renderResult}
              onClick={handleAnnotate}
            >
              <PencilIcon className="size-3.5" aria-hidden="true" />
              <span>Markup in Freehand</span>
            </Button>
          </div>
        </div>
      ) : null}

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4 select-none"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          if ((e.target as Element | null)?.closest("[data-elyx-layer], [data-slot='elyx-passport'], button, a"))
            return;
          dragRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            originX: pan.x,
            originY: pan.y,
          };
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== e.pointerId) return;
          setPan({
            x: drag.originX + (e.clientX - drag.startX),
            y: drag.originY + (e.clientY - drag.startY),
          });
        }}
        onPointerUp={(e) => {
          if (dragRef.current?.pointerId === e.pointerId) {
            dragRef.current = null;
          }
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
        onWheel={(e) => {
          if ((e.target as Element | null)?.closest("[data-slot='elyx-passport']")) return;
          e.preventDefault();
          if (e.ctrlKey || e.metaKey) {
            zoomBy(e.deltaY < 0 ? 0.15 : -0.15);
          } else {
            setPan((prev) => ({ x: prev.x - e.deltaX, y: prev.y - e.deltaY }));
          }
        }}
      >
        {loading && !renderResult ? (
          <Empty className="max-w-sm rounded-2xl border border-dashed border-border bg-card/60 py-8">
            <EmptyHeader>
              <EmptyTitle className="type-display text-base">Rendering Elyx design…</EmptyTitle>
              <EmptyDescription className="font-mono text-xs">{activeFile}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : renderError ? (
          <ErrorFallbackCard
            title="Could not render Elyx design"
            description={renderError}
            actionLabel="Retry render"
            onAction={handleRefresh}
            className="max-w-md"
          />
        ) : renderResult ? (
          <div ref={frameRef} className="flex h-full w-full items-center justify-center">
            <div
              className="relative inline-block max-h-full max-w-full origin-center overflow-hidden rounded-xl border border-border bg-card shadow-sm transition-transform duration-100 ease-out"
              data-slot="elyx-stage"
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              }}
            >
              <img
                ref={imgRef}
                src={renderResult.dataURL}
                alt={`Elyx render of ${basenameOf(activeFile)}`}
                draggable={false}
                className="block h-auto w-auto max-w-full"
                style={{
                  maxWidth: frameSize.width > 0 ? frameSize.width : undefined,
                  maxHeight: frameSize.height > 0 ? frameSize.height : undefined,
                }}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
                  }
                  setImgSize({
                    left: img.offsetLeft,
                    top: img.offsetTop,
                    width: img.offsetWidth,
                    height: img.offsetHeight,
                  });
                }}
              />
              {hitboxes.length > 0 ? (
                <svg
                  aria-label="Elyx layer hitboxes"
                  viewBox={`0 0 ${canvasDims.width} ${canvasDims.height}`}
                  preserveAspectRatio="none"
                  className="pointer-events-auto absolute"
                  style={{
                    left: imgSize.width > 0 ? imgSize.left : 0,
                    top: imgSize.height > 0 ? imgSize.top : 0,
                    width: imgSize.width > 0 ? imgSize.width : "100%",
                    height: imgSize.height > 0 ? imgSize.height : "100%",
                  }}
                >
                  {hitboxes.map((layer, index) => {
                    const isSelected = layer.id === selectedLayerId;
                    const isHovered = layer.id === hoveredLayerId;
                    return (
                      <rect
                        key={`${layer.id}::${index}`}
                        data-elyx-layer={layer.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`Inspect layer ${layer.name}`}
                        aria-pressed={isSelected}
                        x={layer.absoluteBounds.x}
                        y={layer.absoluteBounds.y}
                        width={layer.absoluteBounds.width}
                        height={layer.absoluteBounds.height}
                        fill={isSelected || isHovered ? "var(--primary)" : "transparent"}
                        fillOpacity={isSelected ? 0.14 : isHovered ? 0.08 : 0}
                        stroke={isSelected ? "var(--primary)" : isHovered ? "var(--ring)" : "transparent"}
                        strokeWidth={isSelected ? 2 : 1.5}
                        className="cursor-pointer outline-none focus-visible:stroke-ring"
                        onMouseEnter={() => setHoveredLayerId(layer.id)}
                        onMouseLeave={() => setHoveredLayerId((cur) => (cur === layer.id ? null : cur))}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedLayerId(layer.id);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelectedLayerId(layer.id);
                          }
                        }}
                      >
                        <title>{layer.kind ? `${layer.name} (${layer.kind})` : layer.name}</title>
                      </rect>
                    );
                  })}
                </svg>
              ) : null}
            </div>
          </div>
        ) : null}

        {hoveredLayer && !selectedLayer ? (
          <div className="pointer-events-none absolute bottom-3 left-3 z-20 flex items-center gap-1.5 rounded-lg border border-border/80 bg-card/90 px-2.5 py-1 text-xs shadow-sm backdrop-blur">
            <span className="font-medium text-foreground">{hoveredLayer.name}</span>
            {hoveredLayer.kind ? <span className="font-mono text-muted-foreground">{hoveredLayer.kind}</span> : null}
          </div>
        ) : null}

        {selectedLayer ? (
          <Card
            role="region"
            aria-label={`Semantic passport for ${selectedLayer.name}`}
            data-slot="elyx-passport"
            className="absolute right-3 bottom-3 z-30 max-h-[calc(100%-1.5rem)] w-80 max-w-[calc(100%-1.5rem)] overflow-y-auto border-border/90 bg-card/95 shadow-lg backdrop-blur"
          >
            <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
              <div className="grid min-w-0 gap-1">
                <CardTitle className="truncate text-sm font-semibold text-foreground">{selectedLayer.name}</CardTitle>
                <CardDescription className="flex flex-wrap items-center gap-1.5">
                  {selectedLayer.kind ? (
                    <Badge variant="secondary" className="text-micro font-mono">
                      {selectedLayer.kind}
                    </Badge>
                  ) : null}
                  {selectedLayer.ref ? (
                    <Badge variant="outline" className="text-micro font-mono">
                      {selectedLayer.ref}
                    </Badge>
                  ) : null}
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 shrink-0 gap-1 rounded-md px-1.5 text-xs text-muted-foreground hover:text-foreground"
                aria-label="Close passport"
                onClick={() => setSelectedLayerId(null)}
              >
                <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono">Esc</kbd>
                <XIcon className="size-3" aria-hidden="true" />
              </Button>
            </CardHeader>
            <CardContent className="grid gap-3 text-xs">
              {selectedLayer.doc ? <p className="leading-relaxed text-muted-foreground">{selectedLayer.doc}</p> : null}

              {selectedLayer.meta?.code ? (
                <div className="grid min-w-0 gap-1">
                  <MonoLabel as="span" className="text-muted-foreground">
                    Code
                  </MonoLabel>
                  <div className="flex min-w-0 items-center justify-between gap-1.5 rounded-lg border border-border/70 bg-muted/40 px-2.5 py-1.5 font-mono text-foreground">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Code2Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 truncate">{formatCodeLink(selectedLayer.meta.code)}</span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="h-6 w-6 shrink-0"
                      aria-label="Copy code link"
                      onClick={() => {
                        const code = selectedLayer.meta?.code;
                        if (code) void handleCopyCodeLink(formatCodeLink(code));
                      }}
                    >
                      {copiedCode ? (
                        <CheckIcon className="size-3 text-primary" aria-hidden="true" />
                      ) : (
                        <CopyIcon className="size-3 text-muted-foreground" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                </div>
              ) : null}

              {selectedLayer.instanceOf ? (
                <div className="grid min-w-0 gap-1">
                  <MonoLabel as="span" className="text-muted-foreground">
                    Instance of
                  </MonoLabel>
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5 rounded-lg border border-border/70 bg-muted/40 px-2.5 py-1.5 font-mono text-foreground">
                    <ComponentIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="min-w-0 break-all">{formatInstanceOf(selectedLayer.instanceOf)}</span>
                    {selectedLayer.instanceOf.variant ? (
                      <Badge variant="secondary" className="text-micro font-mono">
                        {selectedLayer.instanceOf.variant}
                      </Badge>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {selectedLayer.tokens ? (
                <div className="grid gap-1.5">
                  <MonoLabel as="span" className="text-muted-foreground">
                    Tokens
                  </MonoLabel>
                  {Array.isArray(selectedLayer.tokens) ? (
                    <div className="flex flex-wrap gap-1">
                      {selectedLayer.tokens.map((token) => (
                        <Badge key={token} variant="outline" className="font-mono text-xs">
                          {token}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <dl className="grid gap-1 rounded-lg border border-border/70 bg-muted/40 p-2 font-mono">
                      {Object.entries(selectedLayer.tokens).map(([key, value]) => (
                        <div key={key} className="flex items-center justify-between gap-2">
                          <dt className="truncate text-muted-foreground">{key}</dt>
                          <dd className="truncate text-foreground">{String(value)}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              ) : null}

              <div className="grid gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <MonoLabel as="span" className="text-muted-foreground">
                    Resolved CSS
                  </MonoLabel>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 px-2 text-xs"
                    disabled={resolvedCss?.layerId === selectedLayer.id && resolvedCss.loading}
                    onClick={() => void handleInspectCss(selectedLayer)}
                  >
                    {resolvedCss?.layerId === selectedLayer.id && resolvedCss.loading ? "Loading…" : "Inspect CSS"}
                  </Button>
                </div>
                {resolvedCss?.layerId === selectedLayer.id && !resolvedCss.loading ? (
                  resolvedCss.error ? (
                    <p className="text-xs text-destructive">{resolvedCss.error}</p>
                  ) : (
                    <pre className="type-log max-h-40 overflow-auto rounded-lg border border-border/70 bg-muted/40 p-2 text-foreground">
                      {JSON.stringify(resolvedCss.data, null, 2)}
                    </pre>
                  )
                ) : null}
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
