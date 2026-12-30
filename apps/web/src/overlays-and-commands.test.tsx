import {
  DEFAULT_DIMENSION_AXES,
  SESSION_KEY,
  applyAddSheet,
  applyFlow,
  defaultCoordinate,
  emptySnapshot,
  type Snapshot,
} from "@p10ns11y/sdk";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { App } from "./App";
import { BoardDock, suggestionsFor } from "./features/board/BoardDock";
import type { BoardState } from "./features/board/index";
import { QuestionsSidebar } from "./features/board/QuestionsSidebar";
import { RunnerPanel } from "./features/runner/RunnerPanel";
import * as UI from "./ui";

vi.mock("./features/board/CanvasPane", () => ({
  CanvasPane: () => <div data-testid="canvas" />,
}));

const agent = UI.createAgent();

function makeBoard(overrides: Partial<BoardState> = {}): BoardState {
  const base: Snapshot = { ...emptySnapshot(), text: "team wiki", type: "webApp" };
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

function stubViewportMedia(opts: { width: number; coarse: boolean }) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: opts.width });
  vi.stubGlobal("matchMedia", (query: string) => {
    const maxMatch = /\(max-width:\s*(\d+(?:\.\d+)?)px\)/.exec(query);
    const minMatch = /\(min-width:\s*(\d+(?:\.\d+)?)px\)/.exec(query);
    let matches = true;
    if (query.includes("pointer: coarse")) matches = matches && opts.coarse;
    if (query.includes("pointer: fine")) matches = matches && !opts.coarse;
    if (query.includes("hover: none")) matches = matches && opts.coarse;
    if (query.includes("hover: hover")) matches = matches && !opts.coarse;
    if (maxMatch) matches = matches && opts.width <= Number(maxMatch[1]);
    if (minMatch) matches = matches && opts.width >= Number(minMatch[1]);
    if (query.includes("prefers-reduced-motion: reduce")) matches = false;
    if (query.includes("prefers-color-scheme: dark")) matches = false;
    return {
      matches,
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => false,
    };
  });
}

describe("Step 10: OverlayHost in App.tsx for createConfirm() and toast()", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    UI.toast.dismiss();
  });

  afterEach(() => {
    UI.toast.dismiss();
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders toast() notifications and createConfirm() alert dialogs in App via OverlayHost", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    render(<App />);

    act(() => {
      UI.toast.success("Handoff copied", { description: "Ready to paste into your repo." });
    });

    const toastEl = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-slot="toast"][data-type="success"]');
      expect(el).not.toBeNull();
      return el;
    });
    expect(toastEl?.textContent).toContain("Handoff copied");
    expect(toastEl?.textContent).toContain("Ready to paste into your repo.");

    act(() => {
      UI.toast.dismiss();
    });

    const confirmReset = UI.createConfirm();
    let canceledResult: boolean | undefined;
    act(() => {
      void confirmReset({
        title: "Discard draft notes?",
        description: "Unsaved notes on this board will be cleared.",
        confirmLabel: "Discard notes",
        cancelLabel: "Keep notes",
      }).then((ans) => {
        canceledResult = ans;
      });
    });

    const dialog = await screen.findByRole("alertdialog", { hidden: true });
    expect(within(dialog).getByText("Discard draft notes?")).toBeTruthy();
    expect(within(dialog).getByText("Unsaved notes on this board will be cleared.")).toBeTruthy();

    await user.click(within(dialog).getByRole("button", { name: "Keep notes", hidden: true }));
    await waitFor(() => expect(canceledResult).toBe(false));

    let confirmedResult: boolean | undefined;
    act(() => {
      void confirmReset({
        title: "Discard draft notes?",
        description: "Unsaved notes on this board will be cleared.",
        confirmLabel: "Discard notes",
        cancelLabel: "Keep notes",
      }).then((ans) => {
        confirmedResult = ans;
      });
    });

    const dialogAgain = await screen.findByRole("alertdialog", { hidden: true });
    await user.click(within(dialogAgain).getByRole("button", { name: "Discard notes", hidden: true }));
    await waitFor(() => expect(confirmedResult).toBe(true));
  });
});

