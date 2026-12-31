import {
  ARCHIFY_LITE_MAX_BYTES,
  ARCHIFY_ROLES,
  archifySvgTokens,
  byteSizeOfSpec,
  layoutArchifyLite,
  projectToMermaid,
  projectToSheetItems,
  projectToSvg,
  proposeDiagramFromPrompt,
  reachabilityOf,
  resolveCssColorToHex,
  routeProbe,
  validateArchifyLiteSpec,
  type AppType,
  type ArchifyEdgeKind,
  type ArchifyLiteSpec,
  type ArchifyNode,
  type ArchifyRole,
  type ArchifySvgTokens,
  type SheetItem,
} from "@p10ns11y/sdk";
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  FileCodeIcon,
  LayersIcon,
  MinusIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
  RouteIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Actor } from "xstate";
import { useMachineActor } from "@/lib/actor";
import { downloadText } from "@/lib/media";
import { cn } from "@/lib/utils";
import { CANVAS_PRESETS, loadPreset, savePreset, type CanvasPreset } from "@/shell/preset";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Input,
  MonoLabel,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/ui";
import { getDiagramBlob, hasScripts, sanitizeHtmlCard, type DiagramBlobRecord } from "./diagramBlobStore";
import { diagramCanvasMachine, type MotionMode } from "./diagramCanvasMachine";

const MOTION_KEY = "visualizer.motion.v1";
const EXPORT_SIDE_OFFSET = 6;
const EXPORT_COMPOSER_CLEARANCE = 12;
const EXPORT_VIEWPORT_PADDING = 8;
const EXPORT_POPOVER_FALLBACK_HEIGHT = 256;

export type ExportAnchorRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export function exportPopoverAnchorRect(
  triggerRect: ExportAnchorRect,
  popoverHeight: number,
  composerTop: number | null,
  sideOffset = EXPORT_SIDE_OFFSET,
  clearance = EXPORT_COMPOSER_CLEARANCE,
  viewportPadding = EXPORT_VIEWPORT_PADDING,
): ExportAnchorRect {
  if (composerTop === null) return triggerRect;
  const maxBottom = composerTop - clearance;
  const defaultBottom = triggerRect.y + triggerRect.height + sideOffset + popoverHeight;
  if (defaultBottom <= maxBottom) return triggerRect;
  const desiredTop = Math.max(viewportPadding, maxBottom - popoverHeight);
  const anchorY = Math.max(0, desiredTop - sideOffset);
  return {
    x: triggerRect.x,
    y: anchorY,
    width: triggerRect.width,
    height: 0,
  };
}

const ENGINEERING_PRESETS = CANVAS_PRESETS.filter((p) => p.group === "engineering");
const ILLUSTRATED_PRESETS = CANVAS_PRESETS.filter((p) => p.group === "illustrated");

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

