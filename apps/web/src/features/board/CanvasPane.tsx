import { convertToExcalidrawElements, Excalidraw } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawElementSkeleton } from "@excalidraw/excalidraw/data/transform";
import type { FileId } from "@excalidraw/excalidraw/element/types";
import type {
  BinaryFileData,
  BinaryFiles,
  ExcalidrawImperativeAPI,
  NormalizedZoomValue,
} from "@excalidraw/excalidraw/types";
import { validateArchifyLiteSpec, type ArchifyLiteSpec, type BoardFile, type SheetItem } from "@p10ns11y/sdk";
import { FrameIcon, ImageIcon, PointerIcon, WorkflowIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { tabletView } from "@/lib/fit";
import { cn } from "@/lib/utils";
import { Button } from "@/ui";
import { templateFor, type Skeleton } from "./catalog";
import { putDiagramBlob } from "./diagramBlobStore";

const TOOLS = [
  { label: "Screen", hint: "Draw a frame; each frame is one screen of the app.", icon: FrameIcon, tool: "frame" },
  { label: "Image", hint: "Add a screenshot or a photo of a paper sketch.", icon: ImageIcon, tool: "image" },
  { label: "Diagram", hint: "Type a mermaid flow and get shapes.", icon: WorkflowIcon, tool: "mermaid" },
  { label: "Laser", hint: "Point at things while you show the board.", icon: PointerIcon, tool: "laser" },
] as const;

const isKept = (id: string) => id.startsWith("tpl-") || id.startsWith("ex-");

function labelCanvasChrome(root: ParentNode) {
  const menu = root.querySelector<HTMLElement>(".main-menu-trigger");
  if (menu && !menu.getAttribute("aria-label")) menu.setAttribute("aria-label", "Canvas menu");
  const zoom = root.querySelector<HTMLElement>(".reset-zoom-button");
  if (!zoom) return;
  const visible = zoom.textContent?.replace(/\s+/g, " ").trim() ?? "";
  zoom.setAttribute("aria-label", visible ? `Reset zoom ${visible}` : "Reset zoom");
}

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

function binaryFilesOf(files: Record<string, BoardFile>): BinaryFileData[] {
  return Object.entries(files).map(([id, file]) => ({
    id: id as FileId,
    mimeType: file.mimeType as BinaryFileData["mimeType"],
    dataURL: file.dataURL as BinaryFileData["dataURL"],
    created: Date.now(),
  }));
}

function parseExcalidrawDrop(
  raw: Record<string, unknown>,
  sheet: string,
): { items: SheetItem[]; files: Record<string, BoardFile> } | null {
  if (!Array.isArray(raw.elements)) return null;
  const importedItems: SheetItem[] = [];
  for (const entry of raw.elements) {
    if (!entry || typeof entry !== "object") continue;
    const el = entry as Record<string, unknown>;
    if (el.isDeleted === true) continue;
    const type = typeof el.type === "string" ? el.type : "";
    const id = typeof el.id === "string" && el.id.length > 0 ? el.id : `imp-${crypto.randomUUID().slice(0, 8)}`;
    const x = typeof el.x === "number" && Number.isFinite(el.x) ? Math.round(el.x) : 0;
    const y = typeof el.y === "number" && Number.isFinite(el.y) ? Math.round(el.y) : 0;
    const w = typeof el.width === "number" && Number.isFinite(el.width) ? Math.round(el.width) : 160;
    const h = typeof el.height === "number" && Number.isFinite(el.height) ? Math.round(el.height) : 80;
    const kind: SheetItem["kind"] =
      type === "frame" || type === "image" || type === "arrow" || type === "text" ? type : "shape";
    const item: SheetItem = {
      id,
      sheet,
      kind,
      ...(type === "diamond" || type === "ellipse" ? { shape: type } : {}),
      x,
      y,
      w,
      h,
      ...(typeof el.text === "string" && el.text.length > 0
        ? { text: el.text }
        : type === "frame" && typeof el.name === "string" && el.name.length > 0
          ? { text: el.name }
          : {}),
      ...(typeof el.frameId === "string" && el.frameId.length > 0 ? { frame: el.frameId } : {}),
      ...(type === "image" && typeof el.fileId === "string" && el.fileId.length > 0 ? { file: el.fileId } : {}),
    };
    importedItems.push(item);
  }
  const importedFiles: Record<string, BoardFile> = {};
  if (raw.files && typeof raw.files === "object" && !Array.isArray(raw.files)) {
    for (const [fileId, fileVal] of Object.entries(raw.files as Record<string, unknown>)) {
      if (!fileVal || typeof fileVal !== "object") continue;
      const f = fileVal as Record<string, unknown>;
      if (typeof f.mimeType === "string" && typeof f.dataURL === "string") {
        importedFiles[fileId] = { mimeType: f.mimeType, dataURL: f.dataURL };
      }
    }
  }
  return { items: importedItems, files: importedFiles };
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
  onDiagramSpec,
  onHtmlBlob,
  onStatus,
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
  onDiagramSpec?: (spec: ArchifyLiteSpec) => void;
  onHtmlBlob?: (fileId: string, filename: string) => void;
  onStatus?: (message: string) => void;
}) {
  const [dropActive, setDropActive] = useState(false);
  const seen = useRef("");
  const picked = useRef("");
  const known = useRef(new Set(Object.keys(files)));
  const api = useRef<ExcalidrawImperativeAPI | null>(null);
  const canvasRev = useRef(revision);
  const applying = useRef(false);
  const localEcho = useRef(false);
  const pendingImage = useRef<string | null>(null);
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
    const host = document.querySelector(".canvas-host");
    if (!host) return undefined;
    const sync = () => labelCanvasChrome(host);
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(host, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [sheet, appearance]);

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

  useEffect(() => {
    const canvas = api.current;
    if (!canvas) return;
    const next = binaryFilesOf(files);
    if (next.length) canvas.addFiles(next);
  }, [files]);

  const handleDropFiles = async (fileList: FileList) => {
    const dropped = Array.from(fileList);
    if (!dropped.length) return;
    const currentSheetItems = items.filter((i) => i.sheet === sheet);

    for (const file of dropped) {
      const lower = file.name.toLowerCase();
      const mime = file.type.toLowerCase();

      if (lower.endsWith(".svg") || mime === "image/svg+xml") {
        const text = await file.text();
        const fileId = `svg-${crypto.randomUUID().slice(0, 8)}`;
        const dataURL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
        known.current.add(fileId);
        const svgFile = { mimeType: "image/svg+xml", dataURL };
        onFiles?.({ [fileId]: svgFile });
        api.current?.addFiles(binaryFilesOf({ [fileId]: svgFile }));
        const nextItems: SheetItem[] = [
          ...currentSheetItems,
          { id: `img-${fileId}`, sheet, kind: "image", file: fileId, x: 80, y: 80, w: 480, h: 320 },
        ];
        onItems(nextItems);
        onStatus?.(`Imported SVG: ${file.name}.`);
        continue;
      }

      if (lower.endsWith(".html") || lower.endsWith(".htm") || mime === "text/html") {
        const text = await file.text();
        const fileId = `html-${crypto.randomUUID().slice(0, 8)}`;
        await putDiagramBlob(fileId, { mimeType: "text/html", content: text });
        onHtmlBlob?.(fileId, file.name);
        continue;
      }

      if (lower.endsWith(".excalidraw") || lower.endsWith(".json") || mime === "application/json") {
        const text = await file.text();
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch {
          onStatus?.(`Could not parse JSON file: ${file.name}.`);
          continue;
        }

        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const rec = parsed as Record<string, unknown>;
          if (lower.endsWith(".excalidraw") || rec.type === "excalidraw") {
            const imported = parseExcalidrawDrop(rec, sheet);
            if (imported) {
              if (Object.keys(imported.files).length > 0) {
                for (const id of Object.keys(imported.files)) known.current.add(id);
                onFiles?.(imported.files);
                api.current?.addFiles(binaryFilesOf(imported.files));
              }
              onItems([...currentSheetItems, ...imported.items]);
              onStatus?.(`Imported ${imported.items.length} elements from ${file.name}.`);
              continue;
            }
          }

          const validated = validateArchifyLiteSpec(parsed);
          if (validated.ok) {
            onDiagramSpec?.(parsed as ArchifyLiteSpec);
            continue;
          }
          if (lower.endsWith(".archify.json")) {
            onStatus?.(`Invalid Archify spec: ${validated.errors[0] ?? "unknown error"}`);
          }
        }
      }
    }
  };

  return (
    <div
      className={cn("relative flex min-h-0 flex-1 flex-col", dropActive && "ring-2 ring-primary/60 ring-inset")}
      data-drop-active={dropActive ? "true" : undefined}
      onDragOver={(e) => {
        if (readOnly) return;
        if (!e.dataTransfer?.types?.includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        if (!dropActive) setDropActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setDropActive(false);
      }}
      onDrop={(e) => {
        setDropActive(false);
        if (readOnly || !e.dataTransfer?.files?.length) return;
        const filesToCheck = Array.from(e.dataTransfer.files);
        const handled = filesToCheck.some((f) => {
          const n = f.name.toLowerCase();
          return (
            n.endsWith(".excalidraw") ||
            n.endsWith(".svg") ||
            n.endsWith(".json") ||
            n.endsWith(".html") ||
            n.endsWith(".htm") ||
            f.type === "image/svg+xml" ||
            f.type === "text/html"
          );
        });
        if (!handled) return;
        e.preventDefault();
        e.stopPropagation();
        void handleDropFiles(e.dataTransfer.files);
      }}
    >
      <div className="canvas-host" data-readonly={readOnly ? "true" : undefined}>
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
            const seeded = binaryFilesOf(files);
            if (seeded.length) canvas.addFiles(seeded);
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
            if (Object.keys(fresh).length) {
              onFiles?.(fresh);
              api.current?.addFiles(binaryFilesOf(fresh));
            }
            const pendingId = appState.pendingImageElementId ?? null;
            if (pendingId) {
              pendingImage.current = pendingId;
              return;
            }
            if (pendingImage.current) {
              pendingImage.current = null;
              api.current?.setActiveTool({ type: "selection" });
            }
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
