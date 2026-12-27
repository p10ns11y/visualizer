import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { agentPictures, dispatchToLocalLlm, dockRoute } from "@/lib/layer-router";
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

const bodies = (fetchMock: ReturnType<typeof serveRunner>) =>
  (fetchMock.mock.calls as Call[])
    .filter(([path]) => path === "/runner/prompt")
    .map(
      ([, init]) =>
        JSON.parse(typeof init?.body === "string" ? init.body : "{}") as {
          text: string;
          images?: { mimeType: string; data: string }[];
        },
    );
const prompts = (fetchMock: ReturnType<typeof serveRunner>) => bodies(fetchMock).map((b) => b.text);
const started = (fetchMock: ReturnType<typeof serveRunner>) =>
  (fetchMock.mock.calls as Call[]).some(([path]) => path === "/runner/start");
const dockBox = () => screen.getByRole("textbox", { name: "Tell the board" });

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

  it("keeps the text when the agent is still working, and keeps the draft when the session ended", async () => {
    const fetchMock = serveRunner((n) =>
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
    await waitFor(() => expect(dockBox().textContent).toContain("first idea"));

    await userEvent.setup().keyboard("{Enter}");
    await waitFor(() =>
      expect(board.setStatus).toHaveBeenCalledWith(
        "The Grok session ended. Connect again in the Local agent panel, or press Enter to add it as a note.",
      ),
    );
    await waitFor(() => expect(dockBox().textContent).toContain("first idea"));
    expect(board.voice.send).not.toHaveBeenCalled();
    expect(started(fetchMock)).toBe(false);

    // Only a second, explicit Enter turns the held text into a note.
    await userEvent.setup().keyboard("{Enter}");
    await waitFor(() => expect(board.voice.send).toHaveBeenCalledWith("first idea"));
    expect(started(fetchMock)).toBe(false);
  });

  it("holds free text without calling the runner when the panel saw the session end", async () => {
    const fetchMock = serveRunner();
    publishRunnerLink({ connected: false, label: "Grok", ended: true });
    const board = makeBoard();
    render(<BoardDock board={board} studio={false} onAdvance={vi.fn()} />);
    await typeAndSend("one more change");
    await waitFor(() =>
      expect(board.setStatus).toHaveBeenCalledWith(
        "The Grok session ended. Connect again in the Local agent panel, or press Enter to add it as a note.",
      ),
    );
    await waitFor(() => expect(dockBox().textContent).toContain("one more change"));
    expect(board.voice.send).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("names the connected harness in the placeholder and a muted chip", () => {
    serveRunner();
    publishRunnerLink({ connected: true, label: "Grok" });
    render(<BoardDock board={makeBoard()} studio={false} onAdvance={vi.fn()} />);
    expect(dockBox().getAttribute("data-placeholder") ?? dockBox().getAttribute("aria-placeholder") ?? "").toMatch(
      /Grok…$/,
    );
    const chip = document.querySelector("[data-name='dock-target']");
    expect(chip?.textContent).toBe("→Writing toGrok");
    expect(chip?.className).toContain("text-muted-foreground");
  });

  it("turns Send into Stop while the harness works, and posts /runner/stop", async () => {
    const fetchMock = serveRunner();
    publishRunnerLink({ connected: true, label: "Grok", working: true });
    const board = makeBoard();
    render(<BoardDock board={board} studio={false} onAdvance={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Stop Grok" }));
    await waitFor(() => expect((fetchMock.mock.calls as Call[]).map(([path]) => path)).toEqual(["/runner/stop"]));
    await waitFor(() => expect(board.setStatus).toHaveBeenCalledWith("Stopped Grok."));
    expect(prompts(fetchMock)).toEqual([]);
  });

  it("sends board pictures with the prompt and says only pictures go", async () => {
    const fetchMock = serveRunner();
    publishRunnerLink({ connected: true, label: "Grok" });
    const base = makeBoard().state;
    const board = makeBoard({
      state: {
        ...base,
        files: {
          a: { id: "a", mimeType: "image/png", dataURL: "data:image/png;base64,AAAA", created: 0 },
          b: { id: "b", mimeType: "image/svg+xml", dataURL: "data:image/svg+xml;base64,BBBB", created: 0 },
        },
        attachments: [{ name: "notes.pdf", type: "application/pdf", size: 10, lost: false }],
      } as typeof base,
    });
    render(<BoardDock board={board} studio={false} onAdvance={vi.fn()} />);
    await typeAndSend("what does this sketch need");
    await waitFor(() =>
      expect(bodies(fetchMock)).toEqual([
        { text: "what does this sketch need", images: [{ mimeType: "image/png", data: "AAAA" }] },
      ]),
    );
    await waitFor(() =>
      expect(board.setStatus).toHaveBeenCalledWith(
        "Sent to Grok with 1 picture. The reply streams in the Local agent panel. Only pictures go to the agent.",
      ),
    );
  });

  it("never starts a harness from the dock, whatever the prompt reply", async () => {
    for (const status of [202, 409, 500]) {
      const fetchMock = serveRunner(() => ({ status, error: status === 409 ? "Start a session first" : "boom" }));
      publishRunnerLink({ connected: true, label: "Grok" });
      const board = makeBoard();
      render(<BoardDock board={board} studio={false} onAdvance={vi.fn()} />);
      await typeAndSend("do the thing");
      await waitFor(() => expect(prompts(fetchMock)).toEqual(["do the thing"]));
      expect(started(fetchMock)).toBe(false);
      cleanup();
      publishRunnerLink({ connected: false, label: "" });
    }
  });
});

describe("dispatchToLocalLlm", () => {
  it("returns the runner error and never calls /runner/start when the prompt fails", async () => {
    const fetchMock = serveRunner(() => ({ status: 409, error: "Start a session first" }));
    const res = await dispatchToLocalLlm("hello");
    expect(res.ok).toBe(false);
    expect(res.message).toMatch(/Connect a harness in the Local agent panel/);
    expect(started(fetchMock)).toBe(false);
    expect((fetchMock.mock.calls as Call[]).map(([path]) => path)).toEqual(["/runner/prompt"]);
  });

  it("passes a busy error through as is", async () => {
    serveRunner(() => ({ status: 409, error: "The agent is still working. Wait for it, or stop it." }));
    expect(await dispatchToLocalLlm("hello")).toEqual({
      ok: false,
      message: "The agent is still working. Wait for it, or stop it.",
    });
  });
});

describe("agentPictures", () => {
  const file = (mimeType: string, data = "QQ==") => ({ mimeType, dataURL: `data:${mimeType};base64,${data}` });
  it("keeps png, jpeg, gif, webp up to eight and flags the rest", () => {
    const files = Object.fromEntries(
      ["png", "jpeg", "gif", "webp", "png", "png", "png", "png", "png"].map((t, i) => [`f${i}`, file(`image/${t}`)]),
    );
    const res = agentPictures({ files, attachments: [] });
    expect(res.images).toHaveLength(8);
    expect(res.skipped).toBe(true);
    expect(agentPictures({ files: { a: file("image/png") }, attachments: [] })).toEqual({
      images: [{ mimeType: "image/png", data: "QQ==" }],
      skipped: false,
    });
    expect(agentPictures({ files: { a: file("image/svg+xml") }, attachments: [] }).skipped).toBe(true);
  });
});

describe("dockRoute", () => {
  // Property: free text reaches the agent exactly when a harness is connected and no board rule claims it.
  it("property: agent only when connected, not a command, not routed, and not an explicit note", () => {
    fc.assert(
      fc.property(
        fc.string(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (text, connected, command, routed, ended) => {
          const route = dockRoute(text, { connected, command, routed, ended });
          const free = !command && !routed && text.trim() !== "" && !/^note\b/i.test(text.trim());
          const expected = free && connected ? "agent" : free && ended ? "ended" : "board";
          expect(route).toBe(expected);
        },
      ),
    );
    expect(dockRoute("note buy milk", { connected: true, command: false, routed: false })).toBe("board");
  });
});
