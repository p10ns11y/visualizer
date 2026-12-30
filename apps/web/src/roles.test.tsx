import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SESSION_KEY, emptySnapshot, type Snapshot } from "@p10ns11y/sdk";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./App";
import { deviceRole } from "./lib/media";
import { routeOf } from "./features/board/BoardBox";
import {
  RunnerPanel,
  applyRunnerFrame,
  endLine,
  runnerPhase,
  sessionSurface,
  type RunnerSession,
} from "./features/runner/RunnerPanel";

vi.mock("./features/board/CanvasPane", () => ({
  CanvasPane: (props: {
    penMode?: boolean;
    fitWidth?: boolean;
    readOnly?: boolean;
    revision?: number;
    items?: { text?: string }[];
  }) => (
    <div
      data-testid="canvas"
      data-pen={String(props.penMode)}
      data-fit-width={String(props.fitWidth)}
      data-read-only={String(props.readOnly)}
      data-revision={String(props.revision ?? 0)}
      data-notes={(props.items ?? [])
        .map((item) => item.text)
        .filter(Boolean)
        .join("|")}
    />
  ),
}));

describe("deviceRole", () => {
  it.each([
    [{ coarse: true, anyFine: false, width: 1180 }, "tablet"],
    [{ coarse: true, anyFine: true, width: 834 }, "tablet"],
    [{ coarse: false, anyFine: true, width: 1440 }, "desktop"],
    [{ coarse: false, anyFine: true, width: 800 }, "desktop"],
    [{ coarse: true, anyFine: false, width: 390 }, "mobile"],
    [{ coarse: false, anyFine: true, width: 375 }, "mobile"],
  ] as const)("%o is %s", (pointer, role) => {
    expect(deviceRole(pointer)).toBe(role);
  });
});

function seeded(): Snapshot {
  return {
    ...emptySnapshot(),
    text: "bakery pre-orders",
    type: "webApp",
    answers: { who: { choice: "users", by: "human" } },
  };
}

describe("mobile continues a flow started elsewhere", () => {
  beforeEach(() => {
    sessionStorage.clear();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
  });
  afterEach(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1024 });
  });

  it("shows what the box can do and what Enter will do with the words", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(seeded()));
    const user = userEvent.setup();
    render(<App />);
    const chips = await screen.findByRole("group", { name: "Suggestions" });
    expect(within(chips).getByRole("button", { name: "Review" })).toBeTruthy();
    const box = screen.getByRole("textbox", { name: "Tell the board" });
    await user.type(box, "rev");
    expect(
      within(chips)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Review"]);
    expect(screen.getByText(/Enter adds this as a note on/)).toBeTruthy();
    await user.type(box, "iew");
    expect(screen.getByText("Enter runs this.")).toBeTruthy();
    await user.clear(box);
    await user.click(within(chips).getByRole("button", { name: /Note to System/ }));
    expect(within(box).getByText("Note to System")).toBeTruthy();
    await user.type(box, "cache layer{Enter}");
    await waitFor(() => expect(screen.getByText(/Note added to System: cache layer\./)).toBeTruthy());
  });

  it("turns a typed command into a pill and offers every command after /", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(seeded()));
    const user = userEvent.setup();
    render(<App />);
    const box = await screen.findByRole("textbox", { name: "Tell the board" });
    await user.type(box, "note to system ");
    await waitFor(() => expect(within(box).getByText("Note to System")).toBeTruthy());
    await user.type(box, "queue{Enter}");
    await waitFor(() => expect(screen.getByText(/Note added to System: queue\./)).toBeTruthy());
    await user.type(box, "/");
    await waitFor(() => expect(screen.getByRole("option", { name: /Review/, hidden: true })).toBeTruthy());
    expect(screen.getAllByRole("option", { hidden: true }).map((option) => option.textContent)).toContain(
      "Note to System",
    );
  });

  it("resumes the stored session and applies one small tweak by command", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(seeded()));
    const user = userEvent.setup();
    render(<App />);
    expect(document.documentElement.dataset.role).toBe("mobile");
    await user.click(await screen.findByRole("button", { name: "Questions" }));
    expect(await screen.findByText("What will it hold?")).toBeTruthy();
    await user.type(screen.getByRole("textbox", { name: "Tell the board" }), "add note shorter checkout{Enter}");
    await waitFor(() => expect(screen.getByText(/Note added to App: shorter checkout\./)).toBeTruthy());
    const stored = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot;
    expect(stored.items.map((item) => item.text)).toContain("shorter checkout");
  });

  it("keeps an undone note off the board after the next store write", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(seeded()));
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Notes" }));
    const box = screen.getByRole("textbox", { name: "Tell the board" });
    await user.type(box, "add note shorter checkout{Enter}");
    await waitFor(() => expect(screen.getByText("shorter checkout")).toBeTruthy());
    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(screen.queryByText("shorter checkout")).toBeNull());
    await user.type(box, "add note later stroke{Enter}");
    await waitFor(() => expect(screen.getByText("later stroke")).toBeTruthy());
    expect(screen.queryByText("shorter checkout")).toBeNull();
    const stored = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot;
    expect(stored.items.map((item) => item.text)).toContain("later stroke");
    expect(stored.items.map((item) => item.text)).not.toContain("shorter checkout");
  });

  it("opens directly on the Agent companion view and switches cleanly to Notes without a cramped canvas", async () => {
    vi.stubGlobal("matchMedia", media(["(max-width: 720px)"]));
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(seeded()));
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole("region", { name: "Local agent" })).toBeTruthy();
    expect(screen.queryByTestId("canvas")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Notes" }));
    expect(screen.getByRole("region", { name: "Board notes" })).toBeTruthy();
    vi.unstubAllGlobals();
  });
});

