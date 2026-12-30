import { applyPick, applyPrompt, emptySnapshot } from "@p10ns11y/sdk";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";
import { BoardDock } from "./features/board/BoardDock";
import { QuestionsSidebar } from "./features/board/QuestionsSidebar";
import { makeBoard } from "./features/board/test-board";
import { OverlayHost } from "./ui";

describe("non-blocking flow & stability properties (bugs as properties)", () => {
  it("property: updating board state/status while agentAsk is pending never re-spawns confirm dialogs and marks shell inert", async () => {
    const user = userEvent.setup();
    const answer = vi.fn();
    const ask = { sentence: "A browser agent asks to: Hand off the reviewed spec.", answer };
    const baseBoard = makeBoard({
      state: { ...emptySnapshot(), type: "webApp", flow: "reviewing" },
      agentAsk: ask,
      status: "Waiting for confirmation",
    });

    const view = render(
      <>
        <div data-lcv-machine="board">
          <BoardDock board={baseBoard} studio={false} onAdvance={vi.fn()} />
        </div>
        <OverlayHost />
      </>,
    );

    await waitFor(() => expect(screen.getAllByRole("alertdialog", { hidden: true })).toHaveLength(1));
    const shell = document.querySelector('[data-lcv-machine="board"]');
    expect(shell?.hasAttribute("inert")).toBe(true);
    expect(shell?.getAttribute("aria-hidden")).toBe("true");

    // Simulate repeated state & status updates while the confirm is still open (the main-stress bug).
    for (let i = 1; i <= 5; i += 1) {
      view.rerender(
        <>
          <div data-lcv-machine="board">
            <BoardDock
              board={{
                ...baseBoard,
                state: { ...baseBoard.state, revision: i },
                status: `Status tick ${i}`,
                agentAsk: ask,
              }}
              studio={false}
              onAdvance={vi.fn()}
            />
          </div>
          <OverlayHost />
        </>,
      );
    }

    // Still exactly one confirm dialog, never duplicated or auto-approved.
    expect(screen.getAllByRole("alertdialog", { hidden: true })).toHaveLength(1);
    expect(answer).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "No", hidden: true }));
    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer).toHaveBeenCalledWith(false);
    view.unmount();

    await waitFor(() => {
      expect(document.querySelector('[data-lcv-machine="board"]')?.hasAttribute("inert")).toBeFalsy();
    });
  });

  it("property: active BoardDock reserves fixed dock-status height across empty, status, and undo states (zero CLS)", () => {
    const empty = makeBoard({ status: "", undo: null });
    const view = render(<BoardDock board={empty} studio={false} onAdvance={vi.fn()} />);
    const statusBar = document.querySelector('[data-slot="dock-status"]');
    expect(statusBar).toBeTruthy();
    expect(statusBar?.className).toContain("h-5");
    expect(statusBar?.className).not.toContain("empty:hidden");

    view.rerender(
      <BoardDock
        board={makeBoard({ status: "Browser agent: Reviewing.", undo: emptySnapshot() })}
        studio={false}
        onAdvance={vi.fn()}
      />,
    );
    expect(document.querySelector('[data-slot="dock-status"]')?.className).toContain("h-5");
    expect(screen.getByText("Browser agent: Reviewing.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
  });

  it("property: QuestionsSidebar prefills inferable answers at 0 ms, accepts them in one click, keeps real unknowns open, and supports direct override", async () => {
    const user = userEvent.setup();
    let current = applyPick(applyPrompt(emptySnapshot(), "a bakery order web app").state, "webApp", "human").state;
    const commit = vi.fn((next: { state: typeof current }) => {
      current = next.state;
    });

    const view = render(
      <QuestionsSidebar state={current} commit={commit} onClear={vi.fn()} onCopy={vi.fn()} onDownload={vi.fn()} />,
    );

    // Prefill summary appears immediately with 3 prefilled answers and 1 real unknown (auth).
    expect(screen.getByText(/3 prefilled/)).toBeTruthy();
    expect(screen.getByText(/1 real unknown/)).toBeTruthy();

    // Direct override on one question works in one click.
    await user.click(screen.getByRole("radio", { name: "A team" }));
    expect(current.answers.who?.choice).toBe("team");

    view.rerender(
      <QuestionsSidebar state={current} commit={commit} onClear={vi.fn()} onCopy={vi.fn()} onDownload={vi.fn()} />,
    );

    // One-click "Accept predicted" settles remaining high-confidence predictions without overwriting "team" or settling real unknown "auth".
    await user.click(screen.getByRole("button", { name: /Accept predicted/ }));
    expect(current.answers.who?.choice).toBe("team");
    expect(current.answers.hold?.choice).toBe("records");
    expect(current.answers.reach?.choice).toBe("page");
    expect(current.decisions).toEqual([]);
  });
});
