import { emptySnapshot, type ElyxStatus, type Snapshot } from "@p10ns11y/sdk";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createActor } from "xstate";
import { BoardView } from "./BoardView";
import { diagramCanvasMachine } from "./diagramCanvasMachine";
import { ElyxCanvas } from "./ElyxCanvas";
import type { BoardState } from "./index";

vi.mock("./CanvasPane", () => ({
  CanvasPane: () => <div data-testid="sketch-canvas">Excalidraw Sketch</div>,
}));

// Minimal valid 1x1 PNG header bytes encoded as base64 (starts with 89 50 4E 47)
const VALID_PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

const SAMPLE_TREE = {
  id: "root-screen",
  name: "Dashboard",
  kind: "frame",
  absoluteBounds: { x: 0, y: 0, width: 1280, height: 800 },
  children: [
    {
      id: "cta-primary",
      name: "Primary CTA",
      ref: "Button",
      kind: "component",
      doc: "Submits the active order form.",
      absoluteBounds: { x: 48, y: 120, width: 180, height: 44 },
      meta: { code: { file: "src/components/OrderButton.tsx", symbol: "OrderButton", line: 18 } },
      instanceOf: { file: "design/kit.elyx", symbol: "Button", variant: "solid" },
      tokens: { background: "--primary", radius: "--radius-md" },
    },
  ],
};

function mockFetchForElyx(
  options: {
    diagnostics?: { status: "clean" | "issues" | "scan-failed"; issues: unknown[]; error?: string };
  } = {},
) {
  const diag = options.diagnostics ?? { status: "clean", issues: [] };
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith("/integrations/elyx/render")) {
      return new Response(JSON.stringify({ mimeType: "image/png", base64: VALID_PNG_BASE64, bytes: 68 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.endsWith("/integrations/elyx/tree")) {
      return new Response(JSON.stringify({ tree: SAMPLE_TREE }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.endsWith("/integrations/elyx/tokens")) {
      return new Response(JSON.stringify({ tokens: { ".cta": { background: "var(--primary)" } } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.endsWith("/integrations/elyx/diagnostics")) {
      return new Response(JSON.stringify(diag), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });
  });
}

function makeBoard(elyxStatus: ElyxStatus, activeSheet: string = "app"): BoardState {
  const state: Snapshot = {
    ...emptySnapshot(),
    type: "webApp",
    text: "Order tracking app",
    activeSheet,
    freehand: activeSheet.startsWith("freehand") ? [{ id: activeSheet, title: "Freehand" }] : [],
  };
  const diagramActor = createActor(diagramCanvasMachine).start();
  diagramActor.send({ type: "SELECT_SHEET", sheet: activeSheet });

  return {
    state,
    setState: vi.fn(),
    commit: vi.fn(),
    projectId: "proj-1",
    projects: [],
    openProject: vi.fn(),
    leaveProject: vi.fn(),
    forgetProject: vi.fn(),
    railOpen: false,
    toggleRail: vi.fn(),
    panel: "none",
    agentFull: false,
    setAgentFull: vi.fn(),
    zen: false,
    zenListening: false,
    enterZen: vi.fn(),
    exitZen: vi.fn(),
    toggleZenVoice: vi.fn(),
    closeInspector: vi.fn(),
    openQuestions: vi.fn(),
    openAgent: vi.fn(),
    status: "",
    setStatus: vi.fn(),
    undo: null,
    setUndo: vi.fn(),
    quietUndo: { current: false },
    agentAsk: null,
    selection: [],
    setSelection: vi.fn(),
    addOpen: false,
    setAddOpen: vi.fn(),
    voice: {
      canListen: false,
      listening: false,
      pending: null,
      heard: null,
      toggle: vi.fn(),
      stop: vi.fn(),
      confirm: vi.fn(),
      cancel: vi.fn(),
      hold: vi.fn(),
    },
    diagramSpecs: {},
    setDiagramSpec: vi.fn(),
    canvasMode: "sketch",
    setCanvasMode: vi.fn(),
    selectSheet: vi.fn(),
    diagramActor,
    htmlBlobs: {},
    setHtmlBlob: vi.fn(),
    elyxStatus,
    elyxFile: elyxStatus.files?.[0] ?? "",
    setElyxFile: vi.fn(),
    designFace: "design",
    setDesignFace: vi.fn(),
    previewPath: undefined,
  } as unknown as BoardState;
}

const shellMock = {
  role: "desktop" as const,
  appearance: "light" as const,
  openHarness: vi.fn(),
  renderAgent: () => null,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ElyxCanvas", () => {
  it("renders admitted PNG, opens Semantic Passport with meta.code and tokens on layer click, and closes on Escape", async () => {
    mockFetchForElyx({ diagnostics: { status: "clean", issues: [] } });
    const onAnnotateInSketch = vi.fn();

    render(
      <ElyxCanvas
        files={["design/app.elyx", "design/checkout.elyx"]}
        activeFile="design/app.elyx"
        appearance="light"
        onSelectFile={vi.fn()}
        onAnnotateInSketch={onAnnotateInSketch}
      />,
    );

    const img = await screen.findByRole("img", { name: /Elyx render of app\.elyx/i });
    expect(img.getAttribute("src")).toBe(`data:image/png;base64,${VALID_PNG_BASE64}`);
    expect(img.className).toContain("max-w-full");
    expect(img.className).toContain("h-auto");
    expect(img.className).not.toMatch(/(?:^|\s)h-full(?:\s|$)/);
    expect(img.className).not.toMatch(/(?:^|\s)w-full(?:\s|$)/);
    const stage = img.closest("[data-slot='elyx-stage']");
    expect(stage).toBeTruthy();
    expect(stage?.className).toContain("inline-block");
    expect(stage?.className).not.toMatch(/(?:^|\s)h-full(?:\s|$)/);
    expect(stage?.querySelector("img")).toBe(img);
    const hitboxSvg = await waitFor(() => {
      const node = document.querySelector("svg[aria-label='Elyx layer hitboxes']");
      expect(node).toBeTruthy();
      return node;
    });
    expect(hitboxSvg?.parentElement).toBe(stage);
    expect(hitboxSvg?.classList.contains("absolute")).toBe(true);
    expect(await screen.findByText("Clean")).toBeTruthy();

    const ctaHitbox = await screen.findByRole("button", { name: "Inspect layer Primary CTA" });
    fireEvent.click(ctaHitbox);

    const passport = await screen.findByRole("region", { name: "Semantic passport for Primary CTA" });
    expect(passport).toBeTruthy();
    expect(screen.getByText("Submits the active order form.")).toBeTruthy();
    expect(screen.getByText("src/components/OrderButton.tsx#OrderButton:18")).toBeTruthy();
    expect(screen.getByText("design/kit.elyx#Button")).toBeTruthy();
    expect(screen.getByText("solid")).toBeTruthy();
    expect(screen.getByText("--primary")).toBeTruthy();
    expect(screen.getByText("--radius-md")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Inspect CSS" }));
    expect(await screen.findByText(/var\(--primary\)/)).toBeTruthy();

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Semantic passport for Primary CTA" })).toBeNull();
    });

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Markup in Freehand/i }));
    expect(onAnnotateInSketch).toHaveBeenCalledWith(
      expect.objectContaining({
        file: "design/app.elyx",
        dataURL: `data:image/png;base64,${VALID_PNG_BASE64}`,
        width: 1280,
        height: 800,
      }),
    );
  });

  it("renders Scan failed and never Clean when diagnostics scan fails", async () => {
    mockFetchForElyx({
      diagnostics: { status: "scan-failed", issues: [], error: "elyx diagnostics exited 1" },
    });

    render(
      <ElyxCanvas
        files={["design/app.elyx"]}
        activeFile="design/app.elyx"
        appearance="dark"
        onSelectFile={vi.fn()}
        onAnnotateInSketch={vi.fn()}
      />,
    );

    expect(await screen.findByText("Scan failed")).toBeTruthy();
    expect(screen.queryByText("Clean")).toBeNull();
  });
});