describe('Step 11: presentation="auto" on Popover and Dialog wrappers', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1024 });
  });

  it("presents Popover and Dialog as floating/centered on desktop and adapts to touch sheets on small screens", async () => {
    const user = userEvent.setup();

    stubViewportMedia({ width: 1280, coarse: false });
    const desktopView = render(
      <div>
        <UI.Popover>
          <UI.PopoverTrigger render={<UI.Button variant="outline" />}>Inspect details</UI.PopoverTrigger>
          <UI.PopoverContent>
            <UI.PopoverHeader>
              <UI.PopoverTitle>Layer details</UI.PopoverTitle>
              <UI.PopoverDescription>Desktop popover layout</UI.PopoverDescription>
            </UI.PopoverHeader>
          </UI.PopoverContent>
        </UI.Popover>
        <UI.Dialog>
          <UI.DialogTrigger render={<UI.Button variant="outline" />}>Workspace preferences</UI.DialogTrigger>
          <UI.DialogContent>
            <UI.DialogHeader>
              <UI.DialogTitle>Preferences</UI.DialogTitle>
              <UI.DialogDescription>Saved locally</UI.DialogDescription>
            </UI.DialogHeader>
          </UI.DialogContent>
        </UI.Dialog>
      </div>,
    );

    await user.click(screen.getByRole("button", { name: "Inspect details" }));
    const desktopPopover = await waitFor(() => {
      const node = document.querySelector<HTMLElement>('[data-slot="popover-content"][data-open]');
      expect(node).not.toBeNull();
      return node;
    });
    expect(desktopPopover?.getAttribute("data-presentation")).toBe("popover");
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: "Workspace preferences" }));
    const desktopDialog = await waitFor(() => {
      const node = document.querySelector<HTMLElement>('[data-slot="dialog-content"][data-open]');
      expect(node).not.toBeNull();
      return node;
    });
    expect(desktopDialog?.getAttribute("data-presentation")).toBe("dialog");
    desktopView.unmount();

    stubViewportMedia({ width: 375, coarse: true });
    render(
      <div>
        <UI.Popover>
          <UI.PopoverTrigger render={<UI.Button variant="outline" />}>Touch popover</UI.PopoverTrigger>
          <UI.PopoverContent>
            <UI.PopoverTitle>Touch details</UI.PopoverTitle>
          </UI.PopoverContent>
        </UI.Popover>
        <UI.Dialog>
          <UI.DialogTrigger render={<UI.Button variant="outline" />}>Touch dialog</UI.DialogTrigger>
          <UI.DialogContent>
            <UI.DialogTitle>Touch preferences</UI.DialogTitle>
          </UI.DialogContent>
        </UI.Dialog>
      </div>,
    );

    await user.click(screen.getByRole("button", { name: "Touch popover" }));
    const mobilePopover = await waitFor(() => {
      const node = document.querySelector<HTMLElement>('[data-slot="popover-content"][data-open]');
      expect(node).not.toBeNull();
      return node;
    });
    expect(mobilePopover?.getAttribute("data-presentation")).toBe("sheet");
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: "Touch dialog" }));
    const mobileDialog = await waitFor(() => {
      const node = document.querySelector<HTMLElement>('[data-slot="dialog-content"][data-open]');
      expect(node).not.toBeNull();
      return node;
    });
    expect(mobileDialog?.getAttribute("data-presentation")).toBe("sheet");
    await user.keyboard("{Escape}");
  });
});

