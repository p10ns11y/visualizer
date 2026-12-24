import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { emptySnapshot, validateSurface, type DataModel, type Snapshot } from "@p10ns11y/sdk";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import fc from "fast-check";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createActor } from "xstate";
import { BoardDock } from "./features/board/BoardDock";
import { BoardView } from "./features/board/BoardView";
import { diagramCanvasMachine } from "./features/board/diagramCanvasMachine";
import type { BoardState } from "./features/board/index";
import { RunnerPanel, type RunnerSession } from "./features/runner/RunnerPanel";
import { SurfaceView } from "./features/runner/SurfaceView";
import { VoiceDock } from "./features/voice/VoiceDock";
import { voiceDockMachine } from "./features/voice/voiceDockMachine";
import { OverlayHost } from "./ui";

vi.mock("./features/board/CanvasPane", () => ({
  CanvasPane: () => <div data-testid="canvas" />,
}));

function makeBoard(overrides: Partial<BoardState> = {}): BoardState {
  const state: Snapshot = { ...emptySnapshot(), type: "webApp", text: "wave board", activeSheet: "app" };
  const diagramActor = createActor(diagramCanvasMachine).start();
  return {
    state,
    setState: vi.fn(),
    commit: vi.fn(),
    commitDataModel: vi.fn(),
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
      pending: false,
      toggle: vi.fn(),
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
    diagramActor,
    htmlBlobs: {},
    setHtmlBlob: vi.fn(),
    elyxStatus: { status: "ready", files: ["design/screens/landing.elyx"] },
    elyxFile: "",
    setElyxFile: vi.fn(),
    designFace: "design",
    setDesignFace: vi.fn(),
    previewPath: undefined,
    storePhase: "ready",
    ...overrides,
  } as unknown as BoardState;
}

