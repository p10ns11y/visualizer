import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { RunnerPanel, sessionSurface } from "./RunnerPanel";
import { SurfaceView } from "./SurfaceView";
import { BoardDock } from "@/features/board/BoardDock";
import { makeBoard } from "@/features/board/test-board";
import { forgetRunnerLink, getRunnerLink } from "@/lib/runner-link";
import { CONNECT_CHOICES, reachLabel, type ConnectCard } from "./harnessConnect";

const cards = [
  {
    id: "claude-agent",
    label: "Claude Agent",
    place: "review",
    detail: "Claude via claude-agent-acp here.",
    reach: "installed" as const,
    reason: "Installed. Connect starts the ACP handshake for this harness.",
    role: "review" as const,
    spawn: "npx -y @agentclientprotocol/claude-agent-acp@0.114.0",
  },
  {
    id: "claude-mac-mini",
    label: "Claude Code",
    place: "mac-mini",
    detail: "The same Claude bridge, only on mac-mini.",
    reach: "elsewhere" as const,
    reason: "Claude Code is pinned to mac-mini. Start with VISUALIZER_MACHINE=mac-mini there, or use Claude Agent.",
    role: null,
    spawn: "npx -y @agentclientprotocol/claude-agent-acp@0.114.0",
  },
  {
    id: "grok-4-7",
    label: "Grok 4.7",
    place: "engineering",
    detail: "grok agent stdio here as engineering.",
    reach: "installed" as const,
    reason: "Installed. Connect starts the ACP handshake for this harness.",
    role: "engineering" as const,
    spawn: "grok agent stdio",
  },
  {
    id: "gemini-4-neon",
    label: "Gemini 4 Neon",
    place: "visual",
    detail: "Gemini CLI over ACP here as visual.",
    reach: "installed" as const,
    reason: "Installed. Connect starts the ACP handshake for this harness.",
    role: "visual" as const,
    spawn: "npx -y @google/gemini-cli@0.74.0 --acp",
  },
];

function serve(start: { ok: boolean; error?: string } = { ok: true }) {
  const frames: { onmessage?: (message: { data: string }) => void }[] = [];
  const fetchMock = vi.fn(async (path: string, _init?: RequestInit) =>
    path === "/runner/start"
      ? { ok: start.ok, json: async () => (start.ok ? {} : { error: start.error }) }
      : path === "/runner/clear" || path === "/runner/answer"
        ? { ok: true, json: async () => ({}) }
        : { ok: true, json: async () => ({ agents: ["claude", "grok", "gemini"], harnesses: cards }) },
  );
  vi.stubGlobal("fetch", fetchMock);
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
  return { frames, fetchMock };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  forgetRunnerLink();
});

const session = (extra: Record<string, unknown> = {}) => ({
  mode: "supervised",
  offered: ["supervised"],
  status: "idle",
  messages: [],
  tools: [],
  approvals: [],
  ...extra,
});

function snapshot(
  frames: { onmessage?: (message: { data: string }) => void }[],
  body: Record<string, unknown> | undefined,
) {
  act(() => {
    frames.at(-1)?.onmessage?.({
      data: JSON.stringify({
        type: "STATE_SNAPSHOT",
        snapshot: body ? { agent: "grok-4-7", label: "Grok 4.7", session: body } : {},
      }),
    });
  });
}

