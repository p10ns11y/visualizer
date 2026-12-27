import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { decisionSurfaceOf } from "@/lib/layer-router";
import { BoardDock, allowRouteText } from "./BoardDock";
import { makeBoard } from "./test-board";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("BoardDock Allow", () => {
  it("routes pending decision text when the draft is empty, and asks for a prompt when nothing is pending", async () => {
    expect(allowRouteText("", "rename header", undefined)).toBe("rename header");
    expect(allowRouteText("  ", "", undefined)).toBe("");
    const surface = decisionSurfaceOf("reset branch", {
      verdict: "ask",
      lane: "human",
      reason: "Needs confirmation.",
    });
    if (!surface) throw new Error("decision surface missing");
    expect(allowRouteText("", "", surface)).toBe("reset branch");

    const capture: { current?: { onresult: ((event: unknown) => void) | null } } = {};
    vi.stubGlobal(
      "SpeechRecognition",
      class {
        continuous = false;
        interimResults = false;
        lang = "";
        onresult: ((event: unknown) => void) | null = null;
        onerror = null;
        start() {
          capture.current = this;
        }
        stop() {}
      },
    );
    const fetchMock = vi.fn(async (..._args: unknown[]) => {
      if (_args[0] === "/runner/decide") {
        return {
          ok: true,
          json: async () => ({
            decision: { verdict: "ask", lane: "human", reason: "Needs confirmation." },
          }),
        };
      }
      return { ok: true, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    localStorage.setItem(
      "visualizer.voice.v1",
      JSON.stringify({ engine: "web-speech", routeLayer: "decision", ttsEnabled: false }),
    );
    const user = userEvent.setup();
    const board = makeBoard();
    render(<BoardDock board={board} studio={false} onAdvance={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Talk" }));
    await user.click(await screen.findByRole("button", { name: "Allow listening" }));
    await waitFor(() => expect(capture.current).toBeTruthy());
    await user.click(screen.getByRole("button", { name: "Expand voice transcript" }));
    act(() => {
      capture.current?.onresult?.({
        resultIndex: 0,
        results: [{ isFinal: true, 0: { transcript: "reset branch" } }],
      });
    });
    await user.click(await screen.findByRole("button", { name: /Send to Decide/ }));
    await screen.findByRole("button", { name: /Allow:/ });
    expect((screen.getByRole("textbox", { name: "Tell the board" }) as HTMLElement).textContent ?? "").toBe("");
    await user.click(screen.getByRole("button", { name: /Allow:/ }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          (call) =>
            call[0] === "/runner/prompt" &&
            String((call[1] as { body?: string } | undefined)?.body).includes("reset branch"),
        ),
      ).toBe(true),
    );
  });

  it("keeps the decision surface and shows feedback when Allow has no prompt", async () => {
    expect(allowRouteText("", "", undefined)).toBe("");
    const surface = decisionSurfaceOf("", {
      verdict: "ask",
      lane: "human",
      reason: "Needs confirmation.",
    });
    if (!surface) throw new Error("decision surface missing");
    expect(allowRouteText("", "", surface)).toBe("");

    const fetchMock = vi.fn(async (..._args: unknown[]) => ({ ok: true, json: async () => ({}) }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(
      <BoardDock board={makeBoard()} studio={false} onAdvance={vi.fn()} seedDecision={{ surface, pending: "" }} />,
    );
    await user.click(await screen.findByRole("button", { name: /Allow:/ }));
    expect(await screen.findByText("Nothing to send. Write or speak a prompt, then Allow.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Allow:/ })).toBeTruthy();
    expect(fetchMock.mock.calls.some((call) => call[0] === "/runner/prompt")).toBe(false);
  });
});
