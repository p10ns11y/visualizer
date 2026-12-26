import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { dockRoute } from "@/lib/layer-router";
import { onAgentReveal, publishRunnerLink } from "@/lib/runner-link";
import { BoardDock } from "./BoardDock";
import { makeBoard } from "./test-board";

type Call = [string, RequestInit | undefined];

function serveRunner(prompt: (n: number) => { status: number; error?: string } = () => ({ status: 202 })) {
  let n = 0;
  const fetchMock = vi.fn(async (path: string, _init?: RequestInit) => {
    if (path === "/runner/prompt") {
      const reply = prompt(++n);
      return {
        ok: reply.status < 300,
        status: reply.status,
        json: async () => (reply.error ? { error: reply.error } : { ok: true }),
      };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const prompts = (fetchMock: ReturnType<typeof serveRunner>) =>
  (fetchMock.mock.calls as Call[])
    .filter(([path]) => path === "/runner/prompt")
    .map(([, init]) => (JSON.parse(typeof init?.body === "string" ? init.body : "{}") as { text: string }).text);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  publishRunnerLink({ connected: false, label: "" });
  localStorage.clear();
});

async function typeAndSend(text: string) {
  const user = userEvent.setup();
  const box = screen.getByRole("textbox", { name: "Tell the board" });
  await user.click(box);
  await user.keyboard(text);
  await user.keyboard("{Enter}");
}

describe("prompt dock to the connected ACP session", () => {
  it("sends free text to the connected session, opens the panel, and keeps prompting on it", async () => {
    const fetchMock = serveRunner();
    publishRunnerLink({ connected: true, label: "Grok" });
    const board = makeBoard();
    const revealed = vi.fn();
    const stop = onAgentReveal(revealed);
    render(<BoardDock board={board} studio={false} onAdvance={vi.fn()} />);

    await typeAndSend("explain the release plan");
    await waitFor(() => expect(prompts(fetchMock)).toEqual(["explain the release plan"]));
    expect(board.openAgent).toHaveBeenCalled();
    expect(revealed).toHaveBeenCalled();
    stop();
    await waitFor(() =>
      expect(board.setStatus).toHaveBeenCalledWith("Sent to Grok. The reply streams in the Local agent panel."),
    );
    expect(board.voice.send).not.toHaveBeenCalled();

    await typeAndSend("now shorten it");
    await waitFor(() => expect(prompts(fetchMock)).toEqual(["explain the release plan", "now shorten it"]));
    expect(fetchMock.mock.calls.some(([path]) => path === "/runner/start")).toBe(false);
  });

  it("keeps board commands on the board even while connected (rules first)", async () => {
    const fetchMock = serveRunner();
    publishRunnerLink({ connected: true, label: "Grok" });
    const board = makeBoard({
      voice: { ...makeBoard().voice, recognises: (t: string) => t.trim() === "review", send: vi.fn() },
    });
    render(<BoardDock board={board} studio={false} onAdvance={vi.fn()} />);
    await typeAndSend("review");
    await waitFor(() => expect(board.voice.send).toHaveBeenCalledWith("review"));
    expect(prompts(fetchMock)).toEqual([]);
  });

  it("adds a note and never calls the runner when no harness is connected", async () => {
    const fetchMock = serveRunner();
    const board = makeBoard();
    render(<BoardDock board={board} studio={false} onAdvance={vi.fn()} />);
    await typeAndSend("explain the release plan");
    await waitFor(() => expect(board.voice.send).toHaveBeenCalledWith("explain the release plan"));
    expect(prompts(fetchMock)).toEqual([]);
  });

  it("keeps the text when the agent is still working, and falls back to a note when the session ended", async () => {
    serveRunner((n) =>
      n === 1
        ? { status: 409, error: "The agent is still working. Wait for it, or stop it." }
        : { status: 409, error: "Start a session first" },
    );
    publishRunnerLink({ connected: true, label: "Grok" });
    const board = makeBoard();
    render(<BoardDock board={board} studio={false} onAdvance={vi.fn()} />);
    await typeAndSend("first idea");
    await waitFor(() =>
      expect(board.setStatus).toHaveBeenCalledWith("The agent is still working. Wait for it, or stop it."),
    );
    expect(board.voice.send).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Tell the board" }).textContent).toContain("first idea");

    await userEvent.setup().keyboard("{Enter}");
    await waitFor(() => expect(board.voice.send).toHaveBeenCalledWith("first idea"));
    expect(board.setStatus).toHaveBeenCalledWith("The agent session has ended. Added it as a note instead.");
  });
});

describe("dockRoute", () => {
  // Property: free text reaches the agent exactly when a harness is connected and no board rule claims it.
  it("property: agent only when connected, not a command, not routed, and not an explicit note", () => {
    fc.assert(
      fc.property(fc.string(), fc.boolean(), fc.boolean(), fc.boolean(), (text, connected, command, routed) => {
        const route = dockRoute(text, { connected, command, routed });
        const expected =
          connected && !command && !routed && text.trim() !== "" && !/^note\b/i.test(text.trim()) ? "agent" : "board";
        expect(route).toBe(expected);
      }),
    );
    expect(dockRoute("note buy milk", { connected: true, command: false, routed: false })).toBe("board");
  });
});
