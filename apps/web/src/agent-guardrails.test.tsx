import {
  DEFAULT_DIMENSION_AXES,
  applyAddSheet,
  applyFlow,
  defaultCoordinate,
  emptySnapshot,
  validateSurface,
  type ArchifyLiteSpec,
} from "@p10ns11y/sdk";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ArchifyLiteCanvas } from "./features/board/ArchifyLiteCanvas";
import { BoardDock } from "./features/board/BoardDock";
import { BoardView } from "./features/board/BoardView";
import type { BoardState } from "./features/board/index";
import { ProjectsSidebar } from "./features/board/ProjectsSidebar";
import { QuestionsSidebar } from "./features/board/QuestionsSidebar";
import { RunnerPanel } from "./features/runner/RunnerPanel";
import { SurfaceView } from "./features/runner/SurfaceView";
import { VoiceDock } from "./features/voice/VoiceDock";
import { attachHumanEditBridge } from "./lib/agent-bridge";
import { createAgent, Field, FieldLabel, Input, OverlayHost } from "./ui";

vi.mock("./features/board/CanvasPane", () => ({
  CanvasPane: () => <div data-testid="canvas" />,
}));

let allowDecision: (confirm: string) => boolean | Promise<boolean> = () => false;
const capturedConfirms: string[] = [];
const agent = createAgent({
  allow: (step) => {
    if (!step.confirm) return true;
    capturedConfirms.push(step.confirm);
    return allowDecision(step.confirm);
  },
});

const bareAgent = createAgent();

function mustSurface(raw: unknown) {
  const res = validateSurface(raw);
  if (!res.ok) throw new Error(res.detail);
  return res.surface;
}

function makeBoard(overrides: Partial<BoardState> = {}): BoardState {
  const base = { ...emptySnapshot(), text: "team wiki", type: "webApp" as const };
  return {
    state: base,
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
    openFolderProject: vi.fn(),
    refreshFolder: vi.fn(),
    setFolderDesign: vi.fn(),
    folderLive: false,
    folderPreview: { status: "stopped", url: "", error: "", start: vi.fn(), stop: vi.fn() },
    storePhase: "ready",
    dimensionLens: "solid",
    dimensionCoordinate: defaultCoordinate(DEFAULT_DIMENSION_AXES),
    dimensionAxes: [...DEFAULT_DIMENSION_AXES],
    dimensionBookmarks: [],
    dimensionCanBack: false,
    dimensionCanForward: false,
    dimensionFocusUnknowns: false,
    moveDimension: vi.fn(),
    toggleDimensionLens: vi.fn(),
    setDimensionLens: vi.fn(),
    addCustomDimensionAxis: vi.fn(),
    bookmarkDimension: vi.fn(),
    jumpDimensionBookmark: vi.fn(),
    jumpDimensionBack: vi.fn(),
    jumpDimensionForward: vi.fn(),
    toggleDimensionUnknowns: vi.fn(),
    ...overrides,
  };
}

class FakeEventSource {
  static latest: FakeEventSource | null = null;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  constructor(_url: string) {
    FakeEventSource.latest = this;
  }
  close() {}
}