describe("agent connect sidebar", () => {
  it("renders only harness status, selector, spawn preview, and Connect", async () => {
    serve();
    render(<RunnerPanel handoff="{}" />);
    expect((await screen.findByRole("status")).textContent).toBe("Not connected.");
    expect(screen.getByRole("radiogroup", { name: "Harness" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Grok/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Claude Code/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Claude Agent/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Gemini/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Connect" })).toBeTruthy();
    expect(screen.getByText("grok agent stdio")).toBeTruthy();
    expect(screen.queryByText(/^Starting/)).toBeNull();
    expect(screen.queryByRole("region", { name: "Conversation with Grok" })).toBeNull();
    expect(screen.queryByRole("button", { name: /web/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Workspace folder/ })).toBeNull();
    expect(screen.queryByText("Switch to path")).toBeNull();
    expect(screen.queryByText("Create folder")).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: "Permission mode" })).toBeNull();
    expect(screen.queryByRole("button", { name: "ACP" })).toBeNull();
    expect(screen.queryByRole("button", { name: "MCP" })).toBeNull();
    expect(screen.queryByRole("button", { name: "SDK" })).toBeNull();
    expect(screen.queryByRole("button", { name: "New session" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Send the handoff" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Grok 4\.7/ })).toBeNull();
  });

  it.each([
    ["Grok", "grok agent stdio"],
    ["Claude Code", "npx -y @agentclientprotocol/claude-agent-acp@0.114.0"],
    ["Claude Agent", "npx -y @agentclientprotocol/claude-agent-acp@0.114.0"],
    ["Gemini", "npx -y @google/gemini-cli@0.74.0 --acp"],
  ] as const)("shows the exact spawn command for %s before Connect", async (label, preview) => {
    serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await screen.findByRole("radio", { name: /Grok/ });
    await user.click(screen.getByRole("radio", { name: new RegExp(label) }));
    expect(screen.getByText(preview)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Connect" })).toBeTruthy();
  });

  it("posts the selected harness only after Connect", async () => {
    const { fetchMock } = serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await screen.findByRole("button", { name: "Connect" });
    expect(fetchMock.mock.calls.some(([path]) => path === "/runner/start")).toBe(false);
    await user.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([path]) => path === "/runner/start")).toBe(true));
    const start = fetchMock.mock.calls.find(([path]) => path === "/runner/start");
    const body = start?.[1]?.body;
    expect(JSON.parse(typeof body === "string" ? body : "{}")).toEqual({
      agent: "grok-4-7",
    });
  });

  it("says Claude Code is pinned to mac-mini instead of calling the same install Not installed", async () => {
    serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    const code = await screen.findByRole("radio", { name: /Claude Code/ });
    expect(code.textContent).toContain("Only on mac-mini");
    expect(screen.getByRole("radio", { name: /Claude Agent/ }).textContent).toContain("Installed");
    expect(screen.queryByText("Ready")).toBeNull();
    expect(screen.queryByText("Not installed")).toBeNull();
    await user.click(code);
    expect(screen.getByText(/pinned to mac-mini/)).toBeTruthy();
    const connect = screen.getByRole("button", { name: "Connect" });
    expect(connect).toHaveProperty("disabled", false);
    expect(connect.getAttribute("aria-disabled")).toBe("true");
  });

  it("shows one truthful state: Connected with Disconnect, never Connect or Starting", async () => {
    const { frames } = serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await user.click(await screen.findByRole("button", { name: "Connect" }));
    snapshot(frames, session());
    expect(await screen.findByText("Connected to Grok. Write below to talk to it.")).toBeTruthy();
    const disconnect = screen.getByRole("button", { name: "Disconnect" });
    expect(disconnect).toHaveProperty("disabled", false);
    expect(disconnect.getAttribute("aria-disabled")).toBeNull();
    expect(screen.queryByRole("button", { name: "Connect" })).toBeNull();
    expect(screen.queryByText(/^Starting/)).toBeNull();
    expect(screen.getByText("grok agent stdio")).toBeTruthy();
    expect(getRunnerLink()).toEqual({ connected: true, label: "Grok", working: false, ended: false });
  });

  it("shows the start error with Try again when the harness does not start", async () => {
    serve({ ok: false, error: "Grok Build did not start a session: not signed in" });
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await user.click(await screen.findByRole("button", { name: "Connect" }));
    expect(await screen.findByText("Grok Build did not start a session: not signed in")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toHaveProperty("disabled", false);
    expect(screen.queryByText(/^Connected/)).toBeNull();
    expect(getRunnerLink().connected).toBe(false);
  });

  it("Disconnect clears the runner session and offers Connect again", async () => {
    const { frames, fetchMock } = serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await user.click(await screen.findByRole("button", { name: "Connect" }));
    snapshot(frames, session());
    await user.click(await screen.findByRole("button", { name: "Disconnect" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([path]) => path === "/runner/clear")).toBe(true));
    expect(await screen.findByText("Not connected.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Connect" })).toBeTruthy();
    expect(getRunnerLink().connected).toBe(false);
  });

  it("goes to failed when the connected agent quits", async () => {
    const { frames } = serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await user.click(await screen.findByRole("button", { name: "Connect" }));
    snapshot(frames, session());
    await screen.findByRole("button", { name: "Disconnect" });
    snapshot(frames, session({ status: "exited", thread: "closed" }));
    expect(await screen.findByText("The agent quit.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("shows each prompt with its streamed reply, and keeps the thread for the next prompt", async () => {
    const { frames } = serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await user.click(await screen.findByRole("button", { name: "Connect" }));
    snapshot(frames, session({ status: "running", prompt: "explain the plan" }));
    expect(await screen.findByText("explain the plan")).toBeTruthy();
    expect(screen.getByText("Grok is working.")).toBeTruthy();
    snapshot(
      frames,
      session({ status: "running", prompt: "explain the plan", messages: [{ id: "m1", text: "Step one" }] }),
    );
    expect(await screen.findByText("Step one")).toBeTruthy();
    snapshot(
      frames,
      session({
        status: "finished",
        thread: "open",
        prompt: "shorter",
        messages: [
          { id: "m1", text: "Step one" },
          { id: "m2", text: "Short." },
        ],
        turns: [{ index: 1, prompt: "explain the plan", messages: [{ id: "m1", text: "Step one" }], surfaces: [] }],
      }),
    );
    expect(await screen.findByText("Short.")).toBeTruthy();
    expect(screen.getByText("shorter")).toBeTruthy();
    expect(screen.getByText("explain the plan")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeTruthy();
  });

  it("answers a pending permission request from the panel", async () => {
    const { frames, fetchMock } = serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await user.click(await screen.findByRole("button", { name: "Connect" }));
    snapshot(
      frames,
      session({
        status: "running",
        approvals: [{ requestId: "r1", kind: "edit", title: "Edit README.md", detail: "one line", state: "pending" }],
      }),
    );
    await user.click(await screen.findByRole("button", { name: /^Allow/ }));
    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([path]) => path === "/runner/answer");
      const body = call?.[1]?.body;
      expect(JSON.parse(typeof body === "string" ? body : "{}")).toEqual({ requestId: "r1", allow: true });
    });
  });
});

describe("connected layout and copy", () => {
  it("labels the command for each stage and explains it before Connect", async () => {
    const { frames } = serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await screen.findByRole("button", { name: "Connect" });
    expect(screen.getByText("Command to run")).toBeTruthy();
    expect(screen.getByText("Runs on this machine when you press Connect.")).toBeTruthy();
    expect(screen.queryByText(/spawn command/i)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Connect" }));
    snapshot(frames, session());
    expect(await screen.findByText("Running command")).toBeTruthy();
    expect(screen.queryByText("Runs on this machine when you press Connect.")).toBeNull();
    snapshot(frames, session({ status: "stopped", thread: "closed" }));
    expect(await screen.findByText("Last command")).toBeTruthy();
    expect(getRunnerLink()).toMatchObject({ connected: false, ended: true, label: "Grok" });
  });

  it("keeps the heading and status above a conversation that replaces the harness list", async () => {
    const { frames } = serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await user.click(await screen.findByRole("button", { name: "Connect" }));
    snapshot(
      frames,
      session({
        status: "running",
        prompt: "sketch the bakery menu",
        messages: [{ id: "m1", text: "Here is a menu." }],
      }),
    );
    const thread = await screen.findByRole("region", { name: "Conversation with Grok" });
    expect(screen.queryByRole("radiogroup", { name: "Harness" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Local agent" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Connected to Grok. Write below to talk to it.");
    expect(thread.className).toContain("flex-1");
    expect(thread.className).toContain("overflow-y-auto");
    const head = document.querySelector("[data-slot='agent-head']");
    expect(head?.contains(thread)).toBe(false);
    expect(thread.textContent).toContain("sketch the bakery menu");
    expect(thread.textContent).toContain("Here is a menu.");
    expect(getRunnerLink()).toMatchObject({ connected: true, working: true });
  });

  it("ignores harness choices while connecting, with aria-disabled instead of disabled", async () => {
    serve();
    const fetchMock = vi.fn(async (path: string) =>
      path === "/runner/start"
        ? new Promise(() => undefined)
        : { ok: true, json: async () => ({ agents: ["claude", "grok", "gemini"], harnesses: cards }) },
    );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await user.click(await screen.findByRole("button", { name: "Connect" }));
    const gemini = await screen.findByRole("radio", { name: /Gemini/ });
    expect(gemini.getAttribute("aria-disabled")).toBe("true");
    expect(gemini).toHaveProperty("disabled", false);
    await user.click(gemini);
    expect(screen.getByText("grok agent stdio")).toBeTruthy();
    const busy = screen.getByRole("button", { name: "Connecting…" });
    expect(busy.getAttribute("aria-disabled")).toBe("true");
    await user.click(busy);
    expect(fetchMock.mock.calls.filter(([path]) => path === "/runner/start")).toHaveLength(1);
  });

  it("names the footer control in text: Full view, or the back label when full", async () => {
    serve();
    const { rerender } = render(<RunnerPanel handoff="{}" />);
    expect((await screen.findByRole("button", { name: "Full view" })).textContent).toContain("Full view");
    rerender(<RunnerPanel handoff="{}" full backLabel="Back to the board" />);
    expect(screen.getByRole("button", { name: "Back to the board" }).textContent).toContain("Back to the board");
  });
});

describe("Claude Code note in the choose state", () => {
  const ADAPTER = "Claude Agent uses the same Claude adapter here.";

  it("shows the unavailable Claude Code reason and the adapter line while another harness is selected", async () => {
    serve();
    render(<RunnerPanel handoff="{}" />);
    await screen.findByRole("radio", { name: /Grok/ });
    expect(screen.getByRole("radio", { name: /Grok/ }).getAttribute("aria-checked")).toBe("true");
    const note = document.querySelector("[data-slot='claude-code-note']");
    expect(note?.textContent).toContain("pinned to mac-mini");
    expect(note?.textContent).toContain(ADAPTER);
  });

  it("shows the reason once when Claude Code itself is selected", async () => {
    serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await user.click(await screen.findByRole("radio", { name: /Claude Code/ }));
    expect(screen.getAllByText(/pinned to mac-mini/)).toHaveLength(1);
    expect(screen.getAllByText(ADAPTER)).toHaveLength(1);
  });

  it("stays quiet when Claude Code is installed here", async () => {
    const { fetchMock } = serve();
    const here = cards.map((card) =>
      card.id === "claude-mac-mini" ? { ...card, reach: "installed" as const, reason: "Installed." } : card,
    );
    fetchMock.mockImplementation(async (path: string) =>
      path === "/runner/start" || path === "/runner/clear"
        ? { ok: true, json: async () => ({}) }
        : { ok: true, json: async () => ({ agents: ["claude", "grok"], harnesses: here }) },
    );
    render(<RunnerPanel handoff="{}" />);
    await screen.findByRole("radio", { name: /Claude Code/ });
    expect(screen.queryByText(ADAPTER)).toBeNull();
    expect(document.querySelector("[data-slot='claude-code-note']")).toBeNull();
  });
});

describe("conversation reading order", () => {
  const asking = () =>
    session({
      status: "running",
      prompt: "sketch the bakery menu",
      messages: [{ id: "m1", text: "Here is a menu." }],
      tools: [{ id: "t1", title: "Read README.md", status: "done" }],
      approvals: [{ requestId: "perm-1", kind: "edit", title: "Edit README.md", detail: "", state: "pending" }],
    });

  it("labels the conversation with the harness and announces replies politely", async () => {
    const { frames } = serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await user.click(await screen.findByRole("button", { name: "Connect" }));
    snapshot(frames, asking());
    const thread = await screen.findByRole("region", { name: "Conversation with Grok" });
    const replies = thread.querySelector("[data-slot='agent-replies']");
    expect(replies?.getAttribute("aria-live")).toBe("polite");
    expect(replies?.textContent).toContain("Here is a menu.");
  });

  it("puts the pending approval, with who asks, before the turns", async () => {
    const { frames } = serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await user.click(await screen.findByRole("button", { name: "Connect" }));
    snapshot(frames, asking());
    const thread = await screen.findByRole("region", { name: "Conversation with Grok" });
    const ask = screen.getByText("Grok needs your answer.");
    const allow = screen.getByRole("button", { name: "Allow: Edit README.md" });
    const turn = thread.querySelector("[data-slot='agent-turn']") ?? document.body;
    const tool = screen.getByText("Read README.md");
    expect(turn).not.toBe(document.body);
    const before = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(ask, allow)).toBe(true);
    expect(before(allow, turn)).toBe(true);
    // One session surface: approvals, then tool rows, then the turns.
    expect(before(allow, tool)).toBe(true);
    expect(before(tool, turn)).toBe(true);
    expect(thread.querySelectorAll("[data-slot='agent-asks']")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toBe("Connected to Grok. Write below to talk to it.");
  });

  it("says nothing about an answer when no approval is pending", async () => {
    const { frames } = serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await user.click(await screen.findByRole("button", { name: "Connect" }));
    snapshot(frames, session({ status: "running", prompt: "hi" }));
    await screen.findByRole("region", { name: "Conversation with Grok" });
    expect(screen.queryByText(/needs your answer/)).toBeNull();
  });
});

describe("tool rows on narrow screens", () => {
  it("keeps the visible status word in the compact variant", () => {
    const surface = sessionSurface({
      mode: "supervised",
      offered: ["supervised"],
      status: "running",
      messages: [],
      tools: [{ id: "t1", title: "Read README.md", status: "done" }],
      approvals: [],
    });
    render(<SurfaceView surface={surface} deviceRole="mobile" onAction={() => undefined} />);
    const word = screen.getByText("done");
    expect(word.className).not.toContain("sr-only");
  });
});

describe("harness labels", () => {
  it("names the real blocker for every reach", () => {
    expect(CONNECT_CHOICES.map((choice) => choice.label)).toEqual(["Grok", "Claude Code", "Claude Agent", "Gemini"]);
    const card = (reach: ConnectCard["reach"]): ConnectCard => ({ id: "grok-4-7", label: "Grok", reason: "", reach });
    expect(reachLabel(card("installed"))).toBe("Installed");
    expect(reachLabel(card("live"))).toBe("Installed");
    expect(reachLabel(card("signed-out"))).toBe("Not signed in");
    expect(reachLabel(card("elsewhere"))).toBe("Only on mac-mini");
    expect(reachLabel(card("missing"))).toBe("Not installed");
    expect(reachLabel(undefined)).toBe("Not installed");
  });
});

describe("closing and reopening Local agent after the session ended", () => {
  // Regression: a remounted panel first published "not connected" (online unknown, no session yet),
  // which wiped the ended flag, so the dock stored the next free text as a board note.
  for (const reopened of ["before the snapshot", "with the ended session", "with no session"] as const) {
    it(`keeps holding dock text ${reopened}`, async () => {
      const { frames, fetchMock } = serve();
      const user = userEvent.setup();
      const board = makeBoard();
      const view = (open: boolean) => (
        <>
          <BoardDock board={board} studio={false} onAdvance={vi.fn()} />
          {open ? <RunnerPanel handoff="{}" /> : null}
        </>
      );
      const { rerender } = render(view(true));
      await user.click(await screen.findByRole("button", { name: "Connect" }));
      snapshot(frames, session());
      await screen.findByRole("button", { name: "Disconnect" });
      snapshot(frames, session({ status: "stopped", thread: "closed" }));
      await screen.findByText("Last command");
      expect(getRunnerLink()).toMatchObject({ connected: false, ended: true, label: "Grok" });

      rerender(view(false));
      rerender(view(true));
      if (reopened !== "before the snapshot") {
        await screen.findByRole("button", { name: "Connect" });
        snapshot(
          frames,
          reopened === "with the ended session" ? session({ status: "stopped", thread: "closed" }) : undefined,
        );
      }
      expect(getRunnerLink()).toMatchObject({ connected: false, ended: true });

      const box = screen.getByRole("textbox", { name: "Tell the board" });
      await user.click(box);
      await user.keyboard("one more change{Enter}");
      await waitFor(() => expect(box.textContent).toContain("one more change"));
      // A second Enter still holds it: only Connect, or an explicit "note …", leaves the dock.
      await user.keyboard("{Enter}");
      await waitFor(() => expect(box.textContent).toContain("one more change"));
      expect(board.voice.send).not.toHaveBeenCalled();
      expect(fetchMock.mock.calls.some(([path]) => path === "/runner/prompt")).toBe(false);
      expect(getRunnerLink().ended).toBe(true);
    });
  }
});