function computedCssColor(
  variable: string,
  backdropHex: string,
  fallbackHex: string,
  host: HTMLElement | null,
): string {
  if (typeof document === "undefined") return fallbackHex;
  const target = host ?? document.documentElement;
  const declared = getComputedStyle(target).getPropertyValue(variable).trim();
  if (!declared) return fallbackHex;
  const direct = resolveCssColorToHex(declared, backdropHex, "");
  if (/^#[0-9a-f]{6}$/i.test(direct)) return direct;
  const probe = document.createElement("span");
  probe.style.color = `var(${variable})`;
  target.appendChild(probe);
  const computed = getComputedStyle(probe).color.trim();
  probe.remove();
  return resolveCssColorToHex(computed, backdropHex, fallbackHex);
}

function liveSvgTokens(preset: CanvasPreset, appearance: "light" | "dark", host: HTMLElement | null): ArchifySvgTokens {
  const fallback = archifySvgTokens(preset, appearance);
  const bg = computedCssColor("--diagram-bg", fallback.bg, fallback.bg, host);
  const mask = computedCssColor("--diagram-mask", bg, fallback.mask, host);
  const roles = { ...fallback.roles };
  for (const role of ARCHIFY_ROLES) {
    roles[role] = {
      fill: computedCssColor(`--diagram-${role}-fill`, mask, fallback.roles[role].fill, host),
      stroke: computedCssColor(`--diagram-${role}-stroke`, mask, fallback.roles[role].stroke, host),
      cardFill: computedCssColor(`--diagram-${role}-card-fill`, mask, fallback.roles[role].cardFill, host),
    };
  }
  return {
    bg,
    mask,
    laneFill: computedCssColor("--diagram-lane-fill", bg, fallback.laneFill, host),
    laneStroke: computedCssColor("--diagram-lane-stroke", bg, fallback.laneStroke, host),
    arrow: computedCssColor("--diagram-arrow", bg, fallback.arrow, host),
    arrowEmphasis: computedCssColor("--diagram-arrow-emphasis", bg, fallback.arrowEmphasis, host),
    arrowSecurity: computedCssColor("--diagram-arrow-security", bg, fallback.arrowSecurity, host),
    arrowDashed: computedCssColor("--diagram-arrow-dashed", bg, fallback.arrowDashed, host),
    foreground: computedCssColor("--diagram-text", mask, fallback.foreground, host),
    mutedForeground: computedCssColor("--diagram-text-muted", mask, fallback.mutedForeground, host),
    roles,
  };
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

function cardRxForPreset(preset: CanvasPreset): number {
  switch (preset) {
    case "blueprint":
      return 3;
    case "pastel":
      return 14;
    case "playbook":
    case "sketch":
      return 8;
    case "notebook":
      return 6;
    case "editorial":
    case "classic":
    case "signal-flow":
    default:
      return 10;
  }
}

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

function PresetSwatch({ preset, size = "md" }: { preset: CanvasPreset; size?: "sm" | "md" }) {
  const dims = size === "sm" ? "h-4 w-6 rounded" : "h-6 w-9 rounded-md";
  return (
    <span
      data-preset={preset}
      data-preset-swatch={preset}
      aria-hidden="true"
      className={cn("relative inline-flex shrink-0 items-center justify-center overflow-hidden border", dims)}
      style={{
        backgroundColor: "var(--diagram-bg)",
        borderColor: "var(--diagram-lane-stroke)",
      }}
    >
      <svg viewBox="0 0 36 24" className="h-full w-full" aria-hidden="true">
        {preset === "classic" ? (
          <>
            <circle cx="6" cy="6" r="0.8" fill="var(--diagram-lane-stroke)" opacity="0.65" />
            <circle cx="14" cy="6" r="0.8" fill="var(--diagram-lane-stroke)" opacity="0.65" />
            <circle cx="22" cy="6" r="0.8" fill="var(--diagram-lane-stroke)" opacity="0.65" />
            <circle cx="30" cy="6" r="0.8" fill="var(--diagram-lane-stroke)" opacity="0.65" />
            <circle cx="6" cy="18" r="0.8" fill="var(--diagram-lane-stroke)" opacity="0.65" />
            <circle cx="30" cy="18" r="0.8" fill="var(--diagram-lane-stroke)" opacity="0.65" />
            <rect
              x="7"
              y="6"
              width="22"
              height="12"
              rx="2.5"
              fill="var(--diagram-frontend-card-fill)"
              stroke="var(--diagram-frontend-stroke)"
              strokeWidth="1.5"
            />
          </>
        ) : preset === "signal-flow" ? (
          <>
            <line
              x1="4"
              y1="12"
              x2="32"
              y2="12"
              stroke="var(--diagram-frontend-stroke)"
              strokeWidth="1.6"
              opacity="0.85"
            />
            <circle cx="24" cy="12" r="5" fill="var(--diagram-frontend-stroke)" opacity="0.22" />
            <circle cx="24" cy="12" r="2.4" fill="var(--diagram-frontend-stroke)" />
          </>
        ) : preset === "blueprint" ? (
          <>
            <path
              d="M 12 0 V 24 M 24 0 V 24 M 0 8 H 36 M 0 16 H 36"
              stroke="var(--diagram-grid)"
              strokeWidth="0.9"
              opacity="0.85"
            />
            <rect
              x="6"
              y="5"
              width="24"
              height="14"
              rx="1"
              fill="var(--diagram-frontend-fill)"
              stroke="var(--diagram-frontend-stroke)"
              strokeWidth="1.5"
            />
          </>
        ) : preset === "editorial" ? (
          <>
            <path d="M 0 7 H 36 M 0 13 H 36 M 0 19 H 36" stroke="var(--diagram-grid)" strokeWidth="0.9" opacity="0.8" />
            <line x1="9" y1="0" x2="9" y2="24" stroke="var(--diagram-arrow-emphasis)" strokeWidth="1.2" opacity="0.8" />
            <polygon points="25,7.5 29.5,12 25,16.5 20.5,12" fill="var(--diagram-arrow-emphasis)" />
          </>
        ) : preset === "sketch" ? (
          <>
            <path
              d="M 10 17 L 16 7 M 15 17 L 21 7 M 20 17 L 26 7"
              stroke="var(--diagram-backend-stroke)"
              strokeWidth="1.1"
              opacity="0.45"
            />
            <rect
              x="6.5"
              y="5.5"
              width="23"
              height="13"
              rx="3"
              fill="none"
              stroke="var(--diagram-backend-stroke)"
              strokeWidth="1.6"
            />
            <rect
              x="7.5"
              y="6.5"
              width="21"
              height="11"
              rx="2.5"
              fill="none"
              stroke="var(--diagram-backend-stroke)"
              strokeWidth="0.8"
              opacity="0.55"
            />
          </>
        ) : preset === "pastel" ? (
          <>
            <rect x="7" y="7" width="22" height="12" rx="5.5" fill="var(--diagram-database-stroke)" opacity="0.16" />
            <rect
              x="6.5"
              y="5.5"
              width="23"
              height="12"
              rx="5.5"
              fill="var(--diagram-database-fill)"
              stroke="var(--diagram-database-stroke)"
              strokeWidth="1.8"
            />
          </>
        ) : preset === "playbook" ? (
          <>
            <rect x="8.5" y="7.5" width="22" height="12" rx="2.5" fill="var(--diagram-sketch-ink)" />
            <rect
              x="6"
              y="5"
              width="22"
              height="12"
              rx="2.5"
              fill="var(--diagram-cloud-fill)"
              stroke="var(--diagram-sketch-ink)"
              strokeWidth="1.8"
            />
          </>
        ) : (
          <>
            <path
              d="M 9 0 V 24 M 18 0 V 24 M 27 0 V 24 M 0 8 H 36 M 0 16 H 36"
              stroke="var(--diagram-grid)"
              strokeWidth="0.9"
            />
            <rect
              x="6.5"
              y="5.5"
              width="23"
              height="13"
              rx="2"
              fill="var(--diagram-backend-fill)"
              stroke="var(--diagram-sketch-ink)"
              strokeWidth="1.4"
            />
            <rect
              x="8"
              y="7"
              width="20"
              height="10"
              rx="1.5"
              fill="none"
              stroke="var(--diagram-backend-stroke)"
              strokeWidth="0.8"
              opacity="0.7"
            />
          </>
        )}
      </svg>
    </span>
  );
}

export type ArchifyLiteCanvasProps = {
  spec?: ArchifyLiteSpec;
  prompt?: string;
  appType?: AppType;
  appearance?: "light" | "dark";
  sheetId: string;
  diagramActor?: Actor<typeof diagramCanvasMachine>;
  editMode?: boolean;
  onModeChange?: (mode: "view" | "edit") => void;
  onChangeSpec?: (spec: ArchifyLiteSpec) => void;
  htmlBlobId?: string | null;
  onClearHtmlBlob?: () => void;
  onProjectToExcalidraw?: (items: SheetItem[]) => void;
  onStatus?: (message: string) => void;
  readOnly?: boolean;
  compact?: boolean;
};

export function ArchifyLiteCanvas({
  spec,
  prompt = "",
  appType,
  appearance = "light",
  sheetId,
  diagramActor,
  editMode,
  onModeChange,
  onChangeSpec,
  htmlBlobId = null,
  onClearHtmlBlob,
  onProjectToExcalidraw,
  onStatus,
  readOnly = false,
  compact = false,
}: ArchifyLiteCanvasProps) {
  const activeSpec = useMemo(() => spec ?? proposeDiagramFromPrompt(prompt, appType), [spec, prompt, appType]);
  const layout = useMemo(() => layoutArchifyLite(activeSpec), [activeSpec]);
  const specBytes = useMemo(() => byteSizeOfSpec(activeSpec), [activeSpec]);
  const specKbLabel = `${(specBytes / 1024).toFixed(1)} KB / 6 KB`;

  const localActor = useMachineActor(diagramCanvasMachine);
  const actor = diagramActor ?? localActor.current;
  const [, setActorTick] = useState(0);
  useEffect(() => {
    const sub = actor.subscribe(() => setActorTick((n) => n + 1));
    return () => sub.unsubscribe();
  }, [actor]);

  useEffect(() => {
    const saved = readMotionMode();
    if (actor.getSnapshot().context.motion !== saved) {
      actor.send({ type: "TOGGLE_MOTION", motion: saved });
    }
  }, [actor]);

  useEffect(() => {
    if (editMode === undefined) return;
    const current = actor.getSnapshot();
    if (editMode && !readOnly && !current.matches("editMode")) {
      actor.send({ type: "SET_MODE_EDIT" });
    } else if ((!editMode || readOnly) && current.matches("editMode")) {
      actor.send({ type: "SET_MODE_VIEW" });
    }
  }, [editMode, readOnly, actor]);

  const snap = actor.getSnapshot();
  const isEditMode = !readOnly && (snap.matches("editMode") || Boolean(editMode));
  const presetMenuOpen = snap.matches("presetMenu");
  const exportMenuOpen = snap.matches("exportMenu");
  const motion = snap.context.motion;
  const selectedNodeId = snap.matches("passport") || snap.matches("editMode") ? snap.context.selectedNodeId : null;
  const roleLens = snap.context.roleLens as ArchifyRole | null;
  const routeFrom = snap.matches("routePicking") || snap.matches("routeActive") ? snap.context.routeFrom : null;
  const routeTo = snap.matches("routeActive") ? snap.context.routeTo : null;

  const [storedPreset, setStoredPreset] = useState<CanvasPreset>(() => loadPreset());
  const activePreset: CanvasPreset = compact && activeSpec.preset ? activeSpec.preset : storedPreset;
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [copiedIr, setCopiedIr] = useState(false);
  const [copiedMermaid, setCopiedMermaid] = useState(false);
  const [htmlBlob, setHtmlBlob] = useState<DiagramBlobRecord | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const exportTriggerRef = useRef<HTMLButtonElement>(null);
  const exportPopoverRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null);
  const prevSpecId = useRef(activeSpec.id);

  // Keep the export popover at least 8 px above the bottom composer on short viewports.
  const exportAnchor = useMemo(
    () => ({
      getBoundingClientRect: () => {
        const trigger = exportTriggerRef.current;
        if (!trigger) return { x: 0, y: 0, width: 0, height: 0 };
        const triggerRect = trigger.getBoundingClientRect();
        const measuredHeight = exportPopoverRef.current?.getBoundingClientRect().height ?? 0;
        const popoverHeight = measuredHeight > 0 ? measuredHeight : EXPORT_POPOVER_FALLBACK_HEIGHT;
        const composer = document.querySelector<HTMLElement>(".dock-surface");
        const composerRect = composer?.getBoundingClientRect();
        const composerTop = composerRect && composerRect.width > 0 && composerRect.height > 0 ? composerRect.top : null;
        return exportPopoverAnchorRect(
          {
            x: triggerRect.x,
            y: triggerRect.y,
            width: triggerRect.width,
            height: triggerRect.height,
          },
          popoverHeight,
          composerTop,
        );
      },
    }),
    [],
  );

  const presetOption = useMemo(
    () => CANVAS_PRESETS.find((p) => p.value === activePreset) ?? { value: "editorial" as const, label: "Editorial" },
    [activePreset],
  );

  const selectPreset = useCallback(
    (next: CanvasPreset) => {
      setStoredPreset(next);
      savePreset(next);
      actor.send({ type: "CLOSE_PRESET_MENU" });
    },
    [actor],
  );

  const cyclePreset = useCallback(() => {
    setStoredPreset((prev) => {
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

  const setMotionMode = useCallback(
    (next: MotionMode) => {
      writeMotionMode(next);
      actor.send({ type: "TOGGLE_MOTION", motion: next });
    },
    [actor],
  );

  useEffect(() => {
    if (prevSpecId.current !== activeSpec.id) {
      prevSpecId.current = activeSpec.id;
      actor.send({ type: "SELECT_SHEET", sheet: sheetId });
    }
  }, [activeSpec.id, sheetId, actor]);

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
        actor.send({ type: "ESCAPE" });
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
  }, [actor, cyclePreset, resetView]);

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

  const groupRolesById = useMemo(() => {
    const map = new Map<string, Set<ArchifyRole>>();
    for (const node of activeSpec.nodes) {
      if (!node.group) continue;
      let set = map.get(node.group);
      if (!set) {
        set = new Set<ArchifyRole>();
        map.set(node.group, set);
      }
      set.add(node.role);
    }
    return map;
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
  const cardRx = cardRxForPreset(activePreset);

  const adjustZoom = (delta: number) => {
    setZoom((prev) => Math.round(Math.min(2.4, Math.max(0.4, prev + delta)) * 100) / 100);
  };

  const handleDownloadSvg = () => {
    const svg = projectToSvg(activeSpec, {
      preset: activePreset,
      appearance,
      standalone: true,
      tokens: liveSvgTokens(activePreset, appearance, canvasRef.current),
    });
    downloadText(`${activeSpec.id}.svg`, svg, "image/svg+xml");
    onStatus?.(`Downloaded ${activeSpec.id}.svg.`);
    actor.send({ type: "CLOSE_EXPORT_MENU" });
  };

  const handleDownloadMermaid = () => {
    downloadText(`${activeSpec.id}.mmd`, projectToMermaid(activeSpec), "text/plain");
    onStatus?.(`Downloaded ${activeSpec.id}.mmd.`);
    actor.send({ type: "CLOSE_EXPORT_MENU" });
  };

  const handleCopyMermaid = () => {
    const mermaidText = projectToMermaid(activeSpec);
    void navigator.clipboard?.writeText(mermaidText).then(
      () => {
        setCopiedMermaid(true);
        onStatus?.("Copied Mermaid (.mmd).");
        window.setTimeout(() => setCopiedMermaid(false), 1500);
      },
      () => onStatus?.("Copy did not finish."),
    );
    actor.send({ type: "CLOSE_EXPORT_MENU" });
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
    actor.send({ type: "CLOSE_EXPORT_MENU" });
  };

  const handleProjectSketch = () => {
    actor.send({ type: "CLOSE_EXPORT_MENU" });
    onProjectToExcalidraw?.(projectToSheetItems(activeSpec, sheetId));
  };

  const handleNodeClick = (nodeId: string) => {
    if (actor.getSnapshot().matches("routePicking")) {
      actor.send({ type: "PICK_ROUTE_TARGET", nodeId });
      return;
    }
    actor.send({ type: "SELECT_NODE", nodeId });
  };

  const handleUpdateNode = (nodeId: string, patch: Partial<Pick<ArchifyNode, "label" | "sublabel" | "role">>) => {
    const nextNodes = activeSpec.nodes.map((node) => {
      if (node.id !== nodeId) return node;
      const updated: ArchifyNode = { ...node, ...patch };
      if (patch.sublabel !== undefined && patch.sublabel.trim() === "") {
        delete updated.sublabel;
      }
      return updated;
    });
    const nextSpec: ArchifyLiteSpec = { ...activeSpec, nodes: nextNodes };
    if (byteSizeOfSpec(nextSpec) > ARCHIFY_LITE_MAX_BYTES) {
      onStatus?.("Diagram reached the 6 KB limit.");
      return;
    }
    onChangeSpec?.(nextSpec);
  };

  const handleAddNode = () => {
    let suffix = activeSpec.nodes.length + 1;
    let nextId = `node-${suffix}`;
    while (nodeById.has(nextId)) {
      suffix += 1;
      nextId = `node-${suffix}`;
    }
    const lastGroup = activeSpec.groups?.at(-1);
    const lastNode = activeSpec.nodes.at(-1);
    const newNode: ArchifyNode = {
      id: nextId,
      label: `Service ${suffix}`,
      sublabel: "Component",
      role: lastGroup?.role ?? "backend",
      ...(lastGroup ? { group: lastGroup.id } : {}),
    };
    const existingEdgeIds = new Set(activeSpec.edges.map((e) => e.id));
    let edgeId = lastNode ? `e-${lastNode.id}-${nextId}` : "";
    let edgeSuffix = 1;
    while (edgeId && existingEdgeIds.has(edgeId)) {
      edgeSuffix += 1;
      edgeId = `e-${lastNode?.id}-${nextId}-${edgeSuffix}`;
    }
    const nextSpec: ArchifyLiteSpec = {
      ...activeSpec,
      nodes: [...activeSpec.nodes, newNode],
      edges: lastNode
        ? [...activeSpec.edges, { id: edgeId, from: lastNode.id, to: nextId, kind: "normal" }]
        : activeSpec.edges,
    };
    const check = validateArchifyLiteSpec(nextSpec);
    if (!check.ok || byteSizeOfSpec(nextSpec) > ARCHIFY_LITE_MAX_BYTES) {
      onStatus?.("Diagram reached the 6 KB limit. Remove a node before adding another.");
      return;
    }
    onChangeSpec?.(nextSpec);
    actor.send({ type: "SELECT_NODE", nodeId: nextId });
    onStatus?.(`Added ${newNode.label}.`);
  };

  const handleDeleteNode = (nodeId: string) => {
    if (activeSpec.nodes.length <= 1) return;
    const removed = nodeById.get(nodeId);
    const nextSpec: ArchifyLiteSpec = {
      ...activeSpec,
      nodes: activeSpec.nodes.filter((n) => n.id !== nodeId),
      edges: activeSpec.edges.filter((e) => e.from !== nodeId && e.to !== nodeId),
    };
    onChangeSpec?.(nextSpec);
    actor.send({ type: "CLOSE_PASSPORT" });
    onStatus?.(`Removed ${removed?.label ?? nodeId}.`);
  };

  const canUseHtmlInCanvas = Boolean(htmlBlob && !hasScripts(htmlBlob.content) && supportsHtmlInCanvas());

  return (
    <div
      ref={canvasRef}
      data-archify-canvas="true"
      data-preset={activePreset}
      data-motion={motion}
      data-edit-mode={isEditMode ? "true" : undefined}
      className={cn(
        "relative flex min-h-0 flex-1 flex-col overflow-hidden select-none",
        motion === "live" && "archify-live",
      )}
      style={{ backgroundColor: "var(--diagram-bg)" }}
    >
      {/* Top floating HUD: Semantic Lens legend (left) | zoom + Export popover (right) */}
      <div className="pointer-events-none absolute top-3 right-3 left-3 z-20 flex flex-wrap items-center justify-between gap-2 max-sm:top-2 max-sm:right-2 max-sm:left-2">
        {presentRoles.length > 1 && !htmlBlob && !compact ? (
          <div
            role="group"
            aria-label="Semantic role filter"
            data-role-lens="true"
            className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-xl border p-1 shadow-soft backdrop-blur max-sm:hidden"
            style={{
              backgroundColor: "var(--diagram-toolbar-bg)",
              borderColor: "var(--diagram-toolbar-border)",
              color: "var(--diagram-toolbar-text)",
            }}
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
                  onClick={() => actor.send({ type: "TOGGLE_ROLE_LENS", role })}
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
        ) : (
          <span />
        )}

        {/* Right HUD: Zoom controls + Export Dropdown */}
        <div
          className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-xl border p-1 shadow-soft backdrop-blur"
          style={{
            backgroundColor: "var(--diagram-toolbar-bg)",
            borderColor: "var(--diagram-toolbar-border)",
            color: "var(--diagram-toolbar-text)",
          }}
        >
          {isEditMode ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-label="Add node"
              className="h-7 gap-1 px-2.5 text-xs font-medium"
              onClick={handleAddNode}
            >
              <PlusIcon className="size-3.5" aria-hidden="true" />
              <span>Add node</span>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Zoom out"
            className="max-sm:min-h-11 max-sm:min-w-11"
            onClick={() => adjustZoom(-0.2)}
          >
            <MinusIcon className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Zoom in"
            className="max-sm:min-h-11 max-sm:min-w-11"
            onClick={() => adjustZoom(0.2)}
          >
            <PlusIcon className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Fit view"
            title="Fit view (0)"
            className="h-7 gap-1 px-2 text-xs max-sm:min-h-11 max-sm:min-w-11"
            onClick={resetView}
          >
            <RotateCcwIcon className="size-3.5" />
            <span className="max-sm:hidden">Fit</span>
          </Button>

          <Popover
            open={exportMenuOpen}
            onOpenChange={(open) => actor.send({ type: open ? "OPEN_EXPORT_MENU" : "CLOSE_EXPORT_MENU" })}
          >
            <PopoverTrigger
              ref={exportTriggerRef}
              type="button"
              aria-label="Export diagram"
              className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted max-sm:min-h-11 max-sm:min-w-11 max-sm:px-3"
            >
              <DownloadIcon className="size-3.5" aria-hidden="true" />
              <span>Export</span>
              <ChevronDownIcon className="size-3.5 opacity-70" aria-hidden="true" />
            </PopoverTrigger>
            <PopoverContent
              ref={exportPopoverRef}
              anchor={exportAnchor}
              side="bottom"
              align="end"
              sideOffset={EXPORT_SIDE_OFFSET}
              collisionPadding={EXPORT_VIEWPORT_PADDING}
              aria-label="Export options"
              className="z-50 flex w-60 max-w-full flex-col gap-1 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-lg"
            >
              <div className="flex items-center justify-between px-2 py-0.5">
                <span className="text-xs font-semibold text-foreground">Export</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 gap-1 rounded-md px-1.5 text-xs text-muted-foreground hover:text-foreground max-sm:min-h-11 max-sm:min-w-11"
                  aria-label="Esc, close export menu"
                  onClick={() => actor.send({ type: "CLOSE_EXPORT_MENU" })}
                >
                  <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono">Esc</kbd>
                  <XIcon className="size-3" aria-hidden="true" />
                </Button>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 w-full justify-start gap-2 px-2 text-xs font-normal max-sm:min-h-11"
                onClick={handleDownloadSvg}
              >
                <DownloadIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>Download SVG (.svg)</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 w-full justify-start gap-2 px-2 text-xs font-normal max-sm:min-h-11"
                onClick={handleDownloadMermaid}
              >
                <DownloadIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>Download Mermaid (.mmd)</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Copy Mermaid"
                className="h-8 w-full justify-start gap-2 px-2 text-xs font-normal max-sm:min-h-11"
                onClick={handleCopyMermaid}
              >
                {copiedMermaid ? (
                  <CheckIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                ) : (
                  <CopyIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                )}
                <span>{copiedMermaid ? "Copied Mermaid" : "Copy Mermaid"}</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Copy IR JSON"
                className="h-8 w-full justify-start gap-2 px-2 text-xs font-normal max-sm:min-h-11"
                onClick={handleCopyIr}
              >
                {copiedIr ? (
                  <CheckIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                ) : (
                  <CopyIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                )}
                <span>{copiedIr ? "Copied IR JSON" : "Copy IR JSON"}</span>
              </Button>
              {!readOnly && onProjectToExcalidraw ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="Project to Excalidraw"
                  className="h-8 w-full justify-start gap-2 border-t border-border/60 pt-1 text-xs font-normal max-sm:min-h-11"
                  onClick={handleProjectSketch}
                >
                  <LayersIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span>Edit in Sketch</span>
                </Button>
              ) : null}
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {/* Bottom floating HUD: depth + zoom% + Still|Live + Visual Identity + budget (left) | View|Edit separate container (right) */}
      {!htmlBlob && !compact ? (
        <div className="pointer-events-none absolute right-3 bottom-3 left-3 z-20 flex flex-wrap items-center justify-between gap-2 max-sm:right-2 max-sm:bottom-2 max-sm:left-2">
          <div
            className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1.5 rounded-xl border px-2 py-1 shadow-soft backdrop-blur max-sm:p-1"
            style={{
              backgroundColor: "var(--diagram-toolbar-bg)",
              borderColor: "var(--diagram-toolbar-border)",
              color: "var(--diagram-toolbar-text)",
            }}
          >
            <Badge variant="secondary" className="font-mono text-xs uppercase max-sm:hidden">
              {depth}
            </Badge>
            <MonoLabel as="span" className="tabular-nums opacity-75 max-sm:hidden">
              {Math.round(zoom * 100)}%
            </MonoLabel>

            {/* Segmented Still | Live toggle */}
            <div
              role="group"
              aria-label="Motion mode"
              className="flex items-center gap-0.5 rounded-lg border border-border/70 bg-muted/60 p-0.5 max-sm:hidden"
            >
              <Button
                type="button"
                variant={motion === "still" ? "secondary" : "ghost"}
                size="sm"
                aria-pressed={motion === "still"}
                aria-label="Switch motion to Still"
                className="h-6 px-2 text-xs"
                onClick={() => setMotionMode("still")}
              >
                Still
              </Button>
              <Button
                type="button"
                variant={motion === "live" ? "secondary" : "ghost"}
                size="sm"
                aria-pressed={motion === "live"}
                aria-label="Switch motion to Live"
                className="h-6 gap-1.5 px-2 text-xs"
                onClick={() => setMotionMode("live")}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 rounded-full motion-reduce:animate-none",
                    motion === "live" ? "anim-breathe" : "opacity-40",
                  )}
                  style={{ backgroundColor: "var(--diagram-arrow-emphasis)" }}
                />
                <span>Live</span>
              </Button>
            </div>

            {/* Visual Identity Preset Dropdown */}
            <Popover
              open={presetMenuOpen}
              onOpenChange={(open) => actor.send({ type: open ? "OPEN_PRESET_MENU" : "CLOSE_PRESET_MENU" })}
            >
              <PopoverTrigger
                type="button"
                aria-label={`Style preset: ${presetOption.label}`}
                title="Visual identity (S)"
                data-preset-cycler="true"
                className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2 text-xs font-medium text-foreground transition-colors hover:bg-muted max-sm:min-h-11 max-sm:min-w-11 max-sm:px-3"
              >
                <PresetSwatch preset={activePreset} size="sm" />
                <span>{presetOption.label}</span>
                <ChevronDownIcon className="size-3.5 opacity-70" aria-hidden="true" />
              </PopoverTrigger>
              <PopoverContent
                side="top"
                align="start"
                sideOffset={6}
                collisionPadding={8}
                aria-label="Visual identity"
                className="z-50 flex max-h-96 w-72 max-w-full flex-col gap-2 overflow-y-auto rounded-xl border border-border bg-popover p-2.5 text-popover-foreground shadow-lg"
              >
                <div className="flex items-center justify-between px-1.5 pt-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-foreground">Visual identity</span>
                    <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                      S
                    </kbd>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 gap-1 rounded-md px-1.5 text-xs text-muted-foreground hover:text-foreground"
                    aria-label="Close visual identity menu"
                    onClick={() => actor.send({ type: "CLOSE_PRESET_MENU" })}
                  >
                    <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono">Esc</kbd>
                    <XIcon className="size-3" aria-hidden="true" />
                  </Button>
                </div>
                <div className="flex flex-col gap-0.5">
                  <MonoLabel as="span" className="px-1.5 pt-1 pb-0.5 text-muted-foreground uppercase">
                    Engineering &amp; Editorial
                  </MonoLabel>
                  {ENGINEERING_PRESETS.map((p) => {
                    const selected = p.value === activePreset;
                    return (
                      <Button
                        key={p.value}
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-pressed={selected}
                        className={cn(
                          "h-auto w-full justify-between gap-2 px-2 py-1.5 text-left font-normal",
                          selected && "bg-accent/70 text-foreground",
                        )}
                        onClick={() => selectPreset(p.value)}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <PresetSwatch preset={p.value} />
                          <span className="flex min-w-0 flex-col">
                            <span className="text-xs font-medium text-foreground">{p.label}</span>
                            <span className="truncate text-xs text-muted-foreground">{p.description}</span>
                          </span>
                        </span>
                        {selected ? <CheckIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" /> : null}
                      </Button>
                    );
                  })}
                </div>
                <div className="flex flex-col gap-0.5 border-t border-border/70 pt-1.5">
                  <MonoLabel as="span" className="px-1.5 pt-0.5 pb-0.5 text-muted-foreground uppercase">
                    Hand-Drawn &amp; Illustrated
                  </MonoLabel>
                  {ILLUSTRATED_PRESETS.map((p) => {
                    const selected = p.value === activePreset;
                    return (
                      <Button
                        key={p.value}
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-pressed={selected}
                        className={cn(
                          "h-auto w-full justify-between gap-2 px-2 py-1.5 text-left font-normal",
                          selected && "bg-accent/70 text-foreground",
                        )}
                        onClick={() => selectPreset(p.value)}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <PresetSwatch preset={p.value} />
                          <span className="flex min-w-0 flex-col">
                            <span className="text-xs font-medium text-foreground">{p.label}</span>
                            <span className="truncate text-xs text-muted-foreground">{p.description}</span>
                          </span>
                        </span>
                        {selected ? <CheckIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" /> : null}
                      </Button>
                    );
                  })}
                </div>
              </PopoverContent>
            </Popover>

            <span
              data-ir-budget="true"
              className="max-sm:hidden"
              title={`${specBytes} / ${ARCHIFY_LITE_MAX_BYTES} bytes`}
            >
              <MonoLabel as="span" className="tabular-nums opacity-75">
                {specKbLabel}
              </MonoLabel>
            </span>
          </div>

          {!readOnly ? (
            <div
              role="group"
              aria-label="System mode"
              className="pointer-events-auto flex items-center gap-0.5 rounded-xl border p-1 shadow-soft backdrop-blur"
              style={{
                backgroundColor: "var(--diagram-toolbar-bg)",
                borderColor: "var(--diagram-toolbar-border)",
                color: "var(--diagram-toolbar-text)",
              }}
            >
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-pressed={!isEditMode}
                className={cn(
                  "h-6 gap-1.5 rounded-lg px-2.5 text-xs transition-all",
                  !isEditMode
                    ? "bg-card font-semibold text-foreground shadow-xs ring-1 ring-border hover:bg-card"
                    : "text-muted-foreground hover:text-foreground",
                )}
                onClick={() => {
                  actor.send({ type: "SET_MODE_VIEW" });
                  onModeChange?.("view");
                }}
              >
                <EyeIcon className="size-3.5" aria-hidden="true" />
                <span>View</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-pressed={isEditMode}
                className={cn(
                  "h-6 gap-1.5 rounded-lg px-2.5 text-xs transition-all",
                  isEditMode
                    ? "bg-card font-semibold text-foreground shadow-xs ring-1 ring-border hover:bg-card"
                    : "text-muted-foreground hover:text-foreground",
                )}
                onClick={() => {
                  actor.send({ type: "SET_MODE_EDIT" });
                  onModeChange?.("edit");
                }}
              >
                <PencilIcon className="size-3.5" aria-hidden="true" />
                <span>Edit</span>
              </Button>
            </div>
          ) : null}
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
              data-agent-confirm="Clears the current directed route"
              onClick={() => actor.send({ type: "CLEAR_ROUTE" })}
            >
              Clear
            </Button>
          </div>
        </div>
      ) : null}

      {/* Main interactive SVG viewport — transparent SVG floats seamlessly over textured canvas */}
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
          const cur = actor.getSnapshot();
          if (cur.matches("passport") || (cur.matches("editMode") && cur.context.selectedNodeId)) {
            actor.send({ type: "CLOSE_PASSPORT" });
          }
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
            role="group"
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
              <filter id="archify-comet-glow" x="-60%" y="-60%" width="220%" height="220%">
                <feGaussianBlur stdDeviation="3" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <filter id="archify-soft-shadow" x="-15%" y="-15%" width="130%" height="140%">
                <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="var(--diagram-shadow)" floodOpacity="0.45" />
              </filter>
              <pattern
                id="archify-sketch-hachure"
                width="8"
                height="8"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <line x1="0" y1="0" x2="0" y2="8" stroke="var(--diagram-sketch-ink)" strokeWidth="1.2" opacity="0.12" />
              </pattern>
            </defs>

            <text
              x={56}
              y={42}
              fill="var(--diagram-text)"
              fontFamily="var(--diagram-font-title)"
              fontSize={19}
              fontWeight={600}
            >
              {activeSpec.title}
            </text>

            {/* Groups */}
            <g className="archify-groups">
              {layout.groups.map((g) => {
                const memberRoles = groupRolesById.get(g.id);
                const groupDimmed = roleLens !== null && (!memberRoles || !memberRoles.has(roleLens));
                return (
                  <g
                    key={g.id}
                    data-group-id={g.id}
                    data-lens-dimmed={groupDimmed ? "true" : undefined}
                    opacity={groupDimmed ? 0.3 : 1}
                  >
                    <rect
                      x={g.x}
                      y={g.y}
                      width={g.w}
                      height={g.h}
                      rx={activePreset === "blueprint" ? 4 : 12}
                      fill="var(--diagram-lane-fill)"
                      stroke="var(--diagram-lane-stroke)"
                      strokeWidth={1.2}
                      strokeDasharray={activePreset === "blueprint" ? "4 4" : undefined}
                    />
                    <text
                      x={g.x + 14}
                      y={g.y + 21}
                      fill="var(--diagram-text-muted)"
                      fontFamily="var(--diagram-font-label)"
                      fontSize={10.5}
                      fontWeight={600}
                      letterSpacing="0.06em"
                    >
                      {g.group.label.toUpperCase()}
                    </text>
                  </g>
                );
              })}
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
              {layout.edges.map((e, idx) => {
                const kind: ArchifyEdgeKind = e.edge.kind ?? "normal";
                const style = edgeToken(kind);
                const onRoute = routeEdgeSet.has(e.id);
                const fromRole = nodeById.get(e.edge.from)?.role;
                const toRole = nodeById.get(e.edge.to)?.role;
                const lensDimmed = roleLens !== null && fromRole !== roleLens && toRole !== roleLens;
                const routeDimmed = hasActiveRoute && !onRoute;
                const edgeOpacity = lensDimmed ? 0.22 : routeDimmed ? 0.28 : 1;
                const pathId = `archify-edge-${e.id}`;
                const cometColor = onRoute || kind === "normal" ? "var(--diagram-arrow-emphasis)" : style.stroke;
                const beginDelay = `${((idx % 5) * 0.45).toFixed(2)}s`;
                const echoDelay = `${((idx % 5) * 0.45 + 0.35).toFixed(2)}s`;
                const labelWidth = e.edge.label ? Math.max(46, Math.round(e.edge.label.length * 6.4 + 16)) : 0;

                return (
                  <g
                    key={e.id}
                    data-edge-id={e.id}
                    data-from={e.edge.from}
                    data-to={e.edge.to}
                    data-edge-from={e.edge.from}
                    data-edge-to={e.edge.to}
                    data-route-active={onRoute ? "true" : undefined}
                    data-lens-dimmed={lensDimmed ? "true" : undefined}
                    opacity={edgeOpacity}
                  >
                    <path
                      id={pathId}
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
                      <g className="archify-comet" pointerEvents="none">
                        <circle r={7} opacity={0.28} fill={cometColor} filter="url(#archify-comet-glow)">
                          <animateMotion dur="2.6s" repeatCount="indefinite" begin={beginDelay}>
                            <mpath href={`#${pathId}`} />
                          </animateMotion>
                        </circle>
                        <circle r={3.2} fill={cometColor}>
                          <animateMotion dur="2.6s" repeatCount="indefinite" begin={beginDelay}>
                            <mpath href={`#${pathId}`} />
                          </animateMotion>
                        </circle>
                        <circle r={2.2} opacity={0.55} fill={cometColor}>
                          <animateMotion dur="2.6s" repeatCount="indefinite" begin={echoDelay}>
                            <mpath href={`#${pathId}`} />
                          </animateMotion>
                        </circle>
                      </g>
                    ) : null}
                    {e.edge.label && depth !== "MAP" ? (
                      <>
                        <rect
                          x={e.lx - labelWidth / 2}
                          y={e.ly - 12}
                          width={labelWidth}
                          height={18}
                          rx={5}
                          fill="var(--diagram-mask)"
                          stroke="var(--diagram-lane-stroke)"
                          strokeWidth={0.75}
                          opacity={0.95}
                        />
                        <text
                          x={e.lx}
                          y={e.ly + 0.5}
                          textAnchor="middle"
                          fill="var(--diagram-edge-label)"
                          fontFamily="var(--diagram-font-label)"
                          fontSize={10}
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
                const highlighted = onRoute || isSelected;
                const lensDimmed = roleLens !== null && n.node.role !== roleLens;
                const routeDimmed = hasActiveRoute && !routeNodeSet.has(n.id);
                const nodeOpacity = lensDimmed ? 0.22 : routeDimmed ? 0.34 : 1;
                const isTarget = targetNodeIds.has(n.id);
                const activeStroke = highlighted
                  ? "var(--diagram-arrow-emphasis)"
                  : activePreset === "playbook"
                    ? "var(--diagram-sketch-ink)"
                    : palette.stroke;
                const baseStrokeWidth = activePreset === "playbook" ? 2 : activePreset === "blueprint" ? 1.5 : 1.6;
                const titleY = n.node.sublabel && depth !== "MAP" ? n.y + 30 : n.cy + 4.5;
                const sigilCy = n.node.sublabel && depth !== "MAP" ? n.y + 25.5 : n.cy;

                return (
                  <g
                    key={n.id}
                    data-node-id={n.id}
                    data-kind={n.node.role}
                    data-node-role={n.node.role}
                    data-route-active={onRoute ? "true" : undefined}
                    data-lens-dimmed={lensDimmed ? "true" : undefined}
                    role="button"
                    tabIndex={0}
                    aria-label={[
                      n.node.label,
                      n.node.sublabel && depth !== "MAP" ? n.node.sublabel : "",
                      depth === "FULL" && n.node.cite?.path ? n.node.cite.path : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    aria-pressed={isSelected}
                    className="cursor-pointer outline-none"
                    opacity={nodeOpacity}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleNodeClick(n.id);
                    }}
                    onPointerEnter={() => {
                      if (isEditMode) setHoveredNodeId(n.id);
                    }}
                    onPointerLeave={() => {
                      setHoveredNodeId((cur) => (cur === n.id ? null : cur));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        e.stopPropagation();
                        handleNodeClick(n.id);
                      }
                    }}
                  >
                    {isEditMode && (isSelected || hoveredNodeId === n.id) ? (
                      <rect
                        x={n.x - 5}
                        y={n.y - 5}
                        width={n.w + 10}
                        height={n.h + 10}
                        rx={cardRx + 4}
                        fill="none"
                        stroke="var(--diagram-arrow-emphasis)"
                        strokeWidth={isSelected ? 1.8 : 1.4}
                        strokeDasharray="4 3"
                        opacity={isSelected ? 0.95 : 0.7}
                        pointerEvents="none"
                        data-edit-ring="true"
                      />
                    ) : null}
                    {motion === "live" && isTarget ? (
                      <rect
                        x={n.x - 4}
                        y={n.y - 4}
                        width={n.w + 8}
                        height={n.h + 8}
                        rx={cardRx + 3}
                        fill="none"
                        stroke={highlighted ? "var(--diagram-arrow-emphasis)" : palette.stroke}
                        strokeWidth={1.6}
                        className="archify-node-pulse"
                      />
                    ) : null}

                    {/* Playbook hard offset shadow */}
                    {activePreset === "playbook" ? (
                      <rect x={n.x + 3} y={n.y + 3} width={n.w} height={n.h} rx={cardRx} fill="var(--diagram-shadow)" />
                    ) : null}

                    {/* Opaque card backing */}
                    <rect
                      x={n.x}
                      y={n.y}
                      width={n.w}
                      height={n.h}
                      rx={cardRx}
                      fill="var(--diagram-mask)"
                      filter={activePreset === "pastel" ? "url(#archify-soft-shadow)" : undefined}
                    />

                    {/* Tinted card face + stroke */}
                    <rect
                      x={n.x}
                      y={n.y}
                      width={n.w}
                      height={n.h}
                      rx={cardRx}
                      fill={
                        activePreset === "notebook" || activePreset === "playbook" || activePreset === "pastel"
                          ? palette.fill
                          : palette.cardFill
                      }
                      stroke={activeStroke}
                      strokeWidth={highlighted ? 2.6 : baseStrokeWidth}
                    />

                    {/* Sketch 45° hachure texture + double-pass outline */}
                    {activePreset === "sketch" ? (
                      <>
                        <rect
                          x={n.x + 1}
                          y={n.y + 1}
                          width={n.w - 2}
                          height={n.h - 2}
                          rx={Math.max(2, cardRx - 1)}
                          fill="url(#archify-sketch-hachure)"
                          pointerEvents="none"
                        />
                        <rect
                          x={n.x + 1.4}
                          y={n.y - 0.8}
                          width={n.w - 1}
                          height={n.h + 1}
                          rx={cardRx}
                          fill="none"
                          stroke={activeStroke}
                          strokeWidth={0.9}
                          opacity={0.45}
                          pointerEvents="none"
                        />
                      </>
                    ) : null}

                    {/* Notebook fountain-pen double ink outline */}
                    {activePreset === "notebook" ? (
                      <rect
                        x={n.x + 2.5}
                        y={n.y + 2.5}
                        width={n.w - 5}
                        height={n.h - 5}
                        rx={Math.max(2, cardRx - 2)}
                        fill="none"
                        stroke="var(--diagram-sketch-ink)"
                        strokeWidth={0.8}
                        opacity={0.35}
                        pointerEvents="none"
                      />
                    ) : null}

                    {/* Left-aligned semantic role sigil dot/badge */}
                    <circle
                      cx={n.x + 17}
                      cy={sigilCy}
                      r={7}
                      fill={palette.fill}
                      stroke={palette.stroke}
                      strokeWidth={1}
                    />
                    <circle cx={n.x + 17} cy={sigilCy} r={3.2} fill={palette.stroke} />

                    {/* Node title */}
                    <text
                      x={n.x + 31}
                      y={titleY}
                      textAnchor="start"
                      fill="var(--diagram-text)"
                      fontFamily="var(--diagram-font-body)"
                      fontSize={13}
                      fontWeight={600}
                    >
                      {n.node.sublabel && depth !== "MAP" ? `${n.node.label} ` : n.node.label}
                    </text>

                    {/* Node sublabel */}
                    {n.node.sublabel && depth !== "MAP" ? (
                      <text
                        x={n.x + 31}
                        y={n.y + 50}
                        textAnchor="start"
                        fill="var(--diagram-text-muted)"
                        fontFamily="var(--diagram-font-label)"
                        fontSize={10.5}
                      >
                        {depth === "FULL" && n.node.cite?.path ? `${n.node.sublabel} ` : n.node.sublabel}
                      </text>
                    ) : null}

                    {/* Source citation at FULL depth */}
                    {depth === "FULL" && n.node.cite?.path ? (
                      <text
                        x={n.x + 31}
                        y={n.y + n.h - 7}
                        textAnchor="start"
                        fill="var(--diagram-text-muted)"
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

      {/* Floating Edit node card (when in Edit mode) or Semantic Passport card (when in View mode) */}
      {isEditMode && selectedNode ? (
        <div className="pointer-events-auto absolute right-3 bottom-3 z-30 w-80 max-w-[calc(100%-1.5rem)]">
          <Card role="dialog" aria-label={`Edit node: ${selectedNode.label}`} className="gap-3 py-3 shadow-soft">
            <CardHeader className="flex flex-row items-center justify-between gap-2 px-4 py-0">
              <div className="flex min-w-0 items-center gap-1.5">
                <CardTitle className="text-sm font-semibold">Edit node</CardTitle>
                <Badge variant="secondary" className="font-mono text-xs">
                  {selectedNode.role}
                </Badge>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 shrink-0 gap-1 rounded-md px-1.5 text-xs text-muted-foreground hover:text-foreground"
                aria-label="Done editing node"
                onClick={() => actor.send({ type: "CLOSE_PASSPORT" })}
              >
                <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono">Esc</kbd>
                <XIcon className="size-3" aria-hidden="true" />
              </Button>
            </CardHeader>
            <CardContent className="flex flex-col gap-2.5 px-4 py-0 text-xs">
              <div className="flex flex-col gap-1">
                <MonoLabel as="span" className="text-muted-foreground">
                  Label
                </MonoLabel>
                <Input
                  aria-label="Node label"
                  value={selectedNode.label}
                  onChange={(e) => handleUpdateNode(selectedNode.id, { label: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
              <div className="flex flex-col gap-1">
                <MonoLabel as="span" className="text-muted-foreground">
                  Sublabel
                </MonoLabel>
                <Input
                  aria-label="Node sublabel"
                  value={selectedNode.sublabel ?? ""}
                  placeholder="Optional subtitle"
                  onChange={(e) => handleUpdateNode(selectedNode.id, { sublabel: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <MonoLabel as="span" className="text-muted-foreground">
                  Role
                </MonoLabel>
                <div role="group" aria-label="Node role" className="flex flex-wrap gap-1">
                  {ARCHIFY_ROLES.map((role) => {
                    const active = selectedNode.role === role;
                    const palette = roleToken(role);
                    return (
                      <Button
                        key={role}
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-pressed={active}
                        aria-label={`Set role: ${role}`}
                        className={cn(
                          "h-6 gap-1.5 rounded-md px-2 font-mono text-xs transition-all",
                          active
                            ? "bg-card font-semibold text-foreground shadow-xs ring-1 ring-border hover:bg-card"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                        onClick={() => handleUpdateNode(selectedNode.id, { role })}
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
              </div>
            </CardContent>
            <CardFooter className="flex items-center justify-between gap-2 px-4 py-0">
              {activeSpec.nodes.length > 1 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="Remove node"
                  data-agent-confirm={`Deletes node "${selectedNode.label}" and its connected edges`}
                  className="h-7 gap-1.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => handleDeleteNode(selectedNode.id)}
                >
                  <Trash2Icon className="size-3.5" />
                  <span>Remove node</span>
                </Button>
              ) : (
                <span />
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 px-3 text-xs"
                onClick={() => actor.send({ type: "CLOSE_PASSPORT" })}
              >
                Done
              </Button>
            </CardFooter>
          </Card>
        </div>
      ) : selectedNode && reachability ? (
        <div className="pointer-events-auto absolute right-3 bottom-3 z-30 w-80 max-w-[calc(100%-1.5rem)]">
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
                size="sm"
                className="h-6 shrink-0 gap-1 rounded-md px-1.5 text-xs text-muted-foreground hover:text-foreground"
                aria-label="Close passport"
                onClick={() => actor.send({ type: "CLOSE_PASSPORT" })}
              >
                <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono">Esc</kbd>
                <XIcon className="size-3" aria-hidden="true" />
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
                        onClick={() => actor.send({ type: "SELECT_NODE", nodeId: uid })}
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
                        onClick={() => actor.send({ type: "SELECT_NODE", nodeId: did })}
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
            <CardFooter className="flex items-center justify-start gap-2 px-4 py-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 gap-1.5 text-xs"
                onClick={() => actor.send({ type: "START_ROUTE" })}
              >
                <RouteIcon className="size-3.5" />
                <span>Trace route from here</span>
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
