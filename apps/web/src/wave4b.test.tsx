import { emptySnapshot, validateSurface, type Snapshot, type Surface } from "@p10ns11y/sdk";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { AppPreview, iframeSandboxIsScriptsOnly } from "./features/board/AppPreview";
import { BoardDock } from "./features/board/BoardDock";
import type { BoardState } from "./features/board/index";
import { DraftFrame } from "./features/runner/DraftFrame";
import { FolderPicker } from "./features/runner/FolderPicker";
import { SurfaceView } from "./features/runner/SurfaceView";
import { undoAgentChanges } from "./lib/agent";
import {
  discardDraft,
  isDraftCandidate,
  listDrafts,
  mountDraft,
  proposeDraft,
  resetDraftsForTests,
} from "./lib/draftSurfaces";
import { admitPreviewMessage, previewMessageAllowed } from "./lib/previewBridge";
import { isVoiceTriggerAvailable } from "./lib/voice-trigger";
import { folderBasename } from "./lib/workspaceTarget";
import { OverlayHost } from "./ui";

function mustSurface(raw: unknown): Surface {
  const res = validateSurface(raw);
  if (!res.ok) throw new Error(res.detail);
  return res.surface;
}

function makeBoard(): BoardState {
  const state: Snapshot = { ...emptySnapshot(), text: "team wiki", type: "webApp" };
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
  } as unknown as BoardState;
}

const draftSurface = mustSurface({
  type: "A2UI_SURFACE",
  surfaceId: "notes-draft",
  rootId: "root",
  nodes: [
    { id: "root", component: "Column", props: { children: ["copy"] } },
    { id: "copy", component: "Text", props: { text: "Proposed notes", variant: "body" } },
  ],
});

afterEach(() => {
  cleanup();
  resetDraftsForTests();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("workspace folder picker", () => {
  it("shows the active folder basename and degrades when no runner is attached", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    render(<FolderPicker busy={false} />);
    expect(await screen.findByRole("button", { name: "Workspace folder unavailable" })).toBeTruthy();
    expect(screen.getByText("No runner")).toBeTruthy();
  });

  it("opens a compact popover and surfaces a 409 while a run is active", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown, init?: RequestInit) => {
        if (
          String(input) === "/runner/workspace/target" &&
          (!init || init.method === undefined || init.method === "GET")
        ) {
          return { ok: true, status: 200, json: async () => ({ cwd: "/tmp/visualizer", root: "/tmp" }) };
        }
        return {
          ok: false,
          status: 409,
          json: async () => ({ error: "Stop the current run before changing the workspace folder." }),
        };
      }),
    );
    render(<FolderPicker busy />);
    await user.click(await screen.findByRole("button", { name: "Workspace folder visualizer" }));
    expect(await screen.findByText("Stop the current run before changing the workspace folder.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Switch folder", hidden: true })).toHaveProperty("disabled", true);
  });

  it("keeps folder basenames stable across generated paths", () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[A-Za-z0-9_-]{1,8}$/), { minLength: 1, maxLength: 4 }), (parts) => {
        const path = `/${parts.join("/")}`;
        return folderBasename(path) === parts[parts.length - 1];
      }),
    );
  });
});

describe("draft then mount", () => {
  it("renders a dashed DRAFT frame and discards with toast feedback", async () => {
    const user = userEvent.setup();
    proposeDraft(draftSurface);
    render(
      <>
        <DraftFrame surface={draftSurface} onAction={() => {}} />
        <OverlayHost />
      </>,
    );
    expect(screen.getByText("DRAFT")).toBeTruthy();
    expect(document.querySelector("[data-slot='draft-frame']")?.getAttribute("data-gem")).toBe("amethyst");
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(listDrafts()).toHaveLength(0);
    expect(await screen.findByText("Draft discarded")).toBeTruthy();
  });

  it("mounts only after the confirm flow", async () => {
    const user = userEvent.setup();
    proposeDraft(draftSurface);
    render(
      <>
        <DraftFrame surface={draftSurface} onAction={() => {}} />
        <OverlayHost />
      </>,
    );
    await user.click(screen.getByRole("button", { name: "Mount" }));
    const dialog = await screen.findByRole("alertdialog", { hidden: true });
    await user.click(within(dialog).getByRole("button", { name: "Mount", hidden: true }));
    await waitFor(() => expect(listDrafts()).toHaveLength(0));
    expect(await screen.findByText("Draft mounted")).toBeTruthy();
  });

  it("never treats builtin run surfaces as drafts", () => {
    fc.assert(
      fc.property(fc.constantFrom("workflow", "decisions", "preview", "session", "notes-draft", "board"), (id) => {
        return isDraftCandidate(id) === !["workflow", "decisions", "preview", "session"].includes(id);
      }),
    );
  });

  it("discard drops only the named draft and does not remount it", () => {
    proposeDraft(draftSurface);
    expect(discardDraft("missing")).toBe(false);
    expect(mountDraft("missing")).toBeUndefined();
    expect(discardDraft(draftSurface.surfaceId)).toBe(true);
    proposeDraft(draftSurface);
    expect(listDrafts()).toHaveLength(0);
  });
});