describe("tablet canvas", () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1024 });
  });

  it("opens at a readable zoom that fills the width, with the pen on", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 820 });
    vi.stubGlobal("matchMedia", media(["(pointer: coarse)"]));
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ ...seeded(), activeSheet: "freehand-1", freehand: [{ id: "freehand-1", title: "Freehand" }] }),
    );
    render(<App />);
    const canvas = await screen.findByTestId("canvas");
    expect(canvas.dataset.fitWidth).toBe("true");
    expect(canvas.dataset.pen).toBe("true");
  });

  it("keeps the full canvas in split view, where the layout is narrow", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 680 });
    vi.stubGlobal("matchMedia", media(["(pointer: coarse)", "(max-width: 720px)"]));
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ ...seeded(), activeSheet: "freehand-1", freehand: [{ id: "freehand-1", title: "Freehand" }] }),
    );
    render(<App />);
    expect((await screen.findByTestId("canvas")).dataset.readOnly).not.toBe("true");
  });

  it("sizes Excalidraw's own tools, Undo, Redo and zoom to 44px on touch roles", () => {
    const css = readFileSync(join(__dirname, "index.css"), "utf8");
    expect(css).toMatch(/--lg-button-size: 44px/);
    expect(css).toMatch(/--default-button-size: 44px/);
    expect(css).toMatch(/\.zoom-button, \.undo-redo-buttons button/);
  });
});

function media(matching: string[]) {
  return (query: string) => ({
    matches: matching.includes(query),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  });
}

describe("voice confirmation on screen", () => {
  beforeEach(() => sessionStorage.clear());

  it("asks before a hand-off and offers Yes and No as touch targets", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...seeded(), flow: "reviewing" }));
    const user = userEvent.setup();
    render(<App />);
    await user.type(await screen.findByRole("textbox", { name: "Tell the board" }), "hand off{Enter}");
    expect(screen.getAllByText(/Hand off now\? Say yes to confirm\./).length).toBeGreaterThan(0);
    await user.click(await screen.findByRole("button", { name: "No", hidden: true }));
    expect(screen.getByText(/Cancelled\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "No", hidden: true })).toBeNull();
  });

  it("drops a pending confirm when the board changes some other way", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...seeded(), flow: "reviewing" }));
    const user = userEvent.setup();
    render(<App />);
    await user.type(await screen.findByRole("textbox", { name: "Tell the board" }), "hand off{Enter}");
    expect(await screen.findByRole("button", { name: "Yes", hidden: true })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "System", hidden: true }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Yes", hidden: true })).toBeNull());
  });

  it("turns plain text into a note on the current sheet and empties the box", async () => {
    const user = userEvent.setup();
    render(<App />);
    sessionStorage.clear();
    await user.type(screen.getByRole("textbox", { name: "Describe the idea" }), "a budget web app{Enter}");
    await user.click(screen.getByRole("radio", { name: "Web app" }));
    const box = await screen.findByRole("textbox", { name: "Tell the board" });
    await user.type(box, "Totals at the top{Enter}");
    await waitFor(() => expect(box.textContent?.trim()).toBe(""));
    const stored = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot;
    expect(stored.activeSheet).toBe("app");
    expect(stored.items.some((item) => item.sheet === "app" && item.text === "Totals at the top")).toBe(true);
  });
});

