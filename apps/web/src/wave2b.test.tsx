import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyAddSheet, emptySnapshot, validateSurface, type Snapshot } from "@p10ns11y/sdk";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createActor } from "xstate";
import { App } from "./App";
import { BoardDock } from "./features/board/BoardDock";
import { BoardView } from "./features/board/BoardView";
import { diagramCanvasMachine } from "./features/board/diagramCanvasMachine";
import type { BoardState } from "./features/board/index";
import { workspaceUiMachine } from "./features/board/workspaceUiMachine";
import { applyRunnerFrame, agentSurfaces, type RunnerSession } from "./features/runner/RunnerPanel";
import { admitSurfaceView, SurfaceView } from "./features/runner/SurfaceView";
import { OverlayHost, toast } from "./ui";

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

const validSurface = (() => {
  const res = validateSurface({
    type: "A2UI_SURFACE",
    surfaceId: "ok",
    rootId: "root",
    nodes: [
      { id: "root", component: "Column", props: { children: ["note"] } },
      { id: "note", component: "Text", props: { text: "Admitted copy", variant: "body" } },
    ],
  });
  if (!res.ok) throw new Error(res.detail);
  return res.surface;
})();

afterEach(() => {
  toast.dismiss();
  cleanup();
  vi.restoreAllMocks();
});