describe("Step 12: @/ui barrel re-exports and Collapsible disclosures replacing raw <details>", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("re-exports all @ui-sdk component wrappers and overlay helpers from @/ui", () => {
    const expectedExports = [
      "Alert",
      "AlertAction",
      "AlertDialog",
      "AlertDialogContent",
      "AlertDialogTrigger",
      "Badge",
      "Button",
      "ButtonGroup",
      "ButtonGroupSeparator",
      "ButtonGroupText",
      "Card",
      "CardAction",
      "Collapsible",
      "CollapsibleContent",
      "CollapsibleTrigger",
      "Dialog",
      "DialogClose",
      "DialogContent",
      "DialogFooter",
      "DialogOverlay",
      "DropdownMenu",
      "DropdownMenuContent",
      "DropdownMenuItem",
      "DropdownMenuTrigger",
      "Empty",
      "EmptyMedia",
      "Field",
      "Input",
      "OverlayHost",
      "Popover",
      "PopoverClose",
      "PopoverContent",
      "PopoverHeader",
      "PopoverTrigger",
      "ScrollArea",
      "ScrollBar",
      "Select",
      "Separator",
      "Sheet",
      "SheetContent",
      "SheetTrigger",
      "Skeleton",
      "Tabs",
      "Textarea",
      "Toast",
      "ToastRegion",
      "Toggle",
      "ToggleGroup",
      "Tooltip",
      "TooltipContent",
      "TooltipTrigger",
      "confirm",
      "createConfirm",
      "toast",
    ] as const;

    for (const key of expectedExports) {
      expect(UI[key], `Expected @/ui to export ${key}`).toBeDefined();
    }
  });

  it("uses Collapsible disclosures instead of raw <details> in RunnerPanel and QuestionsSidebar", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    const runnerRender = render(<RunnerPanel handoff="{}" />);
    expect(runnerRender.container.querySelectorAll("details, summary")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "ACP" })).toBeNull();
    expect(screen.queryByRole("button", { name: "MCP" })).toBeNull();
    expect(screen.queryByRole("button", { name: "SDK" })).toBeNull();
    runnerRender.unmount();

    const reviewed = applyFlow({ ...emptySnapshot(), type: "webApp", text: "inventory" }, "REVIEW").state;
    const handedOff = applyFlow(reviewed, "HANDOFF").state;

    const sidebarRender = render(
      <QuestionsSidebar state={handedOff} commit={vi.fn()} onClear={vi.fn()} onCopy={vi.fn()} onDownload={vi.fn()} />,
    );
    expect(sidebarRender.container.querySelectorAll("details, summary")).toHaveLength(0);

    const jsonTrigger = screen.getByRole("button", { name: "View JSON" });
    expect(jsonTrigger.getAttribute("data-slot")).toBe("collapsible-trigger");
    expect(jsonTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(sidebarRender.container.querySelector("pre")).toBeNull();

    jsonTrigger.focus();
    await user.keyboard("{Enter}");
    expect(jsonTrigger.getAttribute("aria-expanded")).toBe("true");
    await user.keyboard(" ");
    await waitFor(() => expect(jsonTrigger.getAttribute("aria-expanded")).toBe("false"));

    const toggleViaAgent = await agent.act({
      steps: [{ ref: "View JSON", action: "toggle" }],
    });
    expect(toggleViaAgent.ok, toggleViaAgent.error?.message).toBe(true);
    expect(jsonTrigger.getAttribute("aria-expanded")).toBe("true");
    expect(sidebarRender.container.querySelector("pre")?.textContent).toContain('"template": "webApp"');
  });
});