describe("side panel is one state", () => {
  beforeEach(() => sessionStorage.clear());

  it("reaches the questions from the agent panel in one press", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(seeded()));
    const user = userEvent.setup();
    render(<App />);
    const questions = await screen.findByRole("button", { name: "Questions" });
    const agent = screen.getByRole("button", { name: "Local agent" });
    await screen.findByRole("textbox", { name: "Tell the board" });
    await user.click(agent);
    expect(agent.getAttribute("aria-expanded")).toBe("true");
    expect(questions.getAttribute("aria-expanded")).toBe("false");
    await user.click(questions);
    expect(questions.getAttribute("aria-expanded")).toBe("true");
    expect(agent.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText("What will it hold?")).toBeTruthy();
    await user.click(questions);
    expect(questions.getAttribute("aria-expanded")).toBe("false");
    await user.click(questions);
    expect(screen.getByText("What will it hold?")).toBeTruthy();
    vi.unstubAllGlobals();
  });
});

describe("nothing depends on hover or right-click", () => {
  const dir = __dirname;
  const walk = (base: string): string[] =>
    readdirSync(base, { withFileTypes: true }).flatMap((entry) => {
      const full = join(base, entry.name);
      if (entry.isDirectory()) return entry.name === "ui" ? [] : walk(full);
      return entry.name.endsWith(".tsx") && !entry.name.endsWith(".test.tsx") ? [readFileSync(full, "utf8")] : [];
    });
  const sources = walk(dir);
  const css = readFileSync(join(dir, "index.css"), "utf8");

  it("hover classes only decorate; they never reveal or hide", () => {
    for (const source of sources) {
      expect(source).not.toMatch(/hover:(?:hidden|block|flex|grid|inline|invisible|visible|opacity-|pointer-events-)/);
    }
  });

  it("no component listens for a context menu", () => {
    for (const source of sources) expect(source).not.toMatch(/onContextMenu|contextmenu/);
  });

  it("touch roles give every control 44px, without !important", () => {
    expect(css).toMatch(/:root:is\(\[data-role="tablet"\], \[data-role="mobile"\]\)/);
    expect(css).toMatch(/min-height: 44px/);
    expect(css).toMatch(/min-width: 44px/);
    expect(css).not.toMatch(/!important/);
  });
});

const ran = (status: RunnerSession["status"], pending = false): RunnerSession => ({
  mode: "supervised",
  offered: ["supervised"],
  status,
  messages: [],
  tools: [],
  approvals: pending ? [{ requestId: "p", kind: "edit", title: "Edit", detail: "", state: "pending" }] : [],
});

const state = (snapshot: object) => ({ type: "STATE_SNAPSHOT", snapshot });