describe("Wave 2b live overlays and fail-closed Adaptate", () => {
  it("opens createConfirm for Remove Freehand, cancels without commit, and removes once", async () => {
    const withSheet = applyAddSheet({ ...emptySnapshot(), type: "webApp", text: "sketch app" }).state;
    const sheetTitle = withSheet.freehand[0]?.title ?? "Sketch 1";
    const commit = vi.fn();
    const user = userEvent.setup();
    render(
      <>
        <BoardView
          board={makeBoard({ state: withSheet, commit })}
          shell={{ role: "desktop", appearance: "light", openHarness: vi.fn(), renderAgent: () => null }}
        />
        <OverlayHost />
      </>,
    );

    await user.click(screen.getByRole("button", { name: `Remove ${sheetTitle}` }));
    const dialog = await screen.findByRole("alertdialog", { hidden: true });
    expect(dialog.textContent).toContain(`Remove ${sheetTitle}?`);
    const cancel = within(dialog).getByRole("button", { name: "Cancel", hidden: true });
    const del = within(dialog).getByRole("button", { name: "Delete sheet", hidden: true });
    const dismiss = within(dialog).getByRole("button", { name: "Esc, close confirm", hidden: true });
    expect(cancel.className).toMatch(/overlay-confirm-action/);
    expect(del.className).toMatch(/overlay-confirm-action/);
    expect(del.getAttribute("data-agent-confirm")).toContain(sheetTitle);
    expect(cancel.getAttribute("data-agent-hidden")).not.toBeNull();
    expect(dismiss.textContent).toContain("Esc");
    expect(dialog.querySelector(".justify-end.gap-2")).not.toBeNull();
    expect(dialog.className).toContain("inset-0");
    expect(dialog.className).toContain("m-auto");
    expect(dialog.className).not.toContain("translate-x-1/2");
    expect(dialog.className).not.toContain("top-1/2");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog", { hidden: true })).toBeNull());
    expect(commit).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: `Remove ${sheetTitle}` }));
    await user.click(await screen.findByRole("button", { name: "Esc, close confirm", hidden: true }));
    await waitFor(() => expect(screen.queryByRole("alertdialog", { hidden: true })).toBeNull());
    expect(commit).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: `Remove ${sheetTitle}` }));
    await user.click(await screen.findByRole("button", { name: "Delete sheet", hidden: true }));
    await waitFor(() => expect(commit).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("button", { name: "Delete sheet", hidden: true })).toBeNull();
    expect(commit).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(`Removed ${sheetTitle}.`)).toBeTruthy();
    expect(screen.queryAllByText(`Removed ${sheetTitle}.`)).toHaveLength(1);
  });

  it("asks Yes/No through OverlayHost and answers the pending voice prompt once", async () => {
    const answer = vi.fn();
    const user = userEvent.setup();
    const board = makeBoard({
      status: "Hand off now? Say yes to confirm.",
      voice: {
        canListen: false,
        listening: false,
        pending: true,
        toggle: vi.fn(),
        stop: vi.fn(),
        send: vi.fn(),
        run: vi.fn(),
        hold: vi.fn(),
        answer,
        recognises: () => false,
      },
    });
    render(
      <>
        <BoardDock board={board} studio={false} onAdvance={vi.fn()} />
        <OverlayHost />
      </>,
    );
    expect(screen.queryByRole("button", { name: "Yes" })).toBeNull();
    const dialog = await screen.findByRole("alertdialog", { hidden: true });
    await user.click(screen.getByRole("button", { name: "No", hidden: true }));
    await waitFor(() => expect(answer).toHaveBeenCalledTimes(1));
    expect(answer).toHaveBeenCalledWith(false);
    expect(dialog).toBeTruthy();
  });

  it("toasts add-menu attach results through OverlayHost", async () => {
    const user = userEvent.setup();
    const setState = vi.fn();
    render(
      <>
        <BoardDock board={makeBoard({ addOpen: true, setState })} studio={false} onAdvance={vi.fn()} />
        <OverlayHost />
      </>,
    );
    const file = new File(["hello"], "notes.md", { type: "text/markdown" });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).toBeTruthy();
    await user.upload(input as HTMLInputElement, file);
    expect(await screen.findByText("Attached 1 file.")).toBeTruthy();
    expect(screen.queryAllByText("Attached 1 file.")).toHaveLength(1);
    expect(setState).toHaveBeenCalled();
    const region = document.querySelector<HTMLElement>('[data-slot="toast-region"]');
    expect(region?.className).toContain("top-4");
    expect(region?.className).toContain("left-1/2");
    expect(region?.className).toContain("-translate-x-1/2");
    expect(region?.className).toContain("z-50");
    expect(region?.className).toContain("overlay-toast-viewport");
  });

  it("keeps BoardView free of a document.body MutationObserver and stamps data-agent-confirm on Delete sheet", async () => {
    const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "features/board/BoardView.tsx"), "utf8");
    expect(source).not.toMatch(/MutationObserver/);
    expect(source).toContain("confirmAgent:");
    const withSheet = applyAddSheet({ ...emptySnapshot(), type: "webApp", text: "sketch app" }).state;
    const sheetTitle = withSheet.freehand[0]?.title ?? "Sketch 1";
    const user = userEvent.setup();
    render(
      <>
        <BoardView
          board={makeBoard({ state: withSheet })}
          shell={{ role: "desktop", appearance: "light", openHarness: vi.fn(), renderAgent: () => null }}
        />
        <OverlayHost />
      </>,
    );
    await user.click(screen.getByRole("button", { name: `Remove ${sheetTitle}` }));
    const deleteBtn = await screen.findByRole("button", { name: "Delete sheet", hidden: true });
    expect(deleteBtn.getAttribute("data-agent-confirm")).toBe(`Deletes the ${sheetTitle} sheet and its drawings`);
  });

  it("aligns ready and no-files empty descriptions to open Local agent", () => {
    const ready = render(
      <BoardView
        board={makeBoard({ elyxStatus: { status: "ready", files: ["design/screens/landing.elyx"] }, elyxFile: "" })}
        shell={{ role: "desktop", appearance: "light", openHarness: vi.fn(), renderAgent: () => null }}
      />,
    );
    expect(
      screen.getByText("This idea has no Design screen yet. Sketch in Freehand, or open Local agent for this prompt."),
    ).toBeTruthy();
    expect(screen.queryByText(/ask SI to draft a screen/)).toBeNull();
    ready.unmount();

    render(
      <BoardView
        board={makeBoard({ elyxStatus: { status: "no-files" }, elyxFile: "" })}
        shell={{ role: "desktop", appearance: "light", openHarness: vi.fn(), renderAgent: () => null }}
      />,
    );
    expect(
      screen.getByText("No .elyx screens are in this workspace yet. Sketch in Freehand, or open Local agent."),
    ).toBeTruthy();
    expect(screen.queryByText(/ask SI to draft a screen/)).toBeNull();
  });

  it("fails closed with the exact Adaptate reject reason for person and agent", () => {
    const invalid = {
      surfaceId: "broken",
      rootId: "missing-root",
      nodes: [{ id: "x", component: "Text", props: { text: "Should not render", variant: "body" } }],
    };
    const admitted = admitSurfaceView(invalid);
    expect(admitted.ok).toBe(false);
    if (admitted.ok) throw new Error("expected reject");
    render(<SurfaceView surface={invalid} onAction={() => {}} />);
    expect(screen.queryByText("Should not render")).toBeNull();
    const card = document.querySelector('[data-slot="error-fallback-card"]');
    expect(card?.getAttribute("role")).toBe("alert");
    expect(card?.textContent).toContain("Could not show this surface");
    expect(card?.textContent).toContain(admitted.reason);
    expect(document.querySelector("[data-adaptate-reason]")?.getAttribute("data-adaptate-reason")).toBe(
      admitted.reason,
    );
  });

  it("renders valid Adaptate surfaces normally", () => {
    render(<SurfaceView surface={validSurface} onAction={() => {}} />);
    expect(screen.getByText("Admitted copy")).toBeTruthy();
    expect(document.querySelector('[data-slot="error-fallback-card"]')).toBeNull();
  });

  it("property: arbitrary non-empty Adaptate reject reasons stay exact and fail closed", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 80 }).filter((s) => s.trim().length > 0),
        (reason) => {
          const { unmount } = render(
            <SurfaceView surface={{ surfaceId: "rejected", rejectReason: reason }} onAction={() => {}} />,
          );
          const card = document.querySelector('[data-slot="error-fallback-card"]');
          expect(card?.getAttribute("role")).toBe("alert");
          expect(card?.textContent).toContain("Could not show this surface");
          expect(card?.textContent).toContain(reason);
          expect(document.querySelector("[data-adaptate-reason]")?.getAttribute("data-adaptate-reason")).toBe(reason);
          expect(screen.queryByText("Admitted copy")).toBeNull();
          unmount();
        },
      ),
      { numRuns: 25 },
    );
  });

  it("keeps rejected runner surfaces instead of dropping them", () => {
    const session: RunnerSession = {
      mode: "supervised",
      offered: ["supervised"],
      status: "running",
      messages: [],
      tools: [],
      approvals: [],
      surfaces: [],
    };
    const next = applyRunnerFrame(session, {
      type: "A2UI_SURFACE",
      surfaceId: "bad",
      rootId: "missing",
      nodes: [],
    });
    expect(next?.surfaces?.[0]).toMatchObject({ surfaceId: "bad" });
    expect(agentSurfaces(next as RunnerSession)[0]).toMatchObject({ surfaceId: "bad" });
    const shown = agentSurfaces(next as RunnerSession)[0];
    expect(shown && "rejectReason" in shown && shown.rejectReason.length > 0).toBe(true);
  });

  it("OPEN_AGENT settles inspector on agent so the Agent pill can expand", () => {
    const actor = createActor(workspaceUiMachine).start();
    actor.send({ type: "OPEN_QUESTIONS" });
    expect(actor.getSnapshot().context.inspector).toBe("questions");
    actor.send({ type: "OPEN_AGENT" });
    expect(actor.getSnapshot().context.inspector).toBe("agent");
    actor.send({ type: "OPEN_AGENT" });
    expect(actor.getSnapshot().context.inspector).toBe("agent");
  });

  it("OPEN_AGENT expands the Local agent pill after the Design empty action", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (url.endsWith("/integrations/elyx")) {
          return new Response(
            JSON.stringify({ status: "ready", version: "1.0.3", files: ["design/screens/landing.elyx"] }),
            {
              status: 200,
              headers: { "content-type": "application/json" },
            },
          );
        }
        return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole("textbox", { name: "Describe the idea" }), "a neighborhood bakery{Enter}");
    await user.click(screen.getByRole("radio", { name: "Web app" }));
    await user.click(screen.getByRole("button", { name: "Design" }));
    await user.click(await screen.findByRole("button", { name: "Open Local agent" }));
    const agent = screen.getByRole("button", { name: "Local agent" });
    const questions = screen.getByRole("button", { name: "Questions" });
    expect(agent.getAttribute("aria-expanded")).toBe("true");
    expect(questions.getAttribute("aria-expanded")).toBe("false");
  });
});