describe("ui-sdk agent guardrails (confirm, secret, hidden)", () => {
  beforeEach(() => {
    allowDecision = () => false;
    capturedConfirms.length = 0;
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("marks QuestionsSidebar Clear session and Hand off with data-agent-confirm and enforces confirmation", async () => {
    const onClear = vi.fn();
    const commit = vi.fn();
    const handedOff = applyFlow({ ...emptySnapshot(), type: "webApp", text: "notes" }, "REVIEW").state;
    const done = applyFlow(handedOff, "HANDOFF").state;

    const { rerender } = render(
      <QuestionsSidebar state={handedOff} commit={commit} onClear={onClear} onCopy={vi.fn()} onDownload={vi.fn()} />,
    );

    const handOffBtn = screen.getByRole("button", { name: "Hand off" });
    expect(handOffBtn.getAttribute("data-agent-confirm")).toBeTruthy();

    const deniedHandoff = await agent.act({
      steps: [{ ref: "Hand off", action: "press" }],
    });
    expect(deniedHandoff.ok).toBe(false);
    expect(commit).not.toHaveBeenCalled();

    rerender(<QuestionsSidebar state={done} commit={commit} onClear={onClear} onCopy={vi.fn()} onDownload={vi.fn()} />);

    const clearBtn = screen.getByRole("button", { name: "Clear session" });
    expect(clearBtn.getAttribute("data-agent-confirm")).toBeTruthy();

    const deniedClear = await agent.act({
      steps: [{ ref: "Clear session", action: "press" }],
    });
    expect(deniedClear.ok).toBe(false);
    expect(onClear).not.toHaveBeenCalled();

    // Without an allow callback (matching apps/web/src/main.tsx), bareAgent refuses step.confirm.
    const unapproved = await bareAgent.act({
      steps: [{ ref: "Clear session", action: "press" }],
    });
    expect(unapproved.ok).toBe(false);
    expect(unapproved.error?.message).toMatch(/Needs a person/i);
    expect(onClear).not.toHaveBeenCalled();

    // Pauses on an async confirmation promise until resolved true.
    let resolveConfirm: ((ok: boolean) => void) | undefined;
    allowDecision = () =>
      new Promise<boolean>((resolve) => {
        resolveConfirm = resolve;
      });
    const pendingAct = agent.act({ steps: [{ ref: "Clear session", action: "press" }] });
    await waitFor(() => expect(resolveConfirm).toBeTypeOf("function"));
    expect(onClear).not.toHaveBeenCalled();
    resolveConfirm?.(true);
    const allowed = await pendingAct;
    expect(allowed.ok, allowed.error?.message).toBe(true);
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("requires confirmation for freehand sheet deletion in BoardView and removes only after approval", async () => {
    const withSheet = applyAddSheet({ ...emptySnapshot(), type: "webApp", text: "sketch app" }).state;
    const sheetTitle = withSheet.freehand[0]?.title ?? "Sketch 1";
    const commit = vi.fn();
    const board = makeBoard({ state: withSheet, commit });
    const user = userEvent.setup();

    render(
      <>
        <BoardView
          board={board}
          shell={{ role: "desktop", appearance: "light", openHarness: vi.fn(), renderAgent: () => null }}
        />
        <OverlayHost />
      </>,
    );

    await user.click(screen.getByRole("button", { name: `Remove ${sheetTitle}` }));
    const deleteBtn = await screen.findByRole("button", { name: "Delete sheet", hidden: true });
    await waitFor(() => expect(deleteBtn.getAttribute("data-agent-confirm")).toContain(sheetTitle));
    expect(
      screen.getByRole("button", { name: "Cancel", hidden: true }).getAttribute("data-agent-hidden"),
    ).not.toBeNull();
    expect(screen.getByText("Saved").closest("[data-agent-hidden]")).not.toBeNull();

    const refused = await agent.act({
      steps: [{ ref: "Delete sheet", action: "press" }],
    });
    expect(refused.ok).toBe(false);
    expect(commit).not.toHaveBeenCalled();

    allowDecision = () => true;
    const approved = await agent.act({
      steps: [{ ref: "Delete sheet", action: "press" }],
    });
    expect(approved.ok, approved.error?.message).toBe(true);
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("marks ProjectsSidebar remove confirm, ArchifyLiteCanvas remove node, BoardDock destructive chips, SurfaceView Approval Allow, and RunnerPanel Connect", async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn();
    const project = {
      id: "p-1",
      title: "Alpha",
      type: "webApp",
      updatedAt: Date.now(),
      done: false,
      snapshot: { ...emptySnapshot(), type: "webApp" as const, text: "alpha" },
    };

    const pRender = render(
      <ProjectsSidebar
        projects={[project]}
        activeId="p-1"
        gem={() => "pearl"}
        collapsed={false}
        onToggleCollapsed={vi.fn()}
        onOpen={vi.fn()}
        onNew={vi.fn()}
        onRemove={onRemove}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Remove Alpha" }));
    const projRemove = screen.getByRole("button", { name: "Remove" });
    expect(projRemove.getAttribute("data-agent-confirm")).toContain("Alpha");
    expect((await agent.act({ steps: [{ ref: "Remove", action: "press" }] })).ok).toBe(false);
    expect(onRemove).not.toHaveBeenCalled();
    pRender.unmount();

    const spec: ArchifyLiteSpec = {
      version: 1,
      id: "sys",
      title: "System",
      type: "architecture",
      nodes: [
        { id: "web", label: "Web", role: "frontend" },
        { id: "api", label: "API", role: "backend" },
      ],
      edges: [{ id: "e1", from: "web", to: "api" }],
    };
    const onChangeSpec = vi.fn();
    const aRender = render(<ArchifyLiteCanvas spec={spec} sheetId="system" editMode onChangeSpec={onChangeSpec} />);
    await user.click(screen.getByRole("button", { name: "Web" }));
    const removeNode = screen.getByRole("button", { name: "Remove node" });
    expect(removeNode.getAttribute("data-agent-confirm")).toContain("Web");
    expect((await agent.act({ steps: [{ ref: "Remove node", action: "press" }] })).ok).toBe(false);
    expect(onChangeSpec).not.toHaveBeenCalled();
    aRender.unmount();

    const dRender = render(<BoardDock board={makeBoard({ selection: ["n1"] })} studio={false} onAdvance={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Delete this" }).getAttribute("data-agent-confirm")).toBeTruthy();
    dRender.unmount();

    const onAction = vi.fn();
    const approvalSurface = mustSurface({
      type: "A2UI_SURFACE",
      surfaceId: "ask-1",
      rootId: "a",
      nodes: [
        {
          id: "a",
          component: "Approval",
          props: { requestId: "req-1", kind: "command", title: "Run migration" },
        },
      ],
    });
    const sRender = render(<SurfaceView surface={approvalSurface} onAction={onAction} />);
    const allowBtn = screen.getByRole("button", { name: "Allow: Run migration" });
    expect(allowBtn.getAttribute("data-agent-confirm")).toContain("Run migration");
    expect((await agent.act({ steps: [{ ref: "Allow: Run migration", action: "press" }] })).ok).toBe(false);
    expect(onAction).not.toHaveBeenCalled();
    sRender.unmount();

    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ agents: ["grok"], harnesses: [] })));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("EventSource", FakeEventSource);
    render(<RunnerPanel handoff="{}" />);
    await waitFor(() => expect(FakeEventSource.latest).not.toBeNull());
    FakeEventSource.latest?.onmessage?.({
      data: JSON.stringify({
        type: "STATE_SNAPSHOT",
        snapshot: {
          agent: "grok",
          label: "Grok",
          session: {
            mode: "supervised",
            offered: ["supervised"],
            status: "running",
            messages: [],
            tools: [],
            approvals: [],
          },
        },
      }),
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Connect" })).toBeTruthy());
    expect(screen.getByRole("button", { name: "Connect" }).getAttribute("data-agent-confirm")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    expect(screen.queryByRole("button", { name: "New run" })).toBeNull();
    expect(screen.getByRole("button", { name: "Full view" }).getAttribute("data-agent-hidden")).not.toBeNull();
  });

  it("marks New app, Decline, and store chrome, and keeps registerTools from answering confirm steps", async () => {
    render(
      <ProjectsSidebar
        projects={[
          {
            id: "p-1",
            title: "Alpha",
            type: "webApp",
            updatedAt: Date.now(),
            done: false,
            snapshot: { ...emptySnapshot(), type: "webApp" as const, text: "alpha" },
          },
        ]}
        activeId="p-1"
        gem={() => "pearl"}
        collapsed={false}
        onToggleCollapsed={vi.fn()}
        onOpen={vi.fn()}
        onNew={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "New app" }).getAttribute("data-agent-confirm")).toBeTruthy();
    cleanup();

    const onAction = vi.fn();
    render(
      <SurfaceView
        surface={mustSurface({
          type: "A2UI_SURFACE",
          surfaceId: "ask-2",
          rootId: "a",
          nodes: [
            {
              id: "a",
              component: "Approval",
              props: { requestId: "req-2", kind: "command", title: "Drop table" },
            },
          ],
        })}
        onAction={onAction}
      />,
    );
    expect(screen.getByRole("button", { name: "Decline: Drop table" }).getAttribute("data-agent-confirm")).toContain(
      "Drop table",
    );
    expect((await agent.act({ steps: [{ ref: "Decline: Drop table", action: "press" }] })).ok).toBe(false);
    expect(onAction).not.toHaveBeenCalled();
    cleanup();

    const { agentAllow } = await import("./lib/agent");
    expect(agentAllow({ confirm: "Deletes the project", action: "press", args: ["Delete"] })).toBe(false);
    expect(agentAllow({ action: "press", args: ["Confirm"] })).toBe(false);
    expect(agentAllow({ action: "setValue", args: ["ok"] })).toBe(true);

    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ agents: ["grok"], harnesses: [] })));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("EventSource", FakeEventSource);
    render(<RunnerPanel handoff="{}" />);
    await waitFor(() => expect(FakeEventSource.latest).not.toBeNull());
    FakeEventSource.latest?.onmessage?.({
      data: JSON.stringify({
        type: "STATE_SNAPSHOT",
        snapshot: {
          agent: "grok",
          label: "Grok",
          session: {
            mode: "supervised",
            offered: ["supervised"],
            status: "idle",
            messages: [],
            tools: [],
            approvals: [],
          },
        },
      }),
    });
    expect((await screen.findByRole("button", { name: "Connect" })).getAttribute("data-agent-confirm")).toBeTruthy();
  });

  it("redacts sensitive SurfaceView fields via data-agent-secret and keeps non-sensitive fields readable", () => {
    const secrets = {
      apiKey: "sk-live-secret-99999",
      authHeader: "Bearer super-secret-token",
      password: "correct-horse-battery",
      release: "v2.4.0",
    };
    const surface = mustSurface({
      type: "A2UI_SURFACE",
      surfaceId: "creds",
      rootId: "root",
      dataModel: secrets,
      nodes: [
        { id: "root", component: "Column", props: { children: ["f-key", "f-auth", "f-pass", "f-rel"] } },
        { id: "f-key", component: "Field", props: { label: "API Key", value: { path: "/apiKey" } } },
        { id: "f-auth", component: "Field", props: { label: "Authorization header", value: { path: "/authHeader" } } },
        {
          id: "f-pass",
          component: "Field",
          props: { label: "Admin passphrase", inputType: "password", value: { path: "/password" } },
        },
        { id: "f-rel", component: "Field", props: { label: "Release name", value: { path: "/release" } } },
      ],
    });

    render(<SurfaceView surface={surface} onAction={vi.fn()} />);

    for (const label of ["API Key", "Authorization header", "Admin passphrase"]) {
      const input = screen.getByLabelText(label);
      expect(input.closest("[data-agent-secret]")).not.toBeNull();
    }
    expect(screen.getByLabelText("Release name").closest("[data-agent-secret]")).toBeNull();

    const snap = agent.snapshot();
    const raw = JSON.stringify(snap);
    expect(raw).not.toContain(secrets.apiKey);
    expect(raw).not.toContain(secrets.authHeader);
    expect(raw).not.toContain(secrets.password);
    expect(raw).toContain(secrets.release);

    const keyEntry = snap.find((entry) => entry.label === "API Key");
    expect(keyEntry?.value).toBe("[redacted]");
    const authEntry = snap.find((entry) => entry.label === "Authorization header");
    expect(authEntry?.value).toBe("[redacted]");
  });

  it("hides VoiceDock private server URL via data-agent-hidden and excludes it from agent.snapshot() and agent.query()", async () => {
    const privateUrl = "http://private-voice-box.internal:8090/v1";
    localStorage.setItem(
      "visualizer.voice.v1",
      JSON.stringify({
        engine: "local-server",
        rate: 1,
        ttsEnabled: false,
        routeLayer: "auto",
        serverUrl: privateUrl,
        serverSttModel: "Systran/faster-whisper-small",
        serverTtsModel: "kokoro",
        serverVoice: "af_heart",
      }),
    );

    const user = userEvent.setup();
    render(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Voice speed, engine, and routing layer" }));

    const urlInput = screen.getByLabelText("OpenAI-compatible server URL");
    expect(urlInput.closest("[data-agent-hidden]")).not.toBeNull();

    const snapRaw = JSON.stringify(agent.snapshot());
    expect(snapRaw).not.toContain(privateUrl);
    expect(snapRaw).not.toContain("OpenAI-compatible server URL");

    const found = await agent.query({ text: "OpenAI-compatible" });
    expect(Array.isArray(found) ? found : []).toHaveLength(0);
  });
});

describe("human edit bridge via agent.subscribe()", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("forwards non-agent edits to the active runner session without echo-looping agent edits or leaking secrets", async () => {
    const user = userEvent.setup();
    const sent: Array<{ url: string; body: { changes: Array<Record<string, unknown>> } }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const rawBody = typeof init?.body === "string" ? init.body : "{}";
      sent.push({
        url,
        body: JSON.parse(rawBody) as { changes: Array<Record<string, unknown>> },
      });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const bridge = attachHumanEditBridge(agent, {
      debounceMs: 0,
      fetchImpl: fetchMock as typeof fetch,
      initialSessionActive: false,
    });

    try {
      render(
        <div>
          <Field>
            <FieldLabel>Project note</FieldLabel>
            <Input aria-label="Project note" defaultValue="initial" />
          </Field>
          <Field data-agent-secret="">
            <FieldLabel>API token</FieldLabel>
            <Input aria-label="API token" defaultValue="" />
          </Field>
          <Field data-agent-hidden="">
            <FieldLabel>Private endpoint</FieldLabel>
            <Input aria-label="Private endpoint" defaultValue="" />
          </Field>
        </div>,
      );

      // Inactive session: edits are queued locally, not POSTed yet.
      await user.type(screen.getByLabelText("Project note"), "!");
      expect(sent).toHaveLength(0);
      expect(bridge.pending().length).toBeGreaterThan(0);

      // Activating session flushes queued human edits to /runner/ui-changes.
      bridge.setSessionActive(true);
      await waitFor(() => expect(sent.length).toBeGreaterThan(0));
      expect(sent[0]?.url).toBe("/runner/ui-changes");
      expect(sent[0]?.body.changes.every((c) => c.source !== "agent")).toBe(true);
      expect(sent[0]?.body.changes.some((c) => c.label === "Project note" && c.value === "initial!")).toBe(true);

      const countAfterHuman = sent.length;

      // Agent-originated edits must NOT echo back to the runner.
      const actRes = await agent.act({
        steps: [{ ref: "Project note", action: "setValue", args: ["from-agent"] }],
      });
      expect(actRes.ok, actRes.error?.message).toBe(true);
      await bridge.flush();
      expect(sent).toHaveLength(countAfterHuman);
      expect(bridge.pending()).toHaveLength(0);

      // Secret field edits are redacted in forwarded changes.
      await user.type(screen.getByLabelText("API token"), "tok_live_abc123");
      await waitFor(() => expect(sent.length).toBeGreaterThan(countAfterHuman));
      const allForwarded = JSON.stringify(sent.slice(countAfterHuman));
      expect(allForwarded).not.toContain("tok_live_abc123");
      expect(allForwarded).toContain("[redacted]");

      // Hidden field edits are not emitted at all.
      const countBeforeHidden = sent.length;
      await user.type(screen.getByLabelText("Private endpoint"), "http://hidden.local");
      await bridge.flush();
      expect(sent).toHaveLength(countBeforeHidden);

      // Deactivating session clears queued edits and stops forwarding.
      bridge.setSessionActive(false);
      await user.type(screen.getByLabelText("Project note"), "?");
      expect(await bridge.flush()).toBe(false);
      expect(sent).toHaveLength(countBeforeHidden);
    } finally {
      bridge.stop();
    }
  });
});
