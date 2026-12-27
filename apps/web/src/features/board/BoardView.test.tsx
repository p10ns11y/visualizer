import { emptySnapshot, type Snapshot } from "@p10ns11y/sdk";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createActor } from "xstate";
import { BoardView } from "./BoardView";
import { diagramCanvasMachine } from "./diagramCanvasMachine";
import type { BoardState } from "./index";

vi.mock("./CanvasPane", () => ({
  CanvasPane: () => <div data-testid="canvas" />,
}));

function makeBoard(overrides: Partial<BoardState> = {}): BoardState {
  const state: Snapshot = {
    ...emptySnapshot(),
    type: "webApp",
    text: "Kiln & Co.",
    activeSheet: "app",
  };
  const diagramActor = createActor(diagramCanvasMachine).start();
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
      send: vi.fn(),
      run: vi.fn(),
      answer: vi.fn(),
      recognises: () => false,
    },
    diagramSpecs: {},
    setDiagramSpec: vi.fn(),
    canvasMode: "view",
    setCanvasMode: vi.fn(),
    selectSheet: vi.fn(),
    diagramActor,
    htmlBlobs: {},
    setHtmlBlob: vi.fn(),
    elyxStatus: { status: "ready", files: ["design/screens/landing.elyx"] },
    elyxFile: "design/screens/landing.elyx",
    setElyxFile: vi.fn(),
    designFace: "preview",
    setDesignFace: vi.fn(),
    previewPath: "/runner/examples/kiln",
    storePhase: "ready",
    ...overrides,
  } as unknown as BoardState;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("BoardView", () => {
  it("keeps Design and Preview inside the centered Zen pill", () => {
    vi.stubGlobal(
      "SpeechRecognition",
      class {
        continuous = false;
        interimResults = false;
        lang = "";
        start() {}
        stop() {}
      },
    );
    render(
      <BoardView
        board={makeBoard({ zen: true })}
        shell={{ role: "desktop", appearance: "light", openHarness: vi.fn(), renderAgent: () => null }}
      />,
    );
    const face = screen.getByRole("radiogroup", { name: "Design face" });
    const talk = screen.getByRole("button", { name: "Talk in Zen mode" });
    const exit = screen.getByRole("button", { name: "Exit Zen mode" });
    const pill = talk.parentElement;
    expect(pill).toBe(exit.parentElement);
    expect(pill?.contains(face)).toBe(true);
    expect(face.className).not.toContain("bottom-3");
    expect(face.className).not.toContain("left-3");
    expect(pill?.className).toContain("left-1/2");
    expect(screen.getByTitle("Preview: Example, /runner/examples/kiln").getAttribute("src")).toBe(
      "/runner/examples/kiln?theme=light",
    );
  });

  it("makes the mobile Notes scroller keyboard reachable", async () => {
    const user = userEvent.setup();
    render(
      <BoardView
        board={makeBoard({ designFace: "design" })}
        shell={{ role: "mobile", appearance: "light", openHarness: vi.fn(), renderAgent: () => null }}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Notes" }));
    const notes = screen.getByLabelText("Notes on this sheet");
    expect(notes.getAttribute("tabindex")).toBe("0");
    expect(notes.className).toContain("overflow-y-auto");
    expect(screen.getAllByLabelText("Notes on this sheet")).toHaveLength(1);
  });

  it("renders Questions, Agent, and Projects as overlay drawers without flipping flex direction or calling getComputedStyle on toggles", () => {
    const styleSpy = vi.spyOn(window, "getComputedStyle");
    const projects = [
      {
        id: "proj-1",
        title: "Kiln & Co.",
        type: "webApp",
        done: false,
        updatedAt: Date.now(),
        snapshot: { ...emptySnapshot(), type: "webApp" as const, text: "Kiln & Co." },
      },
    ];
    const shell = {
      role: "desktop" as const,
      appearance: "light" as const,
      openHarness: vi.fn(),
      renderAgent: () => <section aria-label="Local agent">Agent panel</section>,
    };

    const { rerender } = render(<BoardView board={makeBoard({ projects, panel: "none" })} shell={shell} />);
    styleSpy.mockClear();

    const canvas = screen.getByLabelText("Canvas");
    const wrapper = canvas.parentElement;
    expect(wrapper?.className).toContain("flex-col");
    expect(wrapper?.className).not.toContain("flex-row");
    expect(wrapper?.getAttribute("data-split")).toBeNull();

    rerender(<BoardView board={makeBoard({ projects, panel: "questions" })} shell={shell} />);
    const qDrawer = document.querySelector<HTMLElement>("[data-overlay-drawer='questions']");
    expect(qDrawer).not.toBeNull();
    expect(qDrawer?.className).toContain("absolute");
    expect(qDrawer?.className).toContain("left-3");
    expect(qDrawer?.className).toContain("bottom-14");
    expect(qDrawer?.className).toContain("anim-drawer-left");
    expect(wrapper?.className).toContain("flex-col");
    expect(wrapper?.className).not.toContain("flex-row");
    expect(wrapper?.getAttribute("data-split")).toBeNull();
    expect(wrapper?.firstElementChild).toBe(canvas);

    rerender(<BoardView board={makeBoard({ projects, panel: "agent" })} shell={shell} />);
    const aDrawer = document.querySelector<HTMLElement>("[data-overlay-drawer='agent']");
    expect(aDrawer).not.toBeNull();
    expect(aDrawer?.className).toContain("absolute");
    expect(aDrawer?.className).toContain("right-3");
    expect(aDrawer?.className).toContain("bottom-14");
    expect(aDrawer?.className).toContain("anim-drawer-right");
    expect(wrapper?.className).toContain("flex-col");
    expect(wrapper?.className).not.toContain("flex-row");
    expect(wrapper?.firstElementChild).toBe(canvas);

    rerender(<BoardView board={makeBoard({ projects, panel: "none", railOpen: true })} shell={shell} />);
    const pDrawer = document.querySelector<HTMLElement>("[data-overlay-drawer='projects']");
    expect(pDrawer).not.toBeNull();
    expect(pDrawer?.className).toContain("absolute");
    expect(pDrawer?.className).toContain("right-3");
    expect(pDrawer?.className).toContain("bottom-14");
    expect(wrapper?.className).toContain("flex-col");
    expect(wrapper?.className).not.toContain("flex-row");
    expect(wrapper?.firstElementChild).toBe(canvas);

    expect(styleSpy).not.toHaveBeenCalled();

    rerender(<BoardView board={makeBoard({ projects, panel: "agent", agentFull: true })} shell={shell} />);
    expect(canvas.className).toContain("hidden");
    expect(document.querySelector("[data-overlay-drawer='agent']")).toBeNull();
    expect(screen.getByRole("region", { name: "Local agent" })).toBeTruthy();

    styleSpy.mockRestore();
  });

  it("keeps the canvas box stable across rapid Questions, Agent, and Projects switches", () => {
    const styleSpy = vi.spyOn(window, "getComputedStyle");
    const projects = [
      {
        id: "proj-1",
        title: "Kiln & Co.",
        type: "webApp",
        done: false,
        updatedAt: Date.now(),
        snapshot: { ...emptySnapshot(), type: "webApp" as const, text: "Kiln & Co." },
      },
    ];
    const shell = {
      role: "desktop" as const,
      appearance: "light" as const,
      openHarness: vi.fn(),
      renderAgent: () => <section aria-label="Local agent">Agent panel</section>,
    };
    const { rerender } = render(<BoardView board={makeBoard({ projects, panel: "none" })} shell={shell} />);
    const canvas = screen.getByLabelText("Canvas");
    styleSpy.mockClear();

    rerender(<BoardView board={makeBoard({ projects, panel: "questions" })} shell={shell} />);
    rerender(<BoardView board={makeBoard({ projects, panel: "agent" })} shell={shell} />);
    rerender(<BoardView board={makeBoard({ projects, panel: "none", railOpen: true })} shell={shell} />);
    rerender(<BoardView board={makeBoard({ projects, panel: "questions" })} shell={shell} />);
    rerender(<BoardView board={makeBoard({ projects, panel: "agent" })} shell={shell} />);

    expect(screen.getByLabelText("Canvas")).toBe(canvas);
    expect(canvas.className).not.toContain("transition-all");
    expect(styleSpy).not.toHaveBeenCalled();
    styleSpy.mockRestore();
  });
});
