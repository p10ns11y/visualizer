import { convertToExcalidrawElements, Excalidraw } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawElementSkeleton } from "@excalidraw/excalidraw/data/transform";
import type { SheetItem } from "@p10ns11y/sdk";
import { useRef } from "react";
import { templateFor, type Skeleton } from "./templates";

type Props = {
  sheet: string;
  type: Parameters<typeof templateFor>[1];
  items: SheetItem[];
  ink: string;
  paper: string;
  appearance: "light" | "dark";
  penMode?: boolean;
  onItems: (items: SheetItem[]) => void;
  onSelection?: (ids: string[]) => void;
};

function userSkeletons(items: SheetItem[], sheet: string): Skeleton[] {
  return items
    .filter((item) => item.sheet === sheet)
    .map((item) => ({
      type: item.kind === "arrow" ? "arrow" : item.kind === "text" || item.kind === "note" ? "text" : "rectangle",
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

export function CanvasPane({ sheet, type, items, ink, paper, appearance, penMode = false, onItems, onSelection }: Props) {
  const seen = useRef("");
  const picked = useRef("");
  const elements = convertToExcalidrawElements(
    [...templateFor(sheet, type, items), ...userSkeletons(items, sheet)].map((shape) => toSkeleton(shape, ink)),
    { regenerateIds: false },
  );

  return (
    <div className="canvas-host">
      <Excalidraw
        key={`${sheet}-${type ?? "none"}-${paper}-${appearance}-${penMode ? "pen" : "mouse"}`}
        theme={appearance}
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
          tools: { image: false },
        }}
        initialData={{
          elements,
          appState: { viewBackgroundColor: paper, penMode, penDetected: penMode },
        }}
        excalidrawAPI={(api) => {
          const fit = () => {
            api.scrollToContent(undefined, {
              fitToViewport: true,
              viewportZoomFactor: 0.86,
              animate: false,
              canvasOffsets: { top: 64, right: 16, bottom: 48, left: 16 },
            });
          };
          window.setTimeout(fit, 80);
          window.setTimeout(fit, 280);
        }}
        onChange={(next, appState) => {
          const ids = Object.keys(appState.selectedElementIds ?? {}).filter((id) => appState.selectedElementIds[id]).sort();
          const pickedSerial = ids.join(",");
          if (pickedSerial !== picked.current) {
            picked.current = pickedSerial;
            onSelection?.(ids);
          }
          const exported: SheetItem[] = next
            .filter((element) => !element.isDeleted && !templateEcho(element))
            .map((element) => {
              const kind = element.type === "arrow" ? "arrow" : element.type === "text" ? "text" : "shape";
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
              return item;
            });
          const serial = JSON.stringify(exported);
          if (serial === seen.current) return;
          seen.current = serial;
          onItems(exported);
        }}
      />
    </div>
  );
}
