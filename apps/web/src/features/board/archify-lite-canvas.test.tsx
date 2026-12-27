import {
  ARCHIFY_LITE_MAX_BYTES,
  archifySvgTokens,
  byteSizeOfSpec,
  emptySnapshot,
  type ArchifyLiteSpec,
  type SheetItem,
  type Snapshot,
} from "@p10ns11y/sdk";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";
import { useMachineActor } from "@/lib/actor";
import { ArchifyLiteCanvas, exportPopoverAnchorRect } from "./ArchifyLiteCanvas";
import { BoardView } from "./BoardView";
import { templateFor } from "./catalog";
import { deleteDiagramBlob, getDiagramBlob, hasScripts, putDiagramBlob, sanitizeHtmlCard } from "./diagramBlobStore";
import { diagramCanvasMachine } from "./diagramCanvasMachine";
import type { BoardState } from "./index";

vi.mock("./CanvasPane", () => ({
  CanvasPane: () => <div data-testid="canvas" />,
}));

const downloadText = vi.fn();
vi.mock("@/lib/media", async () => {
  const actual = await vi.importActual<typeof import("@/lib/media")>("@/lib/media");
  return { ...actual, downloadText: (...args: unknown[]) => downloadText(...args) };
});

const SAMPLE_SPEC: ArchifyLiteSpec = {
  version: 1,
  id: "sample-sys",
  title: "Sample System",
  type: "architecture",
  preset: "editorial",
  groups: [
    { id: "clients", label: "Clients", role: "frontend" },
    { id: "core", label: "Core", role: "backend" },
  ],
  nodes: [
    {
      id: "web",
      label: "Web Client",
      sublabel: "React",
      role: "frontend",
      group: "clients",
      summary: "Interactive browser client.",
      cite: { path: "apps/web/src/App.tsx", lines: "1-40" },
    },
    {
      id: "api",
      label: "Core API",
      sublabel: "Node / HTTP",
      role: "backend",
      group: "core",
      summary: "Handles requests and invariants.",
    },
    {
      id: "db",
      label: "Primary DB",
      sublabel: "Postgres",
      role: "database",
      summary: "Persistent relational storage.",
    },
  ],
  edges: [
    { id: "e-web-api", from: "web", to: "api", label: "HTTPS", kind: "emphasis" },
    { id: "e-api-db", from: "api", to: "db", label: "SQL", kind: "normal" },
  ],
};

