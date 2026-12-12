import { convertToExcalidrawElements, Excalidraw } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawElementSkeleton } from "@excalidraw/excalidraw/data/transform";
import type { FileId } from "@excalidraw/excalidraw/element/types";
import type { BinaryFiles, ExcalidrawImperativeAPI, NormalizedZoomValue } from "@excalidraw/excalidraw/types";
import type { BoardFile, SheetItem } from "@p10ns11y/sdk";
import { FrameIcon, ImageIcon, PointerIcon, WorkflowIcon } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { tabletView } from "./fit";
import { templateFor, type Skeleton } from "./templates";

type Props = {
  sheet: string;
  type: Parameters<typeof templateFor>[1];
  items: SheetItem[];
  ink: string;
  paper: string;
  appearance: "light" | "dark";
  penMode?: boolean;
  // Tablet: open at a readable zoom that fills the width.
  fitWidth?: boolean;
  // Phone: show the sketch to pan and zoom, with no drawing tools and no edits.
  readOnly?: boolean;
  files?: Record<string, BoardFile>;
  onItems: (items: SheetItem[]) => void;
  // New pictures dropped or picked onto the canvas; called before onItems.
  onFiles?: (files: Record<string, BoardFile>) => void;
  onSelection?: (ids: string[]) => void;
};

function userSkeletons(items: SheetItem[], sheet: string): Skeleton[] {
  return items
    .filter((item) => item.sheet === sheet)
    .map((item) => ({
      type:
        item.kind === "frame" ? "frame" : item.kind === "image" ? "image" : item.kind === "arrow" ? "arrow" : item.kind === "text" || item.kind === "note" ? "text" : "rectangle",
      frame: item.frame,
      file: item.file,
      id: item.id,
      x: item.x,
      y: item.y,
      width: item.w ?? 160,
      height: item.h ?? (item.kind === "text" || item.kind === "note" ? 32 : 80),
      text: item.text,
      label: item.kind === "shape" ? item.text : undefined,
    }));
}

function toSkeleton(shape: Skeleton, ink: string): ExcalidrawElementSkeleton {
  const inFrame = shape.frame ? { frameId: shape.frame } : {};
  if (shape.type === "frame") {
    return { type: "frame", id: shape.id, x: shape.x, y: shape.y, width: shape.width, height: shape.height, name: shape.text, children: [] };
  }
  if (shape.type === "image" && shape.file) {
    return { type: "image", id: shape.id, x: shape.x, y: shape.y, width: shape.width, height: shape.height, fileId: shape.file as FileId, status: "saved", ...inFrame };
  }
  if (shape.type === "text") {
    return {
      type: "text",
      id: shape.id,
      x: shape.x,
      y: shape.y,
      width: shape.width,
      height: shape.height,
      text: shape.text ?? "",
      strokeColor: ink,
      fontSize: 20,
      fontFamily: 2,
      ...inFrame,
    };
  }
  if (shape.type === "arrow") {
    return {
      type: "arrow",
      id: shape.id,
      x: shape.x,
      y: shape.y,
      width: shape.width,
      height: shape.height,
      strokeColor: ink,
      roughness: 0,
      ...inFrame,
    };
  }
  return {
    type: "rectangle",
    id: shape.id,
    x: shape.x,
    y: shape.y,
    width: shape.width,
    height: shape.height,
    strokeColor: ink,
    roughness: 0,
    ...(shape.label ? { label: { text: shape.label, fontSize: 22, fontFamily: 2 } } : {}),
    ...inFrame,
  };
}

function keptFrame(id: string): boolean {
  return id.startsWith("tpl-") || id.startsWith("ex-");
}

function templateEcho(element: { id: string }): boolean {
  if (keptFrame(element.id)) return true;
  const record = element as { containerId?: unknown; customData?: { template?: unknown } };
  if (typeof record.containerId === "string" && keptFrame(record.containerId)) return true;
  return record.customData?.template === true;
}

// The tools a person needs most, named, instead of hidden under Excalidraw's "More tools".
const TOOLS = [
  { label: "Screen", hint: "Draw a frame; each frame is one screen of the app.", icon: FrameIcon, tool: "frame" },
  { label: "Image", hint: "Add a screenshot or a photo of a paper sketch.", icon: ImageIcon, tool: "image" },
  { label: "Diagram", hint: "Type a mermaid flow and get shapes.", icon: WorkflowIcon, tool: "mermaid" },
  { label: "Laser", hint: "Point at things while you show the board.", icon: PointerIcon, tool: "laser" },
] as const;

