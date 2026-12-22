import {
  ARCHIFY_LITE_MAX_BYTES,
  byteSizeOfSpec,
  layoutArchifyLite,
  projectToSheetItems,
  projectToSvg,
  proposeDiagramFromPrompt,
  reachabilityOf,
  routeProbe,
  type AppType,
  type ArchifyEdgeKind,
  type ArchifyLiteSpec,
  type ArchifyNode,
  type ArchifyRole,
  type SheetItem,
} from "@p10ns11y/sdk";
import {
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  FileCodeIcon,
  LayersIcon,
  MinusIcon,
  PaletteIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  RotateCcwIcon,
  RouteIcon,
  XIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { downloadText } from "@/lib/media";
import { cn } from "@/lib/utils";
import { CANVAS_PRESETS, loadPreset, savePreset, type CanvasPreset } from "@/shell/preset";
import { Badge, Button, Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle, MonoLabel } from "@/ui";
import { getDiagramBlob, hasScripts, sanitizeHtmlCard, type DiagramBlobRecord } from "./diagramBlobStore";

const MOTION_KEY = "visualizer.motion.v1";
type MotionMode = "still" | "live";

function readMotionMode(): MotionMode {
  try {
    return localStorage.getItem(MOTION_KEY) === "live" ? "live" : "still";
  } catch {
    return "still";
  }
}

function writeMotionMode(mode: MotionMode): void {
  try {
    localStorage.setItem(MOTION_KEY, mode);
  } catch {
    // ignore storage failures in private browsing
  }
}

function supportsHtmlInCanvas(): boolean {
  if (typeof CanvasRenderingContext2D === "undefined") return false;
  return "drawElementImage" in CanvasRenderingContext2D.prototype;
}

function readingDepthOf(zoom: number): "MAP" | "READ" | "FULL" {
  if (zoom < 0.9) return "MAP";
  if (zoom < 1.5) return "READ";
  return "FULL";
}

function roleToken(role: ArchifyRole): { fill: string; stroke: string; cardFill: string } {
  return {
    fill: `var(--diagram-${role}-fill)`,
    stroke: `var(--diagram-${role}-stroke)`,
    cardFill: `var(--diagram-${role}-card-fill)`,
  };
}

function edgeToken(kind: ArchifyEdgeKind): { stroke: string; dash?: string; width: number; marker: string } {
  switch (kind) {
    case "emphasis":
      return { stroke: "var(--diagram-arrow-emphasis)", width: 2.2, marker: "archify-live-arrow-emphasis" };
    case "security":
      return {
        stroke: "var(--diagram-arrow-security)",
        dash: "6 3",
        width: 1.9,
        marker: "archify-live-arrow-security",
      };
    case "dashed":
      return {
        stroke: "var(--diagram-arrow-dashed)",
        dash: "5 5",
        width: 1.5,
        marker: "archify-live-arrow-dashed",
      };
    case "return":
      return {
        stroke: "var(--diagram-arrow-dashed)",
        dash: "3 4",
        width: 1.5,
        marker: "archify-live-arrow-dashed",
      };
    case "normal":
    default:
      return { stroke: "var(--diagram-arrow)", width: 1.6, marker: "archify-live-arrow-normal" };
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}

export type ArchifyLiteCanvasProps = {
  spec?: ArchifyLiteSpec;
  prompt?: string;
  appType?: AppType;
  sheetId: string;
  htmlBlobId?: string | null;
  onClearHtmlBlob?: () => void;
  onProjectToExcalidraw?: (items: SheetItem[]) => void;
  onStatus?: (message: string) => void;
  readOnly?: boolean;
};

export function ArchifyLiteCanvas({
  spec,
  prompt = "",
  appType,
  sheetId,
  htmlBlobId = null,
  onClearHtmlBlob,
  onProjectToExcalidraw,
  onStatus,
  readOnly = false,
}: ArchifyLiteCanvasProps) {
  const activeSpec = useMemo(() => spec ?? proposeDiagramFromPrompt(prompt, appType), [spec, prompt, appType]);
  const layout = useMemo(() => layoutArchifyLite(activeSpec), [activeSpec]);
  const specBytes = useMemo(() => byteSizeOfSpec(activeSpec), [activeSpec]);
  const specKbLabel = `${(specBytes / 1024).toFixed(1)} KB / 6 KB`;

  const [activePreset, setActivePreset] = useState<CanvasPreset>(() => loadPreset());
  const [motion, setMotion] = useState<MotionMode>(readMotionMode);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [roleLens, setRoleLens] = useState<ArchifyRole | null>(null);
  const [routeFrom, setRouteFrom] = useState<string | null>(null);
  const [routeTo, setRouteTo] = useState<string | null>(null);
  const [copiedIr, setCopiedIr] = useState(false);
  const [htmlBlob, setHtmlBlob] = useState<DiagramBlobRecord | null>(null);
  const dragging = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null);

  const presetOption = useMemo(
    () => CANVAS_PRESETS.find((p) => p.value === activePreset) ?? { value: "editorial" as const, label: "Editorial" },
    [activePreset],
  );

  const cyclePreset = useCallback(() => {
    setActivePreset((prev) => {
      const idx = CANVAS_PRESETS.findIndex((p) => p.value === prev);
      const next = CANVAS_PRESETS[(idx + 1) % CANVAS_PRESETS.length]?.value ?? "editorial";
      savePreset(next);
      return next;
    });
  }, []);

  const resetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    setSelectedNodeId(null);
    setRouteFrom(null);
    setRouteTo(null);
    setRoleLens(null);
  }, [activeSpec.id]);

  useEffect(() => {
    let cancelled = false;
    if (!htmlBlobId) {
      setHtmlBlob(null);
      return;
    }
    void getDiagramBlob(htmlBlobId).then((record) => {
      if (!cancelled) setHtmlBlob(record);
    });
    return () => {
      cancelled = true;
    };
  }, [htmlBlobId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedNodeId(null);
        setRouteFrom(null);
        setRouteTo(null);
        setRoleLens(null);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || isEditableTarget(e.target)) return;
      if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        cyclePreset();
      } else if (e.key === "0") {
        e.preventDefault();
        resetView();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cyclePreset, resetView]);

  const nodeById = useMemo(() => {
    const map = new Map<string, ArchifyNode>();
    for (const node of activeSpec.nodes) map.set(node.id, node);
    return map;
  }, [activeSpec.nodes]);

  const presentRoles = useMemo(() => {
    const seen = new Set<ArchifyRole>();
    const roles: ArchifyRole[] = [];
    for (const node of activeSpec.nodes) {
      if (!seen.has(node.role)) {
        seen.add(node.role);
        roles.push(node.role);
      }
    }
    return roles;
  }, [activeSpec.nodes]);

  const targetNodeIds = useMemo(() => new Set(activeSpec.edges.map((e) => e.to)), [activeSpec.edges]);

  const selectedNode = selectedNodeId ? (nodeById.get(selectedNodeId) ?? null) : null;
  const reachability = useMemo(
    () => (selectedNodeId ? reachabilityOf(activeSpec, selectedNodeId) : null),
    [activeSpec, selectedNodeId],
  );

  const routeResult = useMemo(() => {
    if (!routeFrom || !routeTo) return null;
    return routeProbe(activeSpec, routeFrom, routeTo);
  }, [activeSpec, routeFrom, routeTo]);

  const routeNodeSet = useMemo(() => new Set(routeResult?.found ? routeResult.nodeIds : []), [routeResult]);
  const routeEdgeSet = useMemo(() => new Set(routeResult?.found ? routeResult.edgeIds : []), [routeResult]);
  const hasActiveRoute = Boolean(routeResult?.found);

  const depth = readingDepthOf(zoom);
  const toggleMotion = () => {
    setMotion((prev) => {
      const next: MotionMode = prev === "live" ? "still" : "live";
      writeMotionMode(next);
      return next;
    });
  };

  const adjustZoom = (delta: number) => {
    setZoom((prev) => Math.round(Math.min(2.4, Math.max(0.4, prev + delta)) * 100) / 100);
  };

  const handleDownloadSvg = () => {
    const svg = projectToSvg(activeSpec, { preset: activePreset });
    downloadText(`${activeSpec.id}.svg`, svg, "image/svg+xml");
    onStatus?.(`Downloaded ${activeSpec.id}.svg.`);
  };

  const handleCopyIr = () => {
    const json = JSON.stringify(activeSpec, null, 2);
    void navigator.clipboard?.writeText(json).then(
      () => {
        setCopiedIr(true);
        onStatus?.("Copied Archify-Lite IR JSON.");
        window.setTimeout(() => setCopiedIr(false), 1500);
      },
      () => onStatus?.("Copy did not finish."),
    );
  };

  const handleNodeClick = (nodeId: string) => {
    if (routeFrom && !routeTo) {
      if (routeFrom === nodeId) {
        setSelectedNodeId(nodeId);
        return;
      }
      setRouteTo(nodeId);
      setSelectedNodeId(null);
      return;
    }
    setSelectedNodeId(nodeId);
  };

  const canUseHtmlInCanvas = Boolean(htmlBlob && !hasScripts(htmlBlob.content) && supportsHtmlInCanvas());

  return (
    <div
      data-archify-canvas="true"
      data-preset={activePreset}
      data-motion={motion}
      className={cn(
        "relative flex min-h-0 flex-1 flex-col overflow-hidden select-none",
        motion === "live" && "archify-live",
      )}
      style={{ backgroundColor: "var(--diagram-bg)" }}
    >
      {/* Top floating HUD: depth + motion + preset + budget | zoom + exports + sketch */}
      <div className="pointer-events-none absolute top-3 right-3 left-3 z-20 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1.5 rounded-xl border border-border/80 bg-card/90 px-2 py-1 shadow-soft backdrop-blur">
          <Badge variant="secondary" className="font-mono text-xs uppercase">
            {depth}
          </Badge>
          <MonoLabel as="span" className="text-muted-foreground tabular-nums">
            {Math.round(zoom * 100)}%
          </MonoLabel>
          <Button
            type="button"
            variant={motion === "live" ? "secondary" : "ghost"}
            size="sm"
            aria-pressed={motion === "live"}
            aria-label={motion === "live" ? "Switch motion to Still" : "Switch motion to Live"}
            className="h-7 gap-1 px-2 text-xs"
            onClick={toggleMotion}
          >
            {motion === "live" ? <PauseIcon className="size-3.5" /> : <PlayIcon className="size-3.5" />}
            <span>{motion === "live" ? "Live" : "Still"}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Style preset: ${presetOption.label}`}
            title="Cycle style preset (S)"
            data-preset-cycler="true"
            className="h-7 gap-1 px-2 text-xs"
            onClick={cyclePreset}
          >
            <PaletteIcon className="size-3.5" />
            <span>{presetOption.label}</span>
          </Button>
          <span data-ir-budget="true" title={`${specBytes} / ${ARCHIFY_LITE_MAX_BYTES} bytes`}>
            <MonoLabel as="span" className="text-muted-foreground tabular-nums">
              {specKbLabel}
            </MonoLabel>
          </span>
        </div>

        <div className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-card/90 p-1 shadow-soft backdrop-blur">
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Zoom out" onClick={() => adjustZoom(-0.2)}>
            <MinusIcon className="size-3.5" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Zoom in" onClick={() => adjustZoom(0.2)}>
            <PlusIcon className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Reset view"
            title="Fit view (0)"
            className="h-7 gap-1 px-2 text-xs"
            onClick={resetView}
          >
            <RotateCcwIcon className="size-3.5" />
            <span className="max-sm:hidden">Fit</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Download SVG"
            title="Download standalone SVG"
            className="h-7 gap-1 px-2 text-xs"
            onClick={handleDownloadSvg}
          >
            <DownloadIcon className="size-3.5" />
            <span className="max-sm:hidden">SVG</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Copy IR JSON"
            title="Copy Archify-Lite JSON IR"
            className="h-7 gap-1 px-2 text-xs"
            onClick={handleCopyIr}
          >
            {copiedIr ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
            <span className="max-sm:hidden">{copiedIr ? "Copied" : "IR"}</span>
          </Button>
          {!readOnly && onProjectToExcalidraw ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-label="Project to Excalidraw"
              title="Project to Excalidraw"
              className="h-7 gap-1.5 px-2.5 text-xs"
              onClick={() => onProjectToExcalidraw(projectToSheetItems(activeSpec, sheetId))}
            >
              <LayersIcon className="size-3.5" />
              <span className="max-sm:hidden">Edit in Sketch</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Semantic Lens (role filter pills) */}
      {presentRoles.length > 1 && !htmlBlob ? (
        <div
          role="group"
          aria-label="Semantic role filter"
          data-role-lens="true"
          className="pointer-events-auto absolute bottom-3 left-3 z-20 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-card/90 p-1 shadow-soft backdrop-blur"
        >
          {presentRoles.map((role) => {
            const active = roleLens === role;
            const palette = roleToken(role);
            return (
              <Button
                key={role}
                type="button"
                variant={active ? "secondary" : "ghost"}
                size="sm"
                aria-pressed={active}
                aria-label={`Filter role: ${role}`}
                data-role-pill={role}
                className="h-6 gap-1.5 px-2 font-mono text-xs"
                onClick={() => setRoleLens((prev) => (prev === role ? null : role))}
              >
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: palette.stroke }}
                  aria-hidden="true"
                />
                <span>{role}</span>
              </Button>
            );
          })}
        </div>
      ) : null}

      {/* Route Probe status pill */}
      {routeFrom ? (
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center">
          <div
            role="status"
            aria-live="polite"
            data-route-pill="true"
            className="pointer-events-auto flex items-center gap-2 rounded-full border border-border bg-card/95 px-3 py-1.5 text-xs shadow-soft backdrop-blur"
          >
            <RouteIcon className="size-3.5 text-primary" />
            {!routeTo ? (
              <span>
                Route from <strong>{nodeById.get(routeFrom)?.label ?? routeFrom}</strong> — click a target node
              </span>
            ) : routeResult?.found ? (
              <span className="flex items-center gap-1">
                {routeResult.nodeIds.map((nid, idx) => (
                  <span key={nid} className="inline-flex items-center gap-1">
                    {idx > 0 ? <ArrowRightIcon className="size-3 text-muted-foreground" /> : null}
                    <strong>{nodeById.get(nid)?.label ?? nid}</strong>
                  </span>
                ))}
              </span>
            ) : (
              <span>
                No directed route from <strong>{nodeById.get(routeFrom)?.label ?? routeFrom}</strong> to{" "}
                <strong>{nodeById.get(routeTo)?.label ?? routeTo}</strong>
              </span>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs"
              aria-label="Clear route"
              onClick={() => {
                setRouteFrom(null);
                setRouteTo(null);
              }}
            >
              Clear
            </Button>
          </div>
        </div>
      ) : null}

      {/* Main interactive SVG viewport */}
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden"
        onWheel={(e) => {
          e.preventDefault();
          adjustZoom(e.deltaY < 0 ? 0.12 : -0.12);
        }}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("[data-node-id]")) return;
          dragging.current = { startX: e.clientX, startY: e.clientY, originX: pan.x, originY: pan.y };
        }}
        onPointerMove={(e) => {
          const d = dragging.current;
          if (!d) return;
          setPan({ x: d.originX + (e.clientX - d.startX), y: d.originY + (e.clientY - d.startY) });
        }}
        onPointerUp={() => {
          dragging.current = null;
        }}
        onPointerLeave={() => {
          dragging.current = null;
        }}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("[data-node-id]")) return;
          setSelectedNodeId(null);
        }}
      >
        <div
          className="transition-transform duration-75 ease-out"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: "center center",
          }}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            width={layout.width}
            height={layout.height}
            role="img"
            aria-label={activeSpec.title}
            data-archify-id={activeSpec.id}
            data-archify-type={activeSpec.type}
            data-archify-preset={activePreset}
            className="max-h-full max-w-full overflow-visible"
          >
            <defs>
              <marker
                id="archify-live-arrow-normal"
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="var(--diagram-arrow)" />
              </marker>
              <marker
                id="archify-live-arrow-emphasis"
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="var(--diagram-arrow-emphasis)" />
              </marker>
              <marker
                id="archify-live-arrow-security"
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="var(--diagram-arrow-security)" />
              </marker>
              <marker
                id="archify-live-arrow-dashed"
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="var(--diagram-arrow-dashed)" />
              </marker>
              <pattern id="archify-live-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                <path d="M 24 0 L 0 0 0 24" fill="none" stroke="var(--diagram-grid)" strokeWidth="0.6" opacity="0.55" />
              </pattern>
            </defs>

            <rect x={0} y={0} width={layout.width} height={layout.height} fill="var(--diagram-mask)" rx={12} />
            <rect x={0} y={0} width={layout.width} height={layout.height} fill="url(#archify-live-grid)" rx={12} />

            <text
              x={56}
              y={38}
              fill="var(--foreground)"
              fontFamily="var(--font-heading)"
              fontSize={18}
              fontWeight={600}
            >
              {activeSpec.title}
            </text>

            {/* Groups */}
            <g className="archify-groups">
              {layout.groups.map((g) => (
                <g key={g.id} data-group-id={g.id}>
                  <rect
                    x={g.x}
                    y={g.y}
                    width={g.w}
                    height={g.h}
                    rx={12}
                    fill="var(--diagram-lane-fill)"
                    stroke="var(--diagram-lane-stroke)"
                    strokeWidth={1.2}
                    strokeDasharray={activePreset === "blueprint" ? "4 4" : undefined}
                  />
                  <text
                    x={g.x + 12}
                    y={g.y + 20}
                    fill="var(--muted-foreground)"
                    fontFamily="var(--font-mono)"
                    fontSize={10.5}
                    fontWeight={600}
                    letterSpacing="0.06em"
                  >
                    {g.group.label.toUpperCase()}
                  </text>
                </g>
              ))}
            </g>

            {/* Sequence lifelines */}
            {activeSpec.type === "sequence" ? (
              <g className="archify-lifelines">
                {layout.nodes.map((n) => (
                  <line
                    key={`life-${n.id}`}
                    x1={n.cx}
                    y1={n.y + n.h}
                    x2={n.cx}
                    y2={layout.height - 28}
                    stroke="var(--diagram-lane-stroke)"
                    strokeWidth={1.4}
                    strokeDasharray="5 5"
                  />
                ))}
              </g>
            ) : null}

            {/* Edges */}
            <g className="archify-edges">
              {layout.edges.map((e) => {
                const kind: ArchifyEdgeKind = e.edge.kind ?? "normal";
                const style = edgeToken(kind);
                const onRoute = routeEdgeSet.has(e.id);
                const fromRole = nodeById.get(e.edge.from)?.role;
                const toRole = nodeById.get(e.edge.to)?.role;
                const lensDimmed = roleLens !== null && fromRole !== roleLens && toRole !== roleLens;
                const routeDimmed = hasActiveRoute && !onRoute;
                const edgeOpacity = lensDimmed ? 0.22 : routeDimmed ? 0.28 : 1;
                return (
                  <g
                    key={e.id}
                    data-edge-id={e.id}
                    data-edge-from={e.edge.from}
                    data-edge-to={e.edge.to}
                    data-route-active={onRoute ? "true" : undefined}
                    data-lens-dimmed={lensDimmed ? "true" : undefined}
                    opacity={edgeOpacity}
                  >
                    <path
                      d={e.path}
                      fill="none"
                      stroke={onRoute ? "var(--diagram-arrow-emphasis)" : style.stroke}
                      strokeWidth={onRoute ? style.width + 1.2 : style.width}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray={style.dash}
                      markerEnd={`url(#${onRoute ? "archify-live-arrow-emphasis" : style.marker})`}
                    />
                    {motion === "live" ? (
                      <path
                        d={e.path}
                        fill="none"
                        stroke={onRoute ? "var(--diagram-arrow-emphasis)" : style.stroke}
                        strokeWidth={style.width + 0.8}
                        strokeLinecap="round"
                        className="archify-comet"
                        opacity={0.75}
                      />
                    ) : null}
                    {e.edge.label && depth !== "MAP" ? (
                      <>
                        <rect
                          x={e.lx - Math.max(44, Math.round(e.edge.label.length * 6.5 + 14)) / 2}
                          y={e.ly - 13}
                          width={Math.max(44, Math.round(e.edge.label.length * 6.5 + 14))}
                          height={18}
                          rx={4}
                          fill="var(--diagram-mask)"
                          opacity={0.94}
                        />
                        <text
                          x={e.lx}
                          y={e.ly}
                          textAnchor="middle"
                          fill="var(--diagram-edge-label)"
                          fontFamily="var(--font-mono)"
                          fontSize={10.5}
                        >
                          {e.edge.label}
                        </text>
                      </>
                    ) : null}
                  </g>
                );
              })}
            </g>

            {/* Nodes */}
            <g className="archify-nodes">
              {layout.nodes.map((n) => {
                const palette = roleToken(n.node.role);
                const isSelected = selectedNodeId === n.id;
                const onRoute = routeNodeSet.has(n.id) || routeFrom === n.id;
                const lensDimmed = roleLens !== null && n.node.role !== roleLens;
                const routeDimmed = hasActiveRoute && !routeNodeSet.has(n.id);
                const nodeOpacity = lensDimmed ? 0.22 : routeDimmed ? 0.34 : 1;
                const isTarget = targetNodeIds.has(n.id);
                return (
                  <g
                    key={n.id}
                    data-node-id={n.id}
                    data-node-role={n.node.role}
                    data-route-active={onRoute ? "true" : undefined}
                    data-lens-dimmed={lensDimmed ? "true" : undefined}
                    role="button"
                    tabIndex={0}
                    aria-label={n.node.label}
                    aria-pressed={isSelected}
                    className="cursor-pointer outline-none"
                    opacity={nodeOpacity}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleNodeClick(n.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        e.stopPropagation();
                        handleNodeClick(n.id);
                      }
                    }}
                  >
                    {motion === "live" && isTarget ? (
                      <rect
                        x={n.x - 4}
                        y={n.y - 4}
                        width={n.w + 8}
                        height={n.h + 8}
                        rx={12}
                        fill="none"
                        stroke={palette.stroke}
                        strokeWidth={1.5}
                        className="archify-node-pulse"
                      />
                    ) : null}
                    <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={10} fill="var(--diagram-mask)" />
                    <rect
                      x={n.x}
                      y={n.y}
                      width={n.w}
                      height={n.h}
                      rx={10}
                      fill={palette.cardFill}
                      stroke={onRoute || isSelected ? "var(--diagram-arrow-emphasis)" : palette.stroke}
                      strokeWidth={onRoute || isSelected ? 2.6 : 1.6}
                    />
                    <rect x={n.x + 1} y={n.y + 1} width={n.w - 2} height={6} rx={4} fill={palette.fill} />
                    <text
                      x={n.cx}
                      y={n.node.sublabel && depth !== "MAP" ? n.y + 33 : n.cy + 5}
                      textAnchor="middle"
                      fill="var(--foreground)"
                      fontFamily="var(--font-sans)"
                      fontSize={13.5}
                      fontWeight={600}
                    >
                      {n.node.label}
                    </text>
                    {n.node.sublabel && depth !== "MAP" ? (
                      <text
                        x={n.cx}
                        y={n.y + 53}
                        textAnchor="middle"
                        fill="var(--muted-foreground)"
                        fontFamily="var(--font-mono)"
                        fontSize={10.5}
                      >
                        {n.node.sublabel}
                      </text>
                    ) : null}
                    {depth === "FULL" && n.node.cite?.path ? (
                      <text
                        x={n.cx}
                        y={n.y + n.h - 6}
                        textAnchor="middle"
                        fill="var(--muted-foreground)"
                        fontFamily="var(--font-mono)"
                        fontSize={9}
                      >
                        {n.node.cite.path}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </g>
          </svg>
        </div>
      </div>

      {/* Semantic Passport floating card */}
      {selectedNode && reachability ? (
        <div className="pointer-events-auto absolute right-3 bottom-3 z-30 w-80 max-w-full">
          <Card role="dialog" aria-label={`Passport: ${selectedNode.label}`} className="gap-3 py-3 shadow-soft">
            <CardHeader className="flex flex-row items-start justify-between gap-2 px-4 py-0">
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <CardTitle className="text-sm font-semibold">{selectedNode.label}</CardTitle>
                  <Badge variant="secondary" className="font-mono text-xs">
                    {selectedNode.role}
                  </Badge>
                </div>
                {selectedNode.sublabel ? (
                  <CardDescription className="font-mono text-xs">{selectedNode.sublabel}</CardDescription>
                ) : null}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Close passport"
                onClick={() => setSelectedNodeId(null)}
              >
                <XIcon className="size-3.5" />
              </Button>
            </CardHeader>
            <CardContent className="flex flex-col gap-2.5 px-4 py-0 text-xs">
              {selectedNode.summary ? <p className="text-muted-foreground">{selectedNode.summary}</p> : null}
              {selectedNode.cite ? (
                <div className="flex items-center gap-1.5 rounded-lg border border-border/80 bg-muted/50 px-2 py-1 font-mono text-xs">
                  <FileCodeIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">
                    {selectedNode.cite.path}
                    {selectedNode.cite.lines ? `:${selectedNode.cite.lines}` : ""}
                  </span>
                </div>
              ) : null}
              <div className="flex flex-col gap-1.5">
                <MonoLabel as="span" className="text-muted-foreground">
                  Upstream ({reachability.upstreamNodeIds.length})
                </MonoLabel>
                <div className="flex flex-wrap gap-1">
                  {reachability.upstreamNodeIds.length > 0 ? (
                    reachability.upstreamNodeIds.map((uid) => (
                      <Button
                        key={uid}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-6 px-2 text-xs"
                        onClick={() => setSelectedNodeId(uid)}
                      >
                        {nodeById.get(uid)?.label ?? uid}
                      </Button>
                    ))
                  ) : (
                    <span className="text-muted-foreground">None</span>
                  )}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <MonoLabel as="span" className="text-muted-foreground">
                  Downstream ({reachability.downstreamNodeIds.length})
                </MonoLabel>
                <div className="flex flex-wrap gap-1">
                  {reachability.downstreamNodeIds.length > 0 ? (
                    reachability.downstreamNodeIds.map((did) => (
                      <Button
                        key={did}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-6 px-2 text-xs"
                        onClick={() => setSelectedNodeId(did)}
                      >
                        {nodeById.get(did)?.label ?? did}
                      </Button>
                    ))
                  ) : (
                    <span className="text-muted-foreground">None</span>
                  )}
                </div>
              </div>
            </CardContent>
            <CardFooter className="flex items-center justify-between gap-2 px-4 py-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 gap-1.5 text-xs"
                onClick={() => {
                  setRouteFrom(selectedNode.id);
                  setRouteTo(null);
                  setSelectedNodeId(null);
                }}
              >
                <RouteIcon className="size-3.5" />
                <span>Trace route from here</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => setSelectedNodeId(null)}
              >
                Close
              </Button>
            </CardFooter>
          </Card>
        </div>
      ) : null}

      {/* Progressive HTML-in-Canvas / Sandboxed Preview card */}
      {htmlBlob ? (
        <div
          data-html-preview="true"
          data-html-mode={canUseHtmlInCanvas ? "canvas-element" : "sandboxed-iframe"}
          className="pointer-events-auto absolute inset-x-4 bottom-4 z-30 flex h-64 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-soft"
        >
          <div className="flex items-center justify-between gap-2 border-b px-3 py-1.5">
            <div className="flex items-center gap-2">
              <Badge variant="secondary" className="font-mono text-xs">
                {canUseHtmlInCanvas ? "HTML-in-Canvas" : "Sandboxed HTML"}
              </Badge>
              <MonoLabel as="span" className="text-muted-foreground">
                {htmlBlob.fileId}
              </MonoLabel>
            </div>
            {onClearHtmlBlob ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                aria-label="Close HTML preview"
                onClick={onClearHtmlBlob}
              >
                <XIcon className="size-3.5" />
                <span>Close</span>
              </Button>
            ) : null}
          </div>
          {canUseHtmlInCanvas ? (
            <div
              className="min-h-0 flex-1 overflow-auto p-3"
              // Sanitized static HTML only (never contains scripts or event handlers).
              dangerouslySetInnerHTML={{ __html: sanitizeHtmlCard(htmlBlob.content) }}
            />
          ) : (
            <iframe
              sandbox="allow-scripts"
              title="Diagram preview"
              srcDoc={htmlBlob.content}
              className="min-h-0 w-full flex-1 border-0 bg-card"
            />
          )}
        </div>
      ) : null}
    </div>
  );
}
