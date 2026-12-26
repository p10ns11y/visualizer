import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { CanvasPane } from "./CanvasPane";

type CanvasApi = {
  addFiles: ReturnType<typeof vi.fn>;
  setActiveTool: ReturnType<typeof vi.fn>;
  updateScene: ReturnType<typeof vi.fn>;
  getSceneElements: () => unknown[];
  getAppState: () => { width: number; height: number; selectedElementIds: Record<string, boolean> };
  scrollToContent: ReturnType<typeof vi.fn>;
};

const api: CanvasApi = {
  addFiles: vi.fn(),
  setActiveTool: vi.fn(),
  updateScene: vi.fn(),
  getSceneElements: () => [],
  getAppState: () => ({ width: 800, height: 600, selectedElementIds: {} }),
  scrollToContent: vi.fn(),
};

let latest: {
  onChange?: (
    next: Array<Record<string, unknown>>,
    appState: Record<string, unknown>,
    binary: Record<string, { mimeType: string; dataURL: string }>,
  ) => void;
  excalidrawAPI?: (canvas: CanvasApi) => void;
} = {};

vi.mock("@excalidraw/excalidraw/index.css", () => ({}));
vi.mock("@excalidraw/excalidraw", () => ({
  convertToExcalidrawElements: (items: unknown[]) => items,
  Excalidraw: (props: typeof latest) => {
    latest = props;
    props.excalidrawAPI?.(api);
    return <div data-testid="excalidraw" />;
  },
}));

afterEach(() => {
  cleanup();
  api.addFiles.mockClear();
  api.setActiveTool.mockClear();
  latest = {};
});

const imageElement = {
  id: "img-1",
  type: "image",
  x: 40,
  y: 40,
  width: 120,
  height: 80,
  fileId: "file-1",
  isDeleted: false,
};

describe("CanvasPane image insertion", () => {
  it("syncs stored files into Excalidraw with addFiles", () => {
    render(
      <CanvasPane
        sheet="freehand-1"
        type="webApp"
        items={[]}
        ink="ink"
        paper="paper"
        appearance="light"
        files={{ "file-1": { mimeType: "image/png", dataURL: "data:image/png;base64,aaa" } }}
        onItems={vi.fn()}
      />,
    );
    expect(api.addFiles).toHaveBeenCalled();
    const payload = api.addFiles.mock.calls.at(-1)?.[0] as Array<{ id: string }>;
    expect(payload.some((file) => file.id === "file-1")).toBe(true);
  });

  it("skips onItems while an image is pending placement and keeps the binary file", () => {
    const onItems = vi.fn();
    const onFiles = vi.fn();
    render(
      <CanvasPane
        sheet="freehand-1"
        type="webApp"
        items={[]}
        ink="ink"
        paper="paper"
        appearance="light"
        onItems={onItems}
        onFiles={onFiles}
      />,
    );
    latest.onChange?.(
      [imageElement],
      { pendingImageElementId: "img-1", selectedElementIds: {} },
      { "file-1": { mimeType: "image/png", dataURL: "data:image/png;base64,aaa" } },
    );
    expect(onItems).not.toHaveBeenCalled();
    expect(onFiles).toHaveBeenCalledWith({
      "file-1": { mimeType: "image/png", dataURL: "data:image/png;base64,aaa" },
    });
    expect(api.addFiles).toHaveBeenCalled();
  });

  it("commits the inserted image and returns the cursor to selection", () => {
    const onItems = vi.fn();
    render(
      <CanvasPane
        sheet="freehand-1"
        type="webApp"
        items={[]}
        ink="ink"
        paper="paper"
        appearance="light"
        onItems={onItems}
      />,
    );
    latest.onChange?.(
      [imageElement],
      { pendingImageElementId: "img-1", selectedElementIds: {} },
      { "file-1": { mimeType: "image/png", dataURL: "data:image/png;base64,aaa" } },
    );
    latest.onChange?.([imageElement], { pendingImageElementId: null, selectedElementIds: {} }, {});
    expect(api.setActiveTool).toHaveBeenCalledWith({ type: "selection" });
    expect(onItems).toHaveBeenCalled();
    const items = onItems.mock.calls.at(-1)?.[0] as Array<{ id: string; kind: string; file?: string }>;
    expect(items.some((item) => item.id === "img-1" && item.kind === "image" && item.file === "file-1")).toBe(true);
  });
});