export function CanvasPane({ sheet, type, items, ink, paper, appearance, penMode = false, fitWidth = false, readOnly = false, files = {}, onItems, onFiles, onSelection }: Props) {
  const seen = useRef("");
  const picked = useRef("");
  const known = useRef(new Set(Object.keys(files)));
  const api = useRef<ExcalidrawImperativeAPI | null>(null);
  const initialFiles: BinaryFiles = Object.fromEntries(
    Object.entries(files).map(([id, file]) => [id, { id: id as FileId, mimeType: file.mimeType as BinaryFiles[string]["mimeType"], dataURL: file.dataURL as BinaryFiles[string]["dataURL"], created: 0 }]),
  );

  function pickTool(tool: (typeof TOOLS)[number]["tool"]) {
    const canvas = api.current;
    if (!canvas) return;
    if (tool === "mermaid") canvas.updateScene({ appState: { openDialog: { name: "ttd", tab: "mermaid" } } });
    else canvas.setActiveTool({ type: tool });
  }
  const elements = convertToExcalidrawElements(
    [...templateFor(sheet, type, items), ...userSkeletons(items, sheet)].map((shape) => toSkeleton(shape, ink)),
    { regenerateIds: false },
  );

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
          const api_ = canvas;
          // Fit big boards into view, but never blow a small sketch up past 100%.
          // On a tablet, fill the width at a readable zoom instead of shrinking a tall sketch to fit.
          const fit = () => {
            const content = api_.getSceneElements().filter((element) => !element.isDeleted);
            if (content.length === 0) return;
            const canvasOffsets = { top: 64, right: 16, bottom: 48, left: 16 };
            const { width, height } = api_.getAppState();
            const left = Math.min(...content.map((e) => Math.min(e.x, e.x + e.width)));
            const right = Math.max(...content.map((e) => Math.max(e.x, e.x + e.width)));
            const top = Math.min(...content.map((e) => Math.min(e.y, e.y + e.height)));
            const bottom = Math.max(...content.map((e) => Math.max(e.y, e.y + e.height)));
            if (fitWidth) {
              const view = tabletView({ width, height }, { left, top, right, bottom }, { top: canvasOffsets.top, side: canvasOffsets.left });
              api_.updateScene({ appState: { zoom: { value: view.zoom as NormalizedZoomValue }, scrollX: view.scrollX, scrollY: view.scrollY } });
              return;
            }
            const fitsAtFull = right - left <= (width - 32) * 0.86 && bottom - top <= (height - 112) * 0.86;
            if (fitsAtFull) api_.updateScene({ appState: { zoom: { value: 1 as NormalizedZoomValue } } });
            api_.scrollToContent(content, { fitToViewport: !fitsAtFull, viewportZoomFactor: 0.86, animate: false, canvasOffsets });
          };
          window.setTimeout(fit, 80);
          window.setTimeout(fit, 280);
        }}
        onChange={(next, appState, binary) => {
          if (readOnly) return;
          const fresh: Record<string, BoardFile> = {};
          for (const element of next) {
            if (element.type !== "image" || element.isDeleted || !element.fileId || known.current.has(element.fileId)) continue;
            const file = binary[element.fileId];
            if (!file) continue;
            known.current.add(element.fileId);
            fresh[element.fileId] = { mimeType: file.mimeType, dataURL: file.dataURL };
          }
          if (Object.keys(fresh).length > 0) onFiles?.(fresh);
          const ids = Object.keys(appState.selectedElementIds ?? {}).filter((id) => appState.selectedElementIds[id]).sort();
          const pickedSerial = ids.join(",");
          if (pickedSerial !== picked.current) {
            picked.current = pickedSerial;
            onSelection?.(ids);
          }
          const exported: SheetItem[] = next
            .filter((element) => !element.isDeleted && !templateEcho(element))
            .map((element) => {
              const kind =
                element.type === "frame" ? "frame" : element.type === "image" ? "image" : element.type === "arrow" ? "arrow" : element.type === "text" ? "text" : "shape";
              const item: SheetItem = {
                id: element.id,
                sheet,
                kind,
                x: Math.round(element.x),
                y: Math.round(element.y),
                w: Math.round(element.width),
                h: Math.round(element.height),
              };
              if (element.type === "text" && "text" in element && element.text) item.text = element.text;
              if (element.type === "frame" && element.name) item.text = element.name;
              if (element.frameId) item.frame = element.frameId;
              if (element.type === "image" && element.fileId) item.file = element.fileId;
              return item;
            });
          const serial = JSON.stringify(exported);
          if (serial === seen.current) return;
          seen.current = serial;
          onItems(exported);
        }}
      />
    </div>
      {readOnly ? null : <div className="absolute right-3 bottom-14 z-10 flex flex-col gap-1 rounded-xl bg-card/90 p-1 shadow-soft ring-1 ring-foreground/10 backdrop-blur" role="toolbar" aria-label="Board tools">
        {TOOLS.map(({ label, hint, icon: Icon, tool }) => (
          <Button key={tool} type="button" variant="ghost" size="sm" className="h-8 justify-start gap-2 px-2 text-xs" title={hint} onClick={() => pickTool(tool)}>
            <Icon />
            {label}
          </Button>
        ))}
      </div>}
    </div>
  );
}
