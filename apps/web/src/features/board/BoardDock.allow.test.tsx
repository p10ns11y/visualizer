import { emptySnapshot, type Snapshot } from "@p10ns11y/sdk";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { decisionSurfaceOf } from "@/lib/layer-router";
import { BoardDock, allowRouteText } from "./BoardDock";
import type { BoardState } from "./index";

function makeBoard(overrides: Partial<BoardState> = {}): BoardState {
  const base: Snapshot = { ...emptySnapshot(), text: "team wiki", type: "webApp" };
  return {
    state: base,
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
      pending: false,
      toggle: vi.fn(),
      stop: vi.fn(),
      send: vi.fn(),
      run: vi.fn(),
      hold: vi.fn(),
      answer: vi.fn(),
      recognises: () => false,
    },
    diagramSpecs: {},
    setDiagramSpec: vi.fn(),
    canvasMode: "view",
    setCanvasMode: vi.fn(),
    selectSheet: vi.fn(),
    diagramActor: {} as BoardState["diagramActor"],
    htmlBlobs: {},
    setHtmlBlob: vi.fn(),
    elyxStatus: { status: "off" },
    elyxFile: "",
    setElyxFile: vi.fn(),
    designFace: "design" as const,
    setDesignFace: vi.fn(),
    previewPath: undefined,
    storePhase: "ready",
    ...overrides,
  } as unknown as BoardState;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("BoardDock Allow", () => {
  it("routes pending decision text when the draft is empty, and asks for a prompt when nothing is pending", async () => {
    expect(allowRouteText("", "rename header", undefined)).toBe("rename header");
    expect(allowRouteText("  ", "", undefined)).toBe("");
    const surface = decisionSurfaceOf("reset branch", {
      verdict: "ask",
      lane: "human",
      reason: "Needs confirmation.",
    });
    if (!surface) throw new Error("decision surface missing");
    expect(allowRouteText("", "", surface)).toBe("reset branch");

    const capture: { current?: { onresult: ((event: unknown) => void) | null } } = {};
    vi.stubGlobal(
      "SpeechRecognition",
      class {
        continuous = false;
        interimResults = false;
        lang = "";
        onresult: ((event: unknown) => void) | null = null;
        onerror = null;
        start() {
          capture.current = this;
        }
        stop() {}
      },
    );
    const fetchMock = vi.fn(async (..._args: unknown[]) => {
      if (_args[0] === "/runner/decide") {
        return {
          ok: true,
          json: async () => ({
            decision: { verdict: "ask", lane: "human", reason: "Needs confirmation." },
          }),
        };
      }
      return { ok: true, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    localStorage.setItem(
      "visualizer.voice.v1",
      JSON.stringify({ engine: "web-speech", routeLayer: "decision", ttsEnabled: false }),
    );
    const user = userEvent.setup();
    const board = makeBoard();
    render(<BoardDock board={board} studio={false} onAdvance={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Talk" }));
    await user.click(await screen.findByRole("button", { name: "Allow listening" }));
    await waitFor(() => expect(capture.current).toBeTruthy());
    await user.click(screen.getByRole("button", { name: "Expand voice transcript" }));
    act(() => {
      capture.current?.onresult?.({
        resultIndex: 0,
        results: [{ isFinal: true, 0: { transcript: "reset branch" } }],
      });
    });
    await user.click(await screen.findByRole("button", { name: /Send to Decide/ }));
    await screen.findByRole("button", { name: /Allow:/ });
    expect((screen.getByRole("textbox", { name: "Tell the board" }) as HTMLElement).textContent ?? "").toBe("");
    await user.click(screen.getByRole("button", { name: /Allow:/ }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          (call) =>
            call[0] === "/runner/prompt" &&
            String((call[1] as { body?: string } | undefined)?.body).includes("reset branch"),
        ),
      ).toBe(true),
    );
  });

  it("keeps the decision surface and shows feedback when Allow has no prompt", async () => {
    expect(allowRouteText("", "", undefined)).toBe("");
    const surface = decisionSurfaceOf("", {
      verdict: "ask",
      lane: "human",
      reason: "Needs confirmation.",
    });
    if (!surface) throw new Error("decision surface missing");
    expect(allowRouteText("", "", surface)).toBe("");

    const fetchMock = vi.fn(async (..._args: unknown[]) => ({ ok: true, json: async () => ({}) }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(
      <BoardDock board={makeBoard()} studio={false} onAdvance={vi.fn()} seedDecision={{ surface, pending: "" }} />,
    );
    await user.click(await screen.findByRole("button", { name: /Allow:/ }));
    expect(await screen.findByText("Nothing to send. Write or speak a prompt, then Allow.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Allow:/ })).toBeTruthy();
    expect(fetchMock.mock.calls.some((call) => call[0] === "/runner/prompt")).toBe(false);
  });
});