describe("ArchifyLiteCanvas", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renders nodes and edges and toggles Still <-> Live motion with .archify-live", async () => {
    const user = userEvent.setup();
    const { container } = render(<ArchifyLiteCanvas spec={SAMPLE_SPEC} sheetId="system" />);

    expect(screen.getByRole("group", { name: "Sample System" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Web Client React" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Core API Node / HTTP" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Primary DB Postgres" })).toBeTruthy();
    expect(container.querySelectorAll("[data-edge-id]")).toHaveLength(2);

    const wrapper = container.querySelector("[data-archify-canvas='true']");
    expect(wrapper?.classList.contains("archify-live")).toBe(false);

    const toggle = screen.getByRole("button", { name: "Switch motion to Live" });
    await user.click(toggle);

    expect(wrapper?.classList.contains("archify-live")).toBe(true);
    expect(localStorage.getItem("visualizer.motion.v1")).toBe("live");
    expect(container.querySelectorAll(".archify-comet").length).toBeGreaterThan(0);
    expect(container.querySelectorAll(".archify-comet animateMotion").length).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: "Switch motion to Still" }));
    expect(wrapper?.classList.contains("archify-live")).toBe(false);
    expect(localStorage.getItem("visualizer.motion.v1")).toBe("still");
  });

  it("opens Semantic Passport on node click and closes on Escape", async () => {
    const user = userEvent.setup();
    render(<ArchifyLiteCanvas spec={SAMPLE_SPEC} sheetId="system" />);

    await user.click(screen.getByRole("button", { name: "Web Client React" }));
    const dialog = screen.getByRole("dialog", { name: "Passport: Web Client" });
    expect(dialog).toBeTruthy();
    expect(screen.getByText("Interactive browser client.")).toBeTruthy();
    expect(screen.getByText("apps/web/src/App.tsx:1-40")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Close passport" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Passport: Web Client" })).toBeNull();
  });

  it("runs Route Probe between two nodes and highlights the directed path", async () => {
    const user = userEvent.setup();
    const { container } = render(<ArchifyLiteCanvas spec={SAMPLE_SPEC} sheetId="system" />);

    await user.click(screen.getByRole("button", { name: "Web Client React" }));
    await user.click(screen.getByRole("button", { name: "Trace route from here" }));

    expect(screen.getByText(/click a target node/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Primary DB Postgres" }));

    const activeNodes = container.querySelectorAll("[data-node-id][data-route-active='true']");
    const activeEdges = container.querySelectorAll("[data-edge-id][data-route-active='true']");
    expect(activeNodes).toHaveLength(3);
    expect(activeEdges).toHaveLength(2);

    expect(screen.getByRole("button", { name: "Clear route" }).getAttribute("data-agent-confirm")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Clear route" }));
    expect(container.querySelectorAll("[data-route-active='true']")).toHaveLength(0);
  });

  it("projects the spec to editable Excalidraw SheetItems via onProjectToExcalidraw", async () => {
    const user = userEvent.setup();
    let projected: SheetItem[] = [];
    render(
      <ArchifyLiteCanvas
        spec={SAMPLE_SPEC}
        sheetId="system"
        onProjectToExcalidraw={(items) => {
          projected = items;
        }}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Export diagram" }));
    await user.click(screen.getByRole("button", { name: "Project to Excalidraw", hidden: true }));
    expect(projected.length).toBeGreaterThanOrEqual(5);
    expect(projected.some((item) => item.id === "al-sample-sys-n-web" && item.sheet === "system")).toBe(true);
    expect(projected.some((item) => item.id === "al-sample-sys-e-e-web-api" && item.kind === "arrow")).toBe(true);
  });

  it("renders scripted HTML blobs strictly inside a sandboxed iframe", async () => {
    await putDiagramBlob("html-scripted", {
      mimeType: "text/html",
      content: "<div>Hi</div><script>window.alert(1)</script>",
    });
    const { container } = render(<ArchifyLiteCanvas spec={SAMPLE_SPEC} sheetId="system" htmlBlobId="html-scripted" />);

    await waitFor(() => expect(container.querySelector("[data-html-preview='true']")).toBeTruthy());
    const preview = container.querySelector("[data-html-preview='true']");
    expect(preview?.getAttribute("data-html-mode")).toBe("sandboxed-iframe");
    const iframe = screen.getByTitle("Diagram preview");
    expect(iframe.getAttribute("sandbox")).toBe("allow-scripts");
    await deleteDiagramBlob("html-scripted");
  });

  it("selects presets via Visual identity popover and cycles with S key", async () => {
    const user = userEvent.setup();
    delete document.documentElement.dataset.preset;
    render(<ArchifyLiteCanvas spec={SAMPLE_SPEC} sheetId="system" />);

    const presetBtn = screen.getByRole("button", { name: "Style preset: Editorial" });
    await user.click(presetBtn);
    expect(screen.getByText("Visual identity")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Classic/, hidden: true }));
    expect(document.documentElement.dataset.preset).toBe("classic");
    expect(screen.getByRole("button", { name: "Style preset: Classic" })).toBeTruthy();

    await user.keyboard("s");
    expect(document.documentElement.dataset.preset).toBe("signal-flow");
    expect(screen.getByRole("button", { name: "Style preset: Signal Flow" })).toBeTruthy();
  });

  it("downloads a standalone hex-inlined SVG, downloads Mermaid (.mmd), and copies Mermaid from the export menu", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    downloadText.mockClear();
    localStorage.setItem("visualizer.preset.v1", "signal-flow");
    document.documentElement.dataset.preset = "signal-flow";
    const status = vi.fn();
    render(<ArchifyLiteCanvas spec={SAMPLE_SPEC} sheetId="system" appearance="dark" onStatus={status} />);
    await user.click(screen.getByRole("button", { name: "Export diagram" }));
    const svgBtn = screen.getByRole("button", { name: "Download SVG (.svg)", hidden: true });
    expect(svgBtn.getAttribute("aria-label")).toBeNull();
    await user.click(svgBtn);
    expect(downloadText).toHaveBeenCalled();
    const svgCall = downloadText.mock.calls.find((call) => String(call[0]).endsWith(".svg"));
    expect(svgCall?.[1]).toContain("<svg ");
    expect(svgCall?.[1]).toContain('data-kind="frontend"');
    expect(svgCall?.[1]).toContain('data-from="web"');
    expect(svgCall?.[1]).toContain("<text ");
    expect(String(svgCall?.[1])).not.toContain("var(--");
    expect(String(svgCall?.[1])).toContain(archifySvgTokens("signal-flow", "dark").bg);

    await user.click(screen.getByRole("button", { name: "Export diagram" }));
    const mermaidBtn = screen.getByRole("button", { name: "Download Mermaid (.mmd)", hidden: true });
    expect(mermaidBtn.getAttribute("aria-label")).toBeNull();
    await user.click(mermaidBtn);
    const mermaidCall = downloadText.mock.calls.find((call) => String(call[0]).endsWith(".mmd"));
    expect(mermaidCall?.[1]).toContain("flowchart LR");
    expect(mermaidCall?.[1]).toContain('web["Web Client"]');

    await user.click(screen.getByRole("button", { name: "Export diagram" }));
    await user.click(screen.getByRole("button", { name: "Copy Mermaid", hidden: true }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("flowchart LR"));
    expect(status).toHaveBeenCalledWith("Copied Mermaid (.mmd).");
  });

  it("filters nodes and edges with Semantic Lens role pills and toggles off cleanly", async () => {
    const user = userEvent.setup();
    const { container } = render(<ArchifyLiteCanvas spec={SAMPLE_SPEC} sheetId="system" />);

    const frontendPill = screen.getByRole("button", { name: "Filter role: frontend" });
    await user.click(frontendPill);

    expect(frontendPill.getAttribute("aria-pressed")).toBe("true");
    const webNode = container.querySelector("[data-node-id='web']");
    const dbNode = container.querySelector("[data-node-id='db']");
    expect(webNode?.getAttribute("opacity")).toBe("1");
    expect(dbNode?.getAttribute("opacity")).toBe("0.22");
    expect(dbNode?.getAttribute("data-lens-dimmed")).toBe("true");

    // Edge api->db has no frontend endpoint, so it dims; non-matching group also dims
    const apiDbEdge = container.querySelector("[data-edge-id='e-api-db']");
    expect(apiDbEdge?.getAttribute("opacity")).toBe("0.22");
    const coreGroup = container.querySelector("[data-group-id='core']");
    expect(coreGroup?.getAttribute("opacity")).toBe("0.3");

    // Clicking again clears the lens
    await user.click(frontendPill);
    expect(frontendPill.getAttribute("aria-pressed")).toBe("false");
    expect(dbNode?.getAttribute("opacity")).toBe("1");
    expect(container.querySelectorAll("[data-lens-dimmed='true']")).toHaveLength(0);
  });

  it("renders the IR byte budget badge under 6 KB and resets zoom with 0 key", async () => {
    const user = userEvent.setup();
    const { container } = render(<ArchifyLiteCanvas spec={SAMPLE_SPEC} sheetId="system" />);

    const budget = container.querySelector("[data-ir-budget='true']");
    expect(budget?.textContent).toMatch(/^\d+\.\d KB \/ 6 KB$/);
    expect(byteSizeOfSpec(SAMPLE_SPEC)).toBeLessThanOrEqual(ARCHIFY_LITE_MAX_BYTES);

    await user.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByText("120%")).toBeTruthy();
    await user.keyboard("0");
    expect(screen.getByText("100%")).toBeTruthy();
  });

  it("keeps System on ArchifyLiteCanvas with View | Edit toggle, edits nodes in place, adds/removes nodes, and hides toggle on App Sketch", async () => {
    const user = userEvent.setup();

    function Harness() {
      const [snapshot, setSnapshot] = useState<Snapshot>(() => ({
        ...emptySnapshot(),
        type: "saas",
        text: "SaaS checkout",
        activeSheet: "app",
        items: [],
      }));
      const [diagramSpecs, setDiagramSpecs] = useState<Record<string, ArchifyLiteSpec>>({
        system: SAMPLE_SPEC,
      });
      const [status, setStatus] = useState("");
      const diagramActor = useMachineActor(diagramCanvasMachine);
      const [, setTick] = useState(0);
      useEffect(() => {
        const sub = diagramActor.current.subscribe(() => setTick((n) => n + 1));
        diagramActor.current.send({ type: "SELECT_SHEET", sheet: "app" });
        return () => sub.unsubscribe();
      }, [diagramActor]);
      const snap = diagramActor.current.getSnapshot();
      const canvasMode: "view" | "edit" | "sketch" = snap.matches("sketchMode")
        ? "sketch"
        : snap.matches("editMode")
          ? "edit"
          : "view";
      const mockBoard = {
        state: snapshot,
        setState: setSnapshot,
        commit: (next: { state: Snapshot }) => setSnapshot(next.state),
        projectId: undefined,
        projects: [],
        openProject: () => {},
        leaveProject: () => {},
        forgetProject: () => {},
        railOpen: false,
        toggleRail: () => {},
        panel: "none" as const,
        agentFull: false,
        setAgentFull: () => {},
        zen: false,
        zenListening: false,
        enterZen: () => {},
        exitZen: () => {},
        toggleZenVoice: () => {},
        closeInspector: () => {},
        openQuestions: () => {},
        openAgent: () => {},
        status,
        setStatus,
        undo: null,
        setUndo: () => {},
        quietUndo: { current: false },
        agentAsk: null,
        selection: [],
        setSelection: () => {},
        addOpen: false,
        setAddOpen: () => {},
        voice: {
          supported: false,
          canListen: false,
          listening: false,
          toggle: () => {},
          stop: () => {},
          pending: null,
          hold: () => {},
          confirm: () => {},
          cancel: () => {},
        },
        diagramSpecs,
        setDiagramSpec: (sheet: string, spec: ArchifyLiteSpec) => setDiagramSpecs((cur) => ({ ...cur, [sheet]: spec })),
        canvasMode,
        setCanvasMode: (sheet: string, mode: "view" | "edit" | "diagram") => {
          if (diagramActor.current.getSnapshot().context.sheet !== sheet) {
            diagramActor.current.send({ type: "SELECT_SHEET", sheet });
          }
          diagramActor.current.send({ type: mode === "edit" ? "SET_MODE_EDIT" : "SET_MODE_VIEW" });
        },
        selectSheet: (sheet: string) => diagramActor.current.send({ type: "SELECT_SHEET", sheet }),
        diagramActor: diagramActor.current,
        htmlBlobs: {},
        setHtmlBlob: () => {},
      } as unknown as BoardState;

      return (
        <BoardView
          board={mockBoard}
          shell={{
            role: "desktop",
            appearance: "light",
            openHarness: () => {},
            renderAgent: () => null,
          }}
        />
      );
    }

    const { container } = render(<Harness />);
    // Design is Elyx-only: keeps Excalidraw off Design and hides View | Edit toggle
    expect(screen.queryByTestId("canvas")).toBeNull();
    expect(screen.getByText("No Design screen yet")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "System mode" })).toBeNull();

    // Switching to System renders ArchifyLiteCanvas in View mode and reveals View | Edit toggle
    await user.click(screen.getByRole("button", { name: "System" }));
    expect(container.querySelector("[data-archify-canvas='true']")).toBeTruthy();
    expect(screen.queryByTestId("canvas")).toBeNull();
    expect(screen.getByRole("button", { name: "View" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Edit" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByRole("button", { name: "Add node" })).toBeNull();

    // Switching System to Edit stays on ArchifyLiteCanvas and shows + Add node
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(container.querySelector("[data-archify-canvas='true']")).toBeTruthy();
    expect(screen.queryByTestId("canvas")).toBeNull();
    expect(screen.getByRole("button", { name: "Edit" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Add node" })).toBeTruthy();

    // Clicking a node in Edit mode opens Edit node card (not read-only Passport)
    await user.click(screen.getByRole("button", { name: "Web Client React" }));
    expect(screen.getByRole("dialog", { name: "Edit node: Web Client" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Passport: Web Client" })).toBeNull();

    // Editing label and role updates the live SVG node immediately
    const labelInput = screen.getByLabelText("Node label");
    await user.clear(labelInput);
    await user.type(labelInput, "Edge Gateway");
    expect(screen.getByRole("button", { name: "Edge Gateway React" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Set role: security" }));
    const editedNode = container.querySelector("[data-node-id='web']");
    expect(editedNode?.getAttribute("data-node-role")).toBe("security");

    // Adding a node creates a new node + edge and selects it for editing
    await user.click(screen.getByRole("button", { name: "Add node" }));
    expect(container.querySelectorAll("[data-node-id]")).toHaveLength(4);
    expect(container.querySelectorAll("[data-edge-id]")).toHaveLength(3);

    // Removing the newly added node prunes it and its connected edge
    await user.click(screen.getByRole("button", { name: "Remove node" }));
    expect(container.querySelectorAll("[data-node-id]")).toHaveLength(3);
    expect(container.querySelectorAll("[data-edge-id]")).toHaveLength(2);

    // Switching back to View returns to read-only ArchifyLiteCanvas
    await user.click(screen.getByRole("button", { name: "View" }));
    expect(screen.getByRole("button", { name: "View" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("button", { name: "Add node" })).toBeNull();
  });

  it("suppresses hardcoded system template boxes once system has any projected or drawn items", () => {
    expect(templateFor("system", "saas", []).length).toBeGreaterThan(0);
    expect(templateFor("system", "saas", [{ id: "al-sample-n-web", sheet: "system" }])).toEqual([]);
  });

  it("keeps the export popover anchor unchanged when room above the composer is sufficient, and lifts it when tight", () => {
    const trigger = { x: 180, y: 150, width: 100, height: 44 };
    expect(exportPopoverAnchorRect(trigger, 250, null)).toEqual(trigger);
    expect(exportPopoverAnchorRect(trigger, 250, 720)).toEqual(trigger);
    expect(exportPopoverAnchorRect(trigger, 250, 462)).toEqual(trigger);

    const lifted = exportPopoverAnchorRect(trigger, 250, 442);
    expect(lifted.x).toBe(trigger.x);
    expect(lifted.width).toBe(trigger.width);
    expect(lifted.height).toBe(0);
    const popoverTop = lifted.y + 6;
    const popoverBottom = popoverTop + 250;
    expect(popoverTop).toBeGreaterThanOrEqual(8);
    expect(popoverBottom).toBeLessThanOrEqual(442 - 8);
    expect(popoverBottom).toBe(430);

    const clamped = exportPopoverAnchorRect(trigger, 300, 260);
    expect(clamped.y).toBe(2);
    expect(clamped.y + 6).toBe(8);

    const zeroClamped = exportPopoverAnchorRect(trigger, 300, 260, 12, 12, 8);
    expect(zeroClamped.y).toBe(0);
  });
});

describe("diagramBlobStore", () => {
  it("stores, retrieves, and deletes blobs without using localStorage", async () => {
    localStorage.clear();
    await putDiagramBlob("blob-1", { mimeType: "text/html", content: "<p>Hello</p>" });
    expect(localStorage.length).toBe(0);

    const fetched = await getDiagramBlob("blob-1");
    expect(fetched?.fileId).toBe("blob-1");
    expect(fetched?.mimeType).toBe("text/html");
    expect(fetched?.content).toBe("<p>Hello</p>");

    await deleteDiagramBlob("blob-1");
    expect(await getDiagramBlob("blob-1")).toBeNull();
  });

  it("detects scripts and sanitizes inline script tags and event handlers", () => {
    const dirty = '<div onclick="evil()"><a href="javascript:alert(1)">Link</a><script>alert(2)</script>Safe</div>';
    expect(hasScripts(dirty)).toBe(true);
    expect(hasScripts("<section><h1>Clean</h1></section>")).toBe(false);

    const cleaned = sanitizeHtmlCard(dirty);
    expect(cleaned).not.toContain("<script");
    expect(cleaned).not.toContain("onclick");
    expect(cleaned).not.toContain("javascript:");
    expect(cleaned).toContain("Safe");
  });
});