describe("Issue 144: Remove slash-command gating across sheets, flow, and selection", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const ALL_COMMANDS = [
    "label this ",
    "delete this",
    "review",
    "hand off",
    "edit",
    "start over",
    "note to app ",
    "note to system ",
    "note to connections ",
  ];

  it("returns every slash command across App, System, Connections, and freehand sheets in every flow and selection state", () => {
    const withFreehand = applyAddSheet({ ...emptySnapshot(), type: "webApp", text: "docs" }).state;
    const freehandId = withFreehand.freehand[0]?.id ?? "freehand-1";
    const sheets = ["app", "system", "connections", freehandId];

    const unpicked = emptySnapshot();
    const composing: Snapshot = { ...withFreehand, flow: "composing" };
    const reviewing = applyFlow(composing, "REVIEW").state;
    const handedOff = applyFlow(reviewing, "HANDOFF").state;

    for (const base of [unpicked, composing, reviewing, handedOff]) {
      for (const activeSheet of sheets) {
        for (const hasSel of [false, true]) {
          const list = suggestionsFor({ ...base, activeSheet }, hasSel);
          expect(list.map((c) => c.command).sort()).toEqual([...ALL_COMMANDS].sort());

          for (const sheetCmd of ["note to app ", "note to system ", "note to connections "]) {
            const found = list.find((c) => c.command === sheetCmd);
            expect(found?.disabled).toBeFalsy();
            expect(found?.hint).toBeUndefined();
          }

          const labelCmd = list.find((c) => c.command === "label this ");
          const deleteCmd = list.find((c) => c.command === "delete this");
          expect(labelCmd?.disabled).toBe(!hasSel);
          expect(deleteCmd?.disabled).toBe(!hasSel);
          if (!hasSel) {
            expect(labelCmd?.hint).toMatch(/select an item/i);
            expect(deleteCmd?.hint).toMatch(/select an item/i);
          }
        }
      }
    }

    const unpickedCmds = suggestionsFor(unpicked, false);
    expect(unpickedCmds.find((c) => c.command === "review")).toMatchObject({
      disabled: true,
      hint: "Pick an app type first",
    });

    const composingCmds = suggestionsFor(composing, false);
    expect(composingCmds.find((c) => c.command === "review")?.disabled).toBe(false);
    expect(composingCmds.find((c) => c.command === "hand off")).toMatchObject({
      disabled: true,
      hint: "Move to review first",
    });
    expect(composingCmds.find((c) => c.command === "edit")).toMatchObject({
      disabled: true,
      hint: "Already editing",
    });
    expect(composingCmds.find((c) => c.command === "start over")).toMatchObject({
      disabled: true,
      hint: "Available after handoff",
    });

    const reviewingCmds = suggestionsFor(reviewing, false);
    expect(reviewingCmds.find((c) => c.command === "hand off")?.disabled).toBe(false);
    expect(reviewingCmds.find((c) => c.command === "edit")?.disabled).toBe(false);
    expect(reviewingCmds.find((c) => c.command === "review")).toMatchObject({
      disabled: true,
      hint: "Already in review",
    });
    expect(reviewingCmds.find((c) => c.command === "start over")).toMatchObject({
      disabled: true,
      hint: "Available after handoff",
    });

    const handedOffCmds = suggestionsFor(handedOff, false);
    expect(handedOffCmds.find((c) => c.command === "edit")?.disabled).toBe(false);
    expect(handedOffCmds.find((c) => c.command === "start over")?.disabled).toBe(false);
    expect(handedOffCmds.find((c) => c.command === "review")).toMatchObject({
      disabled: true,
      hint: "Switch back to editing first",
    });
    expect(handedOffCmds.find((c) => c.command === "hand off")).toMatchObject({
      disabled: true,
      hint: "Already handed off",
    });
  });

  it("renders all slash commands with clear disabled and hint states in BoardDock chips and the / menu across sheets", async () => {
    const user = userEvent.setup();
    const withFreehand = applyAddSheet({ ...emptySnapshot(), type: "webApp", text: "atlas" }).state;
    const freehandId = withFreehand.freehand[0]?.id ?? "freehand-1";

    for (const activeSheet of ["app", "system", "connections", freehandId]) {
      const runSpy = vi.fn();
      const board = makeBoard({
        state: { ...withFreehand, activeSheet, flow: "composing" },
        selection: [],
      });
      board.voice.run = runSpy;

      const view = render(<BoardDock board={board} studio={false} onAdvance={vi.fn()} />);
      const chips = screen.getByRole("group", { name: "Suggestions" });

      expect(within(chips).getByRole("button", { name: "Note to Design…" }).hasAttribute("disabled")).toBe(false);
      expect(within(chips).getByRole("button", { name: "Note to System…" }).hasAttribute("disabled")).toBe(false);
      expect(within(chips).getByRole("button", { name: "Note to Connections…" }).hasAttribute("disabled")).toBe(false);
      expect(within(chips).getByRole("button", { name: "Review" }).hasAttribute("disabled")).toBe(false);

      const deleteChip = within(chips).getByRole("button", { name: "Delete this" });
      expect(deleteChip.hasAttribute("disabled")).toBe(true);
      expect(deleteChip.getAttribute("data-hint")).toBe("Select an item first");

      const handOffChip = within(chips).getByRole("button", { name: "Hand off" });
      expect(handOffChip.hasAttribute("disabled")).toBe(true);
      expect(handOffChip.getAttribute("data-hint")).toBe("Move to review first");

      const box = screen.getByRole("textbox", { name: "Tell the board" });
      await user.type(box, "/");

      const options = await waitFor(() => {
        const list = screen.getAllByRole("option", { hidden: true });
        expect(list).toHaveLength(9);
        return list;
      });

      const optionTexts = options.map((o) => o.textContent ?? "");
      expect(optionTexts.some((t) => t.includes("Note to Design"))).toBe(true);
      expect(optionTexts.some((t) => t.includes("Note to System"))).toBe(true);
      expect(optionTexts.some((t) => t.includes("Note to Connections"))).toBe(true);

      const labelOpt = options.find((o) => o.textContent?.includes("Label this"));
      expect(labelOpt?.hasAttribute("data-disabled")).toBe(true);
      expect(labelOpt?.querySelector('[data-slot="hint"]')?.textContent).toBe("Select an item first");

      const handOffOpt = options.find((o) => o.textContent?.includes("Hand off"));
      expect(handOffOpt?.hasAttribute("data-disabled")).toBe(true);
      expect(handOffOpt?.querySelector('[data-slot="hint"]')?.textContent).toBe("Move to review first");

      await user.click(deleteChip);
      expect(runSpy).not.toHaveBeenCalled();

      view.unmount();
    }

    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        ...withFreehand,
        activeSheet: "connections",
        items: [{ id: "n1", sheet: "connections", kind: "note", x: 10, y: 10, text: "Webhook" }],
      }),
    );
    const selectedBoard = makeBoard({
      state: {
        ...withFreehand,
        activeSheet: "connections",
        items: [{ id: "n1", sheet: "connections", kind: "note", x: 10, y: 10, text: "Webhook" }],
      },
      selection: ["n1"],
    });
    const selView = render(<BoardDock board={selectedBoard} studio={false} onAdvance={vi.fn()} />);

    const chips = screen.getByRole("group", { name: "Suggestions" });
    expect(within(chips).getByRole("button", { name: "Label this…" }).hasAttribute("disabled")).toBe(false);
    expect(within(chips).getByRole("button", { name: "Delete this" }).hasAttribute("disabled")).toBe(false);

    await user.click(within(chips).getByRole("button", { name: "Note to Connections…" }));
    const box = screen.getByRole("textbox", { name: "Tell the board" });
    expect(within(box).getByText("Note to Connections")).toBeTruthy();
    selView.unmount();

    const reviewingState = applyFlow(withFreehand, "REVIEW").state;
    const revView = render(
      <BoardDock board={makeBoard({ state: reviewingState, selection: [] })} studio={false} onAdvance={vi.fn()} />,
    );
    const revChips = screen.getByRole("group", { name: "Suggestions" });
    expect(within(revChips).getByRole("button", { name: "Hand off" }).hasAttribute("disabled")).toBe(false);
    expect(within(revChips).getByRole("button", { name: "Keep editing" }).hasAttribute("disabled")).toBe(false);
    expect(within(revChips).getByRole("button", { name: "Review" }).hasAttribute("disabled")).toBe(true);
    expect(within(revChips).getByRole("button", { name: "Review" }).getAttribute("data-hint")).toBe(
      "Already in review",
    );
    expect(within(revChips).getByRole("button", { name: "Start over" }).hasAttribute("disabled")).toBe(true);
    revView.unmount();

    const handedOffState = applyFlow(reviewingState, "HANDOFF").state;
    render(
      <BoardDock board={makeBoard({ state: handedOffState, selection: [] })} studio={false} onAdvance={vi.fn()} />,
    );
    const doneChips = screen.getByRole("group", { name: "Suggestions" });
    expect(within(doneChips).getByRole("button", { name: "Keep editing" }).hasAttribute("disabled")).toBe(false);
    expect(within(doneChips).getByRole("button", { name: "Start over" }).hasAttribute("disabled")).toBe(false);
    expect(within(doneChips).getByRole("button", { name: "Hand off" }).hasAttribute("disabled")).toBe(true);
    expect(within(doneChips).getByRole("button", { name: "Hand off" }).getAttribute("data-hint")).toBe(
      "Already handed off",
    );
    expect(within(doneChips).getByRole("button", { name: "Note to Design…" }).hasAttribute("disabled")).toBe(false);
  });
});
