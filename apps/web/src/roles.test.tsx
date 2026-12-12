import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SESSION_KEY, emptySnapshot, type Snapshot } from "@p10ns11y/sdk";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./App";
import { deviceRole } from "./roles";
import { RunnerPanel, runnerPhase, sessionSurface, type RunnerSession } from "./runner-panel";

vi.mock("./canvas-pane", () => ({
  CanvasPane: (props: { penMode?: boolean }) => <div data-testid="canvas" data-pen={String(props.penMode)} />,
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

  it("resumes the stored session and applies one small tweak by command", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(seeded()));
    const user = userEvent.setup();
    render(<App />);
    expect(document.documentElement.dataset.role).toBe("mobile");
    expect(screen.getByText("What will it hold?")).toBeTruthy();
    await user.type(screen.getByRole("textbox", { name: "Tell the board" }), "add note shorter checkout{Enter}");
    await waitFor(() => expect(screen.getByText(/Note added: shorter checkout\./)).toBeTruthy());
    const stored = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot;
    expect(stored.items.map((item) => item.text)).toContain("shorter checkout");
  });
});

describe("voice confirmation on screen", () => {
  beforeEach(() => sessionStorage.clear());

  it("asks before a hand-off and offers Yes and No as touch targets", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...seeded(), flow: "reviewing" }));
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole("textbox", { name: "Tell the board" }), "hand off{Enter}");
    expect(screen.getByText(/Hand off now\? Say yes to confirm\./)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "No" }));
    expect(screen.getByText(/Cancelled\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "No" })).toBeNull();
  });

  it("drops a pending confirm when the board changes some other way", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...seeded(), flow: "reviewing" }));
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole("textbox", { name: "Tell the board" }), "hand off{Enter}");
    expect(screen.getByRole("button", { name: "Yes" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "System" }));
    expect(screen.queryByRole("button", { name: "Yes" })).toBeNull();
  });

  it("turns plain text into a note on the current sheet and empties the box", async () => {
    const user = userEvent.setup();
    render(<App />);
    sessionStorage.clear();
    await user.click(screen.getByRole("radio", { name: "Web app" }));
    const box = screen.getByRole("textbox", { name: "Tell the board" }) as HTMLTextAreaElement;
    await user.type(box, "Totals at the top{Enter}");
    expect(box.value).toBe("");
    const stored = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot;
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
    const questions = screen.getByRole("button", { name: "Questions" });
    const agent = screen.getByRole("button", { name: "Local agent" });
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
  const css = readFileSync(join(dir, "styles.css"), "utf8");

  it("hover rules only decorate; they never reveal or hide", () => {
    const hoverBlocks = [...css.matchAll(/([^{}]*:hover[^{}]*)\{([^}]*)\}/g)];
    expect(hoverBlocks.length).toBeGreaterThan(0);
    for (const [, selector, body] of hoverBlocks) {
      expect({ selector: selector?.trim(), reveals: /\b(display|visibility|opacity|pointer-events)\s*:/.test(body ?? "") }).toEqual({
        selector: selector?.trim(),
        reveals: false,
      });
    }
  });

  it("no component listens for a context menu", () => {
    const sources = readdirSync(dir).filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"));
    for (const file of sources) expect(readFileSync(join(dir, file), "utf8")).not.toMatch(/onContextMenu|contextmenu/);
  });

  it("touch roles raise the control token so a segment in its track is 44px, without !important", () => {
    expect(css).toMatch(/:root\[data-role="tablet"\], :root\[data-role="mobile"\] \{ --control: 48px; \}/);
    expect(css).toMatch(/--track: 2px/);
    expect(css).not.toMatch(/(?:min-|max-)?(?:height|width):[^;]*!important/);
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
  ] as const)("online %s with %o is %s", (online, session, phase) => {
    expect(runnerPhase(online, session)).toBe(phase);
  });

  it("offers Run again and Clear after a run ends, never a dead Send", async () => {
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
    render(<RunnerPanel handoff="{}" />);
    await screen.findByRole("button", { name: "Start Replay" });
    frames[0]?.onmessage?.({ data: JSON.stringify({ type: "SNAPSHOT", agent: "replay", label: "Replay", session: ran("finished") }) });
    expect(await screen.findByRole("button", { name: "Run again" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Clear" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send the handoff" })).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: "Permission mode" })).toBeNull();
    frames[0]?.onmessage?.({ data: JSON.stringify({ type: "SNAPSHOT" }) });
    expect(await screen.findByRole("button", { name: "Start Replay" })).toBeTruthy();
    vi.unstubAllGlobals();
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
    expect(await screen.findByText(/visualizer start/)).toBeTruthy();
    vi.unstubAllGlobals();
  });
});