describe("runner panel", () => {
  it.each([
    [null, null, "checking"],
    [false, null, "offline"],
    [true, null, "choose"],
    [true, ran("idle"), "ready"],
    [true, ran("running"), "running"],
    [true, ran("running", true), "asking"],
    [true, ran("finished"), "ended"],
    [true, ran("stopped"), "ended"],
    [true, ran("exited"), "ended"],
    [true, ran("failed"), "ended"],
  ] as const)("online %s with %o is %s", (online, session, phase) => {
    expect(runnerPhase(online, session)).toBe(phase);
  });

  it("says a step failed instead of finished when the run failed", () => {
    expect(endLine("failed")).toBe("A step failed.");
    expect(endLine("finished")).toBe("Finished.");
    expect(endLine("failed")).not.toBe("Finished.");
  });

  it("shows Connected only while the session takes prompts, and keeps retired session controls out", async () => {
    const frames: { onmessage?: (message: { data: string }) => void }[] = [];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ agents: ["grok"] }) }));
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
    render(<RunnerPanel handoff="{}" />);
    await screen.findByRole("button", { name: "Connect" });
    frames[0]?.onmessage?.({
      data: JSON.stringify(state({ agent: "grok", label: "Grok", session: { ...ran("finished"), thread: "open" } })),
    });
    frames[0]?.onmessage?.({ data: JSON.stringify({ type: "RUN_FINISHED", threadId: "grok-1", runId: "r" }) });
    expect(await screen.findByText("Connected to Grok. Write below to talk to it.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Connect" })).toBeNull();
    act(() => {
      frames[0]?.onmessage?.({
        data: JSON.stringify(
          state({ agent: "grok", label: "Grok", session: { ...ran("finished"), thread: "closed" } }),
        ),
      });
    });
    expect(await screen.findByText("The Grok session ended. Connect again to keep going.")).toBeTruthy();
    expect(screen.getByText("Last command")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Run again" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Send the handoff" })).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: "Permission mode" })).toBeNull();
    vi.unstubAllGlobals();
  });

  it("applies incremental surface and dataModelUpdate SSE patches alongside STATE_SNAPSHOT", () => {
    const baseSession: RunnerSession = {
      ...ran("running"),
      surfaces: [
        {
          surfaceId: "live-card",
          rootId: "root",
          dataModel: { title: "Initial title" },
          nodes: [
            { id: "root", component: "Column", props: { id: "root", children: ["t1"] } },
            { id: "t1", component: "Text", props: { id: "t1", text: { path: "/title" }, variant: "h3" } },
          ],
        },
      ],
    };

    const patchedOnce = applyRunnerFrame(baseSession, {
      type: "CUSTOM",
      name: "dataModelUpdate",
      value: { surfaceId: "live-card", path: "/title", value: "Patched title" },
    });
    const patchedSurface = patchedOnce?.surfaces?.[0];
    expect(patchedSurface && "dataModel" in patchedSurface ? patchedSurface.dataModel : undefined).toEqual({
      title: "Patched title",
    });

    const streamed = applyRunnerFrame(patchedOnce, {
      type: "CUSTOM",
      name: "a2ui_data_model_update",
      value: { surfaceId: "live-card", path: "/title", value: "Streamed title" },
    });
    const streamedSurface = streamed?.surfaces?.[0];
    expect(streamedSurface && "dataModel" in streamedSurface ? streamedSurface.dataModel : undefined).toEqual({
      title: "Streamed title",
    });
    const patched = applyRunnerFrame(streamed, {
      type: "CUSTOM",
      name: "a2ui_surface_patch",
      value: {
        surfaceId: "live-card",
        nodes: [
          { id: "root", component: "Column", props: { children: ["t1", "t2"] } },
          { id: "t2", component: "Text", props: { text: "Incremental node", variant: "body" } },
        ],
      },
    });
    expect(patched?.surfaces?.[0] && "nodes" in patched.surfaces[0] ? patched.surfaces[0].nodes : []).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "t2" })]),
    );
  });

  it("renders pending approvals and tool calls through the checked catalog", () => {
    const surface = sessionSurface({
      mode: "supervised",
      offered: ["supervised"],
      status: "running",
      messages: [],
      tools: [{ id: "t1", title: "Read README.md", status: "done" }],
      approvals: [{ requestId: "perm-7", kind: "edit", title: "Edit README.md", detail: "", state: "pending" }],
    });
    expect(surface?.nodes.map((node) => node.component)).toEqual(["Column", "Approval", "ToolCall"]);
  });

  it("explains how to start the runner when the app is not served by it", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    render(<RunnerPanel handoff="{}" />);
    expect(await screen.findByText("Start the app with visualizer start to run an agent here.")).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it("opens no event stream when the panel closes before the agent list arrives", async () => {
    let answer: (value: unknown) => void = () => {};
    const opened = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise((resolve) => (answer = resolve))));
    vi.stubGlobal(
      "EventSource",
      class {
        constructor() {
          opened();
        }
        close() {}
      },
    );
    const view = render(<RunnerPanel handoff="{}" />);
    view.unmount();
    answer({ ok: true, json: async () => ({ agents: ["grok"] }) });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(opened).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe("reload keeps what is on the App sheet", () => {
  beforeEach(() => sessionStorage.clear());

  it("keeps example boxes, shapes, screens and pictures, and drops only leaked template labels", async () => {
    const at = { x: 0, y: 0, w: 100, h: 60 };
    const stored: Snapshot = {
      ...seeded(),
      items: [
        { id: "ex-hero", kind: "shape", sheet: "app", ...at },
        { id: "ex-hero-label", kind: "text", sheet: "app", text: "Hero", ...at },
        { id: "box-1", kind: "shape", sheet: "app", ...at },
        { id: "frame-1", kind: "frame", sheet: "app", ...at },
        { id: "pic-1", kind: "image", sheet: "app", file: "f1", ...at },
        { id: "old-label", kind: "text", sheet: "app", text: "Navigation", ...at },
        { id: "tpl-app-0", kind: "shape", sheet: "app", ...at },
      ],
    } as Snapshot;
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(stored));
    render(<App />);
    await waitFor(() => {
      const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot;
      expect(saved.items.map((item) => item.id)).toEqual(["ex-hero", "ex-hero-label", "box-1", "frame-1", "pic-1"]);
    });
  });
});