describe("trace card", () => {
  it("stays collapsed until opened and then shows provenance", async () => {
    const user = userEvent.setup();
    render(<SurfaceView surface={draftSurface} deviceRole="desktop" source="agent" onAction={() => {}} />);
    expect(screen.getByText("Trace")).toBeTruthy();
    expect(screen.queryByText("id notes-draft")).toBeNull();
    await user.click(screen.getByText("Trace"));
    expect(await screen.findByText("id notes-draft")).toBeTruthy();
    expect(screen.getByText(/agent · desktop/)).toBeTruthy();
    expect(screen.getByText("admitted")).toBeTruthy();
  });
});

describe("preview bridge", () => {
  it("keeps the iframe sandbox scripts-only", () => {
    render(<AppPreview src="/runner/examples/kiln" title="Example app preview" appearance="light" />);
    expect(iframeSandboxIsScriptsOnly(screen.getByTitle("Example app preview").getAttribute("sandbox"))).toBe(true);
  });

  it("admits only same-frame null-origin messages that match the SDK schema", async () => {
    const frame = window;
    expect(previewMessageAllowed({ source: frame, origin: "null" } as unknown as MessageEvent, frame)).toBe(true);
    expect(
      previewMessageAllowed({ source: frame, origin: "https://evil.example" } as unknown as MessageEvent, frame),
    ).toBe(false);
    expect(previewMessageAllowed({ source: null, origin: "null" } as unknown as MessageEvent, frame)).toBe(false);
    expect(await admitPreviewMessage({ type: "A2UI_SURFACE", surfaceId: "x" })).toBeUndefined();
    const admitted = await admitPreviewMessage({
      type: "A2UI_SURFACE",
      surfaceId: "preview-host",
      rootId: "root",
      nodes: [{ id: "root", component: "Text", props: { text: "Hello", variant: "body" } }],
    });
    expect(admitted?.kind).toBe("surface");
  });

  it("drops invalid preview payloads for generated junk", async () => {
    await fc.assert(
      fc.asyncProperty(fc.anything(), async (payload) => {
        const admitted = await admitPreviewMessage(payload);
        if (admitted === undefined) return true;
        return (
          admitted.kind === "surface" ||
          admitted.kind === "patch" ||
          admitted.kind === "data" ||
          admitted.kind === "action"
        );
      }),
      { numRuns: 20 },
    );
  });

  it("never treats a sandbox that adds allow-same-origin as scripts-only", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("allow-scripts allow-same-origin", "allow-same-origin", "", "allow-forms"),
        (token) => {
          return iframeSandboxIsScriptsOnly(token) === false;
        },
      ),
    );
  });
});

describe("voice trigger", () => {
  it("hides Talk when no speech engine is supported", () => {
    render(<BoardDock board={makeBoard()} studio={false} onAdvance={vi.fn()} />);
    expect(isVoiceTriggerAvailable()).toBe(false);
    expect(screen.queryByRole("button", { name: "Talk" })).toBeNull();
  });

  it("keeps Talk when a local engine is configured", () => {
    localStorage.setItem("visualizer.voice.v1", JSON.stringify({ engine: "browser-local" }));
    expect(isVoiceTriggerAvailable()).toBe(true);
    render(<BoardDock board={makeBoard()} studio={false} onAdvance={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Talk" })).toBeTruthy();
  });
});

describe("agent-only undo", () => {
  it("exposes undoAgentChanges as the agent history seam", async () => {
    await expect(undoAgentChanges()).resolves.toEqual([]);
  });
});
