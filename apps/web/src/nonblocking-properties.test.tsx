import { applyPick, applyPrompt, emptySnapshot } from "@p10ns11y/sdk";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { BoardCommandMenu } from "./features/board/BoardCommandMenu";
import { BoardDock } from "./features/board/BoardDock";
import { BoardView } from "./features/board/BoardView";
import { QuestionsSidebar } from "./features/board/QuestionsSidebar";
import { makeBoard } from "./features/board/test-board";
import { getRoleOverride, setRoleOverride, useDeviceRole } from "./lib/media";
import { OverlayHost } from "./ui";

vi.mock("./features/board/CanvasPane", () => ({ CanvasPane: () => <div data-testid="canvas" /> }));

afterEach(() => {
  setRoleOverride("auto");
});

describe("non-blocking flow & stability properties (bugs as properties)", () => {
  it("property: StrictMode double-effect and board state/status updates while agentAsk is pending keep exactly one visible confirm dialog without hiding shell accessibility", async () => {
    const user = userEvent.setup();
    const answer = vi.fn();
    const ask = { sentence: "A browser agent asks to: Hand off the reviewed spec.", answer };
    const baseBoard = makeBoard({
      state: { ...emptySnapshot(), type: "webApp", flow: "reviewing" },
      agentAsk: ask,
      status: "Waiting for confirmation",
    });

    const view = render(
      <StrictMode>
        <div data-lcv-machine="board">
          <BoardDock board={baseBoard} studio={false} onAdvance={vi.fn()} />
        </div>
        <OverlayHost />
      </StrictMode>,
    );

    await waitFor(() => expect(screen.getAllByRole("alertdialog", { hidden: true })).toHaveLength(1));
    const shell = document.querySelector<HTMLElement>('[data-lcv-machine="board"]');
    expect(shell?.dataset.confirmOpen).toBe("true");
    // Background shell stays in the accessibility tree (no inert/aria-hidden hiding background checks like preflight.spec.ts).
    expect(shell?.hasAttribute("inert")).toBe(false);
    expect(shell?.hasAttribute("aria-hidden")).toBe(false);

    // Simulate repeated state & status updates while the confirm is still open (the main-stress bug).
    for (let i = 1; i <= 5; i += 1) {
      view.rerender(
        <StrictMode>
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
        </StrictMode>,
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
      expect(document.querySelector<HTMLElement>('[data-lcv-machine="board"]')?.dataset.confirmOpen).toBeUndefined();
    });
  });

  it("property: dock action chips wrap cleanly without horizontal clipping (no overflow-x-auto or flex-nowrap)", () => {
    render(<BoardDock board={makeBoard()} studio={false} onAdvance={vi.fn()} />);
    const fieldset = screen.getByRole("group", { name: "Suggestions" });
    expect(fieldset.className).toContain("flex-wrap");
    expect(fieldset.className).not.toContain("flex-nowrap");
    expect(fieldset.className).not.toContain("overflow-x-auto");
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

  it("property: progressive reveal shows real unknown and active question expanded, collapsing remaining inferable questions until Override is clicked", async () => {
    const user = userEvent.setup();
    const current = applyPick(applyPrompt(emptySnapshot(), "a bakery order web app").state, "webApp", "human").state;
    render(
      <QuestionsSidebar state={current} commit={vi.fn()} onClear={vi.fn()} onCopy={vi.fn()} onDownload={vi.fn()} />,
    );

    // Real unknown (auth) and active question (who) are immediately expanded; hold & reach stay collapsed.
    expect(document.querySelector('[data-gap-id="auth"]')?.getAttribute("data-reveal")).toBe("unknown");
    expect(document.querySelector('[data-question-id="who"]')?.getAttribute("data-reveal")).toBe("active");
    expect(document.querySelector('[data-question-id="hold"]')?.getAttribute("data-reveal")).toBe("collapsed");
    expect(document.querySelector('[data-question-id="reach"]')?.getAttribute("data-reveal")).toBe("collapsed");
    expect(screen.queryByRole("radio", { name: "Records" })).toBeNull();

    // Clicking Override progressively reveals that question's choices on demand.
    await user.click(screen.getByRole("button", { name: "Override What will it hold?" }));
    expect(document.querySelector('[data-question-id="hold"]')?.getAttribute("data-reveal")).toBe("expanded");
    expect(screen.getByRole("radio", { name: "Records" })).toBeTruthy();
  });

  it("property: per-viewport role switch updates document dataset and adapts BoardView across desktop, tablet, and mobile roles", () => {
    function RoleHarness() {
      const role = useDeviceRole();
      return (
        <BoardView
          board={makeBoard({
            state: applyPick(applyPrompt(emptySnapshot(), "a bakery order web app").state, "webApp", "human").state,
          })}
          shell={{ role, appearance: "light", openHarness: vi.fn(), renderAgent: () => <div data-testid="agent" /> }}
        />
      );
    }

    render(<RoleHarness />);
    expect(getRoleOverride()).toBe("auto");

    act(() => setRoleOverride("tablet"));
    expect(document.documentElement.dataset.role).toBe("tablet");
    expect(document.querySelector('[data-role-bar="tablet"]')).toBeTruthy();

    act(() => setRoleOverride("mobile"));
    expect(document.documentElement.dataset.role).toBe("mobile");
    expect(document.querySelector('[data-surface-profile="mobile-companion"]')).toBeTruthy();

    act(() => setRoleOverride("desktop"));
    expect(document.documentElement.dataset.role).toBe("desktop");
    expect(document.querySelector('[data-role-surface="desktop"]')).toBeTruthy();
    expect(document.querySelector('[data-role-bar="tablet"]')).toBeNull();

    act(() => setRoleOverride("auto"));
    expect(document.documentElement.dataset.roleOverride).toBeUndefined();
  });

  it("property: Cmd/Ctrl+K command menu runs reversible actions and never exposes unconfirmed consequential handoff/reset", async () => {
    const user = userEvent.setup();
    const openAgent = vi.fn();
    const board = makeBoard({
      state: applyPick(applyPrompt(emptySnapshot(), "a bakery order web app").state, "webApp", "human").state,
      openAgent,
    });

    render(<BoardCommandMenu board={board} />);
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    const filter = await screen.findByRole("textbox", { name: "Filter commands", hidden: true });
    expect(filter).toBeTruthy();
    // Consequential ops are intentionally absent from the quick command menu.
    expect(screen.queryByRole("button", { name: /Hand off/i, hidden: true })).toBeNull();
    expect(screen.queryByRole("button", { name: /Start over/i, hidden: true })).toBeNull();

    await user.type(filter, "Local agent");
    await user.click(screen.getByRole("button", { name: /Open Local agent drawer/i, hidden: true }));
    expect(openAgent).toHaveBeenCalledTimes(1);
  });
});
