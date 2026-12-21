import { convertToExcalidrawElements, Excalidraw } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawElementSkeleton } from "@excalidraw/excalidraw/data/transform";
import type { FileId } from "@excalidraw/excalidraw/element/types";
import type { BinaryFiles, ExcalidrawImperativeAPI, NormalizedZoomValue } from "@excalidraw/excalidraw/types";
import type { BoardFile, SheetItem } from "@p10ns11y/sdk";
import { FrameIcon, ImageIcon, PointerIcon, WorkflowIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { tabletView } from "@/lib/fit";
import { Button } from "@/ui";
import { templateFor, type Skeleton } from "./catalog";

const TOOLS = [
  { label: "Screen", hint: "Draw a frame; each frame is one screen of the app.", icon: FrameIcon, tool: "frame" },
  { label: "Image", hint: "Add a screenshot or a photo of a paper sketch.", icon: ImageIcon, tool: "image" },
  { label: "Diagram", hint: "Type a mermaid flow and get shapes.", icon: WorkflowIcon, tool: "mermaid" },
  { label: "Laser", hint: "Point at things while you show the board.", icon: PointerIcon, tool: "laser" },
] as const;

const isKept = (id: string) => id.startsWith("tpl-") || id.startsWith("ex-");
const isEcho = (el: { id: string }) => {
  const r = el as { containerId?: unknown; customData?: { template?: unknown } };
  return (
    isKept(el.id) || (typeof r.containerId === "string" && isKept(r.containerId)) || r.customData?.template === true
  );
};

function toSkeleton(s: Skeleton, ink: string): ExcalidrawElementSkeleton {
  const base = { id: s.id, x: s.x, y: s.y, width: s.width, height: s.height, ...(s.frame ? { frameId: s.frame } : {}) };
  if (s.type === "frame") return { type: "frame", ...base, name: s.text, children: [] };
  if (s.type === "image" && s.file) return { type: "image", ...base, fileId: s.file as FileId, status: "saved" };
  if (s.type === "text")
    return { type: "text", ...base, text: s.text ?? "", strokeColor: ink, fontSize: 20, fontFamily: 2 };
  if (s.type === "arrow") return { type: "arrow", ...base, strokeColor: ink, roughness: 0 };
  return {
    type: s.type === "diamond" || s.type === "ellipse" ? s.type : "rectangle",
    ...base,
    strokeColor: ink,
    roughness: 0,
    ...(s.label ? { label: { text: s.label, fontSize: 22, fontFamily: 2 } } : {}),
  };
}

export function CanvasPane({
  sheet,
  type,
  items,
  ink,
  paper,
  appearance,
  penMode = false,
  fitWidth = false,
  readOnly = false,
  files = {},
  revision = 0,
  onItems,
  onFiles,
  onSelection,
}: {
  sheet: string;
  type: Parameters<typeof templateFor>[1];
  items: SheetItem[];
  ink: string;
  paper: string;
  appearance: "light" | "dark";
  penMode?: boolean;
  fitWidth?: boolean;
  readOnly?: boolean;
  files?: Record<string, BoardFile>;
  revision?: number;
  onItems: (items: SheetItem[]) => void;
  onFiles?: (files: Record<string, BoardFile>) => void;
  onSelection?: (ids: string[]) => void;
}) {
  const seen = useRef("");
  const picked = useRef("");
  const known = useRef(new Set(Object.keys(files)));
  const api = useRef<ExcalidrawImperativeAPI | null>(null);
  const canvasRev = useRef(revision);
  const applying = useRef(false);
  const localEcho = useRef(false);
  const initialFiles: BinaryFiles = Object.fromEntries(
    Object.entries(files).map(([id, f]) => [
      id,
      {
        id: id as FileId,
        mimeType: f.mimeType as BinaryFiles[string]["mimeType"],
        dataURL: f.dataURL as BinaryFiles[string]["dataURL"],
        created: 0,
      },
    ]),
  );
  const userShapes: Skeleton[] = items
    .filter((i) => i.sheet === sheet)
    .map((i) => ({
      type:
        i.kind === "frame" || i.kind === "image" || i.kind === "arrow"
          ? i.kind
          : i.kind === "text" || i.kind === "note"
            ? "text"
            : (i.shape ?? "rectangle"),
      frame: i.frame,
      file: i.file,
      id: i.id,
      x: i.x,
      y: i.y,
      width: i.w ?? 160,
      height: i.h ?? (i.kind === "text" || i.kind === "note" ? 32 : 80),
      text: i.text,
      label: i.kind === "shape" ? i.text : undefined,
    }));
  const elements = convertToExcalidrawElements(
    [...templateFor(sheet, type, items), ...userShapes].map((s) => toSkeleton(s, ink)),
    { regenerateIds: false },
  );

  useEffect(() => {
    const canvas = api.current;
    if (!canvas || revision === canvasRev.current) return;
    canvasRev.current = revision;
    if (localEcho.current) {
      localEcho.current = false;
      return;
    }
    applying.current = true;
    canvas.updateScene({ elements });
    seen.current = JSON.stringify(
      items
        .filter((i) => i.sheet === sheet)
        .map((i) => ({
          id: i.id,
          sheet,
          kind: i.kind === "note" ? "text" : i.kind,
          x: i.x,
          y: i.y,
          w: i.w,
          h: i.h,
        })),
    );
    applying.current = false;
  }, [revision, elements, items, sheet]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="canvas-host">
        <Excalidraw
          key={`${sheet}-${type ?? "none"}-${paper}-${appearance}-${penMode ? "pen" : "mouse"}`}
          theme={appearance}
          viewModeEnabled={readOnly}
          handleKeyboardGlobally={false}
          UIOptions={{
            canvasActions: {
              changeViewBackgroundColor: false,
              clearCanvas: false,
              export: false,
              loadScene: false,
              saveToActiveFile: false,
              toggleTheme: false,
              saveAsImage: false,
            },
            tools: { image: true },
          }}
          initialData={{
            elements,
            files: initialFiles,
            appState: { viewBackgroundColor: paper, penMode, penDetected: penMode },
          }}
          excalidrawAPI={(canvas) => {
            api.current = canvas;
            const fit = () => {
              const content = canvas.getSceneElements().filter((e) => !e.isDeleted);
              if (!content.length) return;
              const { width, height } = canvas.getAppState();
              const bounds = {
                left: Math.min(...content.map((e) => Math.min(e.x, e.x + e.width))),
                right: Math.max(...content.map((e) => Math.max(e.x, e.x + e.width))),
                top: Math.min(...content.map((e) => Math.min(e.y, e.y + e.height))),
                bottom: Math.max(...content.map((e) => Math.max(e.y, e.y + e.height))),
              };
              if (fitWidth) {
                const v = tabletView({ width, height }, bounds, { top: 64, side: 16 });
                return canvas.updateScene({
                  appState: { zoom: { value: v.zoom as NormalizedZoomValue }, scrollX: v.scrollX, scrollY: v.scrollY },
                });
              }
              const fitsAtFull =
                bounds.right - bounds.left <= (width - 32) * 0.86 &&
                bounds.bottom - bounds.top <= (height - 112) * 0.86;
              if (fitsAtFull) canvas.updateScene({ appState: { zoom: { value: 1 as NormalizedZoomValue } } });
              canvas.scrollToContent(content, {
                fitToViewport: !fitsAtFull,
                viewportZoomFactor: 0.86,
                animate: false,
                canvasOffsets: { top: 64, right: 16, bottom: 48, left: 16 },
              });
            };
            window.setTimeout(fit, 80);
            window.setTimeout(fit, 280);
          }}
          onChange={(next, appState, binary) => {
            if (readOnly || applying.current) return;
            const fresh: Record<string, BoardFile> = {};
            for (const el of next) {
              if (el.type === "image" && !el.isDeleted && el.fileId && !known.current.has(el.fileId)) {
                const file = binary[el.fileId];
                if (file) {
                  known.current.add(el.fileId);
                  fresh[el.fileId] = { mimeType: file.mimeType, dataURL: file.dataURL };
                }
              }
            }
            if (Object.keys(fresh).length) onFiles?.(fresh);
            const ids = Object.keys(appState.selectedElementIds ?? {})
              .filter((id) => appState.selectedElementIds[id])
              .sort();
            if (ids.join(",") !== picked.current) {
              picked.current = ids.join(",");
              onSelection?.(ids);
            }
            const exported: SheetItem[] = next
              .filter((el) => !el.isDeleted && !isEcho(el))
              .map((el) => ({
                id: el.id,
                sheet,
                kind:
                  el.type === "frame" || el.type === "image" || el.type === "arrow" || el.type === "text"
                    ? el.type
                    : "shape",
                ...(el.type === "diamond" || el.type === "ellipse" ? { shape: el.type } : {}),
                x: Math.round(el.x),
                y: Math.round(el.y),
                w: Math.round(el.width),
                h: Math.round(el.height),
                ...(el.type === "text" && "text" in el && el.text
                  ? { text: el.text }
                  : el.type === "frame" && el.name
                    ? { text: el.name }
                    : {}),
                ...(el.frameId ? { frame: el.frameId } : {}),
                ...(el.type === "image" && el.fileId ? { file: el.fileId } : {}),
              }));
            const serial = JSON.stringify(exported);
            if (serial !== seen.current) {
              seen.current = serial;
              localEcho.current = true;
              onItems(exported);
            }
          }}
        />
      </div>
      {readOnly ? null : (
        <div
          className="absolute right-3 bottom-14 z-10 flex flex-col gap-1 rounded-xl bg-card/90 p-1 shadow-soft ring-1 ring-foreground/10 backdrop-blur"
          role="toolbar"
          aria-label="Board tools"
        >
          {TOOLS.map(({ label, hint, icon: Icon, tool }) => (
            <Button
              key={tool}
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 justify-start gap-2 px-2 text-xs"
              title={hint}
              onClick={() =>
                tool === "mermaid"
                  ? api.current?.updateScene({ appState: { openDialog: { name: "ttd", tab: "mermaid" } } })
                  : api.current?.setActiveTool({ type: tool })
              }
            >
              <Icon />
              {label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
