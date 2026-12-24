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
    expect(screen.getByTitle("Example app preview").getAttribute("src")).toBe("/runner/examples/kiln?theme=light");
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
});
