import { lazy, Suspense, useEffect } from "react";
import { useStartScreenFlow } from "@/flows/useStartScreenFlow";
import type { AppContext } from "@/shell/registry";
import { DesktopStartScreen, MobileStartScreen } from "@/surfaces";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/ui";
import type { BoardState } from "./index";

const loadBoardView = () => import("./BoardView");
const BoardView = lazy(() => loadBoardView().then((mod) => ({ default: mod.BoardView })));

/**
 * [SPIKE] Warm the board chunk while the person is still on the start screen: at once when they start typing,
 * otherwise when the browser is idle. The prompt → board step then never waits on a network fetch.
 */
function useWarmBoard(onStart: boolean, typing: boolean) {
  useEffect(() => {
    if (!onStart) return undefined;
    const warm = () => void loadBoardView().catch(() => undefined);
    if (typing) {
      warm();
      return undefined;
    }
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(warm, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(warm, 1500);
    return () => window.clearTimeout(id);
  }, [onStart, typing]);
}

export function BoardSurface(p: {
  board: BoardState;
  shell: Pick<AppContext, "role" | "appearance" | "openHarness" | "renderAgent">;
}) {
  const startFlow = useStartScreenFlow(p.board, p.shell.role);
  useWarmBoard(!p.board.state.type, Boolean(p.board.state.text.trim()));
  if (!p.board.state.type) {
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