function stubSpeech(start: () => void) {
  const recs: Array<{
    onresult:
      | ((event: {
          resultIndex: number;
          results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
        }) => void)
      | null;
  }> = [];
  vi.stubGlobal(
    "SpeechRecognition",
    class {
      continuous = false;
      interimResults = false;
      lang = "";
      onresult = null;
      onerror = null;
      start = start;
      stop() {}
      constructor() {
        recs.push(this);
      }
    },
  );
  return recs;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("Wave 3b live UI", () => {
  it("blocks rec.start until consent is acknowledged and keeps the OD-07 notice", async () => {
    const start = vi.fn();
    stubSpeech(start);
    const user = userEvent.setup();
    render(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);

    expect(screen.getByText(/browser speech recognition may send audio to your browser vendor/i)).toBeTruthy();
    expect(start).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Allow listening" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Mute microphone" }));
    expect(start).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Allow listening" }));
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("hides browser listening when speech recognition is unavailable", () => {
    render(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Allow listening" })).toBeNull();
    expect(screen.getByText(/Browser SpeechRecognition is unavailable here/i)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Mute microphone" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("dispatches CLEAR_TRANSCRIPT on CLOSE and drops the captured transcript", async () => {
    const recs = stubSpeech(() => {});
    const user = userEvent.setup();
    const actor = createActor(voiceDockMachine).start();
    actor.send({ type: "OPEN", engine: "web-speech" });
    actor.send({ type: "ACK_CONSENT" });
    actor.send({ type: "TRANSCRIPT_READY", text: "keep this line" });
    expect(actor.getSnapshot().context.transcript).toBe("keep this line");
    actor.send({ type: "CLEAR_TRANSCRIPT" });
    actor.send({ type: "CLOSE" });
    expect(actor.getSnapshot().context.transcript).toBe("");
    expect(actor.getSnapshot().matches("closed")).toBe(true);

    const onClose = vi.fn();
    const view = render(<VoiceDock open onClose={onClose} onSubmit={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Allow listening" }));
    act(() => {
      recs[0]?.onresult?.({
        resultIndex: 0,
        results: [Object.assign([{ transcript: "keep this line" }], { isFinal: true })],
      });
    });
    await user.click(screen.getByRole("button", { name: "Expand voice transcript" }));
    expect(screen.getByText("keep this line")).toBeTruthy();
    view.rerender(<VoiceDock open={false} onClose={onClose} onSubmit={vi.fn()} />);
    expect(screen.queryByRole("region", { name: "Voice assistant" })).toBeNull();
    view.rerender(<VoiceDock open onClose={onClose} onSubmit={vi.fn()} />);
    expect(screen.queryByText("keep this line")).toBeNull();
    expect(screen.getByRole("button", { name: "Allow listening" })).toBeTruthy();
  });

  it("property: web-speech never starts recognition before ACK_CONSENT", () => {
    fc.assert(
      fc.property(fc.boolean(), (ack) => {
        const actor = createActor(voiceDockMachine).start();
        actor.send({ type: "OPEN", engine: "web-speech" });
        expect(actor.getSnapshot().matches("listening")).toBe(false);
        if (ack) {
          actor.send({ type: "ACK_CONSENT" });
          expect(actor.getSnapshot().matches("listening")).toBe(true);
        } else {
          expect(actor.getSnapshot().matches("awaitingConsent")).toBe(true);
        }
      }),
      { numRuns: 20 },
    );
  });

  it("keeps concurrent onDataModel updates for distinct surfaces", async () => {
    const frames: { onmessage?: (message: { data: string }) => void }[] = [];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ agents: ["replay"] }) }));
    vi.stubGlobal(
      "EventSource",
      class {
        onmessage?: (message: { data: string }) => void;
        constructor() {
          frames.push(this);
        }
        close() {}
      },
    );

    const persisted: Record<string, DataModel> = {};
    function Harness() {
      const [models, setModels] = useState<Record<string, DataModel>>({});
      return (
        <RunnerPanel
          handoff="{}"
          dataModels={models}
          onDataModel={(surfaceId, next) => {
            persisted[surfaceId] = next;
            setModels((prev) => ({ ...prev, [surfaceId]: next }));
          }}
        />
      );
    }
    render(<Harness />);
    await screen.findByRole("button", { name: "Start Replay" });
    const session: RunnerSession = {
      mode: "supervised",
      offered: ["supervised"],
      status: "running",
      messages: [],
      tools: [],
      approvals: [],
      surfaces: [
        {
          surfaceId: "alpha",
          rootId: "root",
          nodes: [
            { id: "root", component: "Column", props: { id: "root", children: ["name"] } },
            {
              id: "name",
              component: "Field",
              props: { id: "name", label: "Alpha name", value: { path: "/name" } },
            },
          ],
        },
        {
          surfaceId: "beta",
          rootId: "root",
          nodes: [
            { id: "root", component: "Column", props: { id: "root", children: ["name"] } },
            {
              id: "name",
              component: "Field",
              props: { id: "name", label: "Beta name", value: { path: "/name" } },
            },
          ],
        },
      ] as RunnerSession["surfaces"],
    };
    act(() => {
      frames[0]?.onmessage?.({
        data: JSON.stringify({
          type: "STATE_SNAPSHOT",
          snapshot: { agent: "replay", label: "Replay", session },
        }),
      });
    });

    const alpha = await screen.findByRole("textbox", { name: "Alpha name" });
    const beta = await screen.findByRole("textbox", { name: "Beta name" });
    const setNativeValue = (el: HTMLElement, value: string) => {
      const input = el as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    act(() => {
      setNativeValue(alpha, "A");
      setNativeValue(beta, "B");
    });
    await waitFor(() => {
      expect(persisted.alpha).toEqual({ name: "A" });
      expect(persisted.beta).toEqual({ name: "B" });
      expect((alpha as HTMLInputElement).value).toBe("A");
      expect((beta as HTMLInputElement).value).toBe("B");
    });
  });

  it("keeps Storage full observable outside data-agent-hidden", () => {
    render(
      <BoardView
        board={makeBoard({ status: "Storage full", storePhase: "unsaved" })}
        shell={{ role: "desktop", appearance: "light", openHarness: vi.fn(), renderAgent: () => null }}
      />,
    );
    const pills = screen.getAllByText("Storage full");
    const observable = pills.find(
      (node) => node.closest("[data-slot='status-pill']") ?? node.closest("[data-slot='dock-status']"),
    );
    expect(observable).toBeTruthy();
    expect(pills.some((node) => node.closest("[data-agent-hidden]"))).toBe(false);
  });

  it("hides the duplicate confirm helper while the modal is open and restores it after Esc", async () => {
    const user = userEvent.setup();
    const answer = vi.fn();
    const pendingBoard = makeBoard({
      status: "Hand off now? Say yes to confirm.",
      voice: {
        canListen: false,
        listening: false,
        pending: true,
        toggle: vi.fn(),
        send: vi.fn(),
        run: vi.fn(),
        hold: vi.fn(),
        answer,
        recognises: () => false,
      },
    });
    const view = render(
      <>
        <BoardDock board={pendingBoard} studio={false} onAdvance={vi.fn()} />
        <OverlayHost />
      </>,
    );
    const helper = document.querySelector('[data-slot="dock-status"] .sr-only');
    expect(helper?.textContent).toBe("Hand off now? Say yes to confirm.");
    expect(await screen.findByRole("alertdialog", { hidden: true })).toBeTruthy();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(answer).toHaveBeenCalled());
    view.rerender(
      <>
        <BoardDock
          board={makeBoard({
            status: "Hand off now? Say yes to confirm.",
            voice: { ...pendingBoard.voice, pending: false },
          })}
          studio={false}
          onAdvance={vi.fn()}
        />
        <OverlayHost />
      </>,
    );
    expect(screen.getByText("Hand off now? Say yes to confirm.")).toBeTruthy();
    expect(document.querySelector('[data-slot="dock-status"] .sr-only')).toBeNull();
  });

  it("compacts the mobile toast in CSS so it can clear Local agent", () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "index.css"), "utf8");
    expect(css).toMatch(/@media \(max-width: 1023px\)/);
    expect(css).toMatch(/\.overlay-toast-viewport[\s\S]*top: 8rem/);
    expect(css).toMatch(/max-height: 3\.5rem/);
    expect(css).toMatch(/-webkit-line-clamp: 1/);
  });

  it("hides the Full view collapse bar below 768 px", () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "index.css"), "utf8");
    expect(css).toMatch(/@media \(max-width: 767px\) \{[\s\S]*\.agent-full-view \{\s*display: none;/);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ agents: [] }) }));
    vi.stubGlobal(
      "EventSource",
      class {
        close() {}
      },
    );
    render(<RunnerPanel handoff="{}" />);
    expect(document.querySelector("[data-slot='agent-full-view']")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Full view" })).toBeTruthy();
  });

  it("shows Could not show this surface with the exact Adaptate reason", () => {
    const invalid = {
      surfaceId: "broken",
      rootId: "missing-root",
      nodes: [{ id: "x", component: "Text", props: { text: "Should not render", variant: "body" } }],
    };
    const admitted = validateSurface({
      type: "A2UI_SURFACE",
      surfaceId: invalid.surfaceId,
      rootId: invalid.rootId,
      nodes: invalid.nodes,
    });
    expect(admitted.ok).toBe(false);
    if (admitted.ok) throw new Error("expected reject");
    render(<SurfaceView surface={invalid} onAction={() => {}} />);
    expect(screen.getByText("Could not show this surface")).toBeTruthy();
    expect(screen.queryByText("Adaptate rejected this surface")).toBeNull();
    expect(screen.getByText(admitted.detail)).toBeTruthy();
    expect(document.querySelector("[data-adaptate-reason]")?.getAttribute("data-adaptate-reason")).toBe(
      admitted.detail,
    );
    expect(document.querySelector('[data-slot="error-fallback-card"]')?.getAttribute("role")).toBe("alert");
  });
});
