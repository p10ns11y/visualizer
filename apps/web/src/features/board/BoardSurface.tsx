import { lazy, Suspense, useEffect } from "react";
import { useStartScreenFlow } from "@/flows/useStartScreenFlow";
import type { AppContext } from "@/shell/registry";
import { DesktopStartScreen, MobileStartScreen } from "@/surfaces";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/ui";
import type { BoardState } from "./index";

const loadBoardView = () => import("./BoardView").then((mod) => ({ default: mod.BoardView }));
const BoardView = lazy(loadBoardView);

let boardViewWarmed = false;

/** Warm the lazy BoardView chunk during browser idle time so Start -> Workspace paints without a fallback flash. */
function warmBoardViewOnIdle(): () => void {
  if (boardViewWarmed || typeof window === "undefined") return () => {};
  const run = () => {
    if (boardViewWarmed) return;
    boardViewWarmed = true;
    void loadBoardView();
  };
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: 1200 });
    return () => window.cancelIdleCallback(id);
  }
  const timer = window.setTimeout(run, 350);
  return () => window.clearTimeout(timer);
}

export function BoardSurface(p: {
  board: BoardState;
  shell: Pick<AppContext, "role" | "appearance" | "openHarness" | "renderAgent">;
}) {
  const startFlow = useStartScreenFlow(p.board, p.shell.role);
  const onStart = !p.board.state.type;
  useEffect(() => (onStart ? warmBoardViewOnIdle() : undefined), [onStart]);
  if (onStart) {
    return startFlow.capabilities.profile === "mobile" ? (
      <MobileStartScreen board={p.board} flow={startFlow} />
    ) : (
      <DesktopStartScreen board={p.board} flow={startFlow} />
    );
  }
  return (
    <Suspense
      fallback={
        <div data-slot="primary-content" className="flex min-h-0 flex-1 items-center justify-center">
          <Empty>
            <EmptyHeader>
              <EmptyTitle className="type-display">Opening the board</EmptyTitle>
              <EmptyDescription>The canvas loads with this workspace.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      }
    >
      <BoardView board={p.board} shell={p.shell} />
    </Suspense>
  );
}