describe("board box routing and pill menu", () => {
  beforeEach(() => sessionStorage.clear());

  it("reads where a plain note should land", () => {
    expect(routeOf("add caching on System")).toEqual({ sheet: "system", start: 12, end: 21, rest: "add caching" });
    expect(routeOf("retry queue to the Connections sheet.")?.sheet).toBe("connections");
    expect(routeOf("move it to app, then on system")?.rest).toBe("move it to app, then");
    expect(routeOf("on System")).toBeNull();
    expect(routeOf("a systematic review")).toBeNull();
  });

  it("sends a note that names a sheet to that sheet, and says so before Enter", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(seeded()));
    const user = userEvent.setup();
    render(<App />);
    const box = await screen.findByRole("textbox", { name: "Tell the board" });
    await user.type(box, "cache layer on System");
    expect(screen.getByText("Enter adds this as a note on System.")).toBeTruthy();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByText(/Note added to System: cache layer\./)).toBeTruthy());
  });

  it("routes a spoken note the same way as a typed one, and speaks the reply", async () => {
    const heard: { onresult?: (event: unknown) => void }[] = [];
    const spoken: string[] = [];
    vi.stubGlobal(
      "SpeechRecognition",
      class {
        continuous = false;
        interimResults = false;
        lang = "";
        onresult?: (event: unknown) => void;
        onspeechstart = null;
        onend = null;
        onerror = null;
        constructor() {
          heard.push(this);
        }
        start() {}
        stop() {}
      },
    );
    vi.stubGlobal("speechSynthesis", {
      cancel() {},
      speak: (utterance: { text: string }) => spoken.push(utterance.text),
    });
    vi.stubGlobal(
      "SpeechSynthesisUtterance",
      class {
        constructor(public text: string) {}
      },
    );
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(seeded()));
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Talk" }));
    await user.click(await screen.findByRole("button", { name: "Allow listening" }));
    const said = (words: string) =>
      act(() =>
        heard[0]?.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: words }], { isFinal: true })] }),
      );
    said("cache layer on System");
    await waitFor(() => expect(screen.getByText(/Note added to System: cache layer\./)).toBeTruthy());
    said("shorter checkout");
    await waitFor(() => expect(screen.getByText(/Note added to App: shorter checkout\./)).toBeTruthy());
    const stored = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot;
    expect(stored.items.find((item) => item.text === "cache layer")?.sheet).toBe("system");
    expect(spoken.some((line) => /Note added to System/.test(line))).toBe(true);
    vi.unstubAllGlobals();
  });

  it("opens a menu on a pill to change the command or go back to text", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(seeded()));
    const user = userEvent.setup();
    render(<App />);
    const box = await screen.findByRole("textbox", { name: "Tell the board" });
    await user.type(box, "note to system ");
    const pill = await within(box).findByText("Note to System");
    await user.click(pill);
    const commandMenu = () => {
      const node = document.querySelector<HTMLElement>(
        '[data-slot="popover-content"][aria-label="Command"][data-open]',
      );
      if (!node) throw new Error("command menu is not open");
      return node;
    };
    const menu = await waitFor(commandMenu);
    expect(within(menu).getByText("The words after it become a note on System.")).toBeTruthy();
    await user.click(within(menu).getByRole("button", { name: /Review/, hidden: true }));
    await waitFor(() => expect(within(box).getByText("Review")).toBeTruthy());
    await user.click(within(box).getByText("Review"));
    const again = await waitFor(commandMenu);
    await user.click(within(again).getByRole("button", { name: "Back to plain text", hidden: true }));
    await waitFor(() => expect(within(box).queryByText("Review")).toBeNull());
    expect(box.textContent).toContain("review");
  });
});