describe("BoardView Elyx integration boundary", () => {
  it.each<ElyxStatus>([{ status: "off" }, { status: "no-files" }, { status: "no-binary" }])(
    "keeps Excalidraw off App Sketch and shows Elyx setup empty state when elyxStatus is $status",
    (status) => {
      const board = makeBoard(status, "app");
      render(<BoardView board={board} shell={shellMock} />);

      expect(screen.queryByTestId("sketch-canvas")).toBeNull();
      expect(screen.queryByRole("group", { name: "App Sketch mode" })).toBeNull();
      expect(screen.getByText("No Design screen yet")).toBeTruthy();
      expect(screen.getByRole("button", { name: /Open freehand sketch/i })).toBeTruthy();
    },
  );

  it("renders ElyxCanvas directly on App Sketch when ready with no Elyx/Sketch toggle", async () => {
    mockFetchForElyx();
    const board = makeBoard({ status: "ready", version: "1.0.3", files: ["design/app.elyx"] }, "app");
    render(<BoardView board={board} shell={shellMock} />);

    expect(screen.queryByRole("group", { name: "App Sketch mode" })).toBeNull();
    expect(await screen.findByRole("img", { name: /Elyx render of app\.elyx/i })).toBeTruthy();
    expect(screen.queryByTestId("sketch-canvas")).toBeNull();
  });

  it("reserves Excalidraw CanvasPane for freehand sheets", () => {
    const board = makeBoard({ status: "ready", version: "1.0.3", files: ["design/app.elyx"] }, "freehand-1");
    render(<BoardView board={board} shell={shellMock} />);

    expect(screen.getByTestId("sketch-canvas")).toBeTruthy();
  });
});
