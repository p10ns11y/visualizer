import { lazy, Suspense } from "react";
import { useStartScreenFlow } from "@/flows/useStartScreenFlow";
import type { AppContext } from "@/shell/registry";
import { DesktopStartScreen, MobileStartScreen } from "@/surfaces";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/ui";
import type { BoardState } from "./index";

const BoardView = lazy(() => import("./BoardView").then((mod) => ({ default: mod.BoardView })));

export function BoardSurface(p: {
  board: BoardState;
  shell: Pick<AppContext, "role" | "appearance" | "openHarness" | "renderAgent">;
}) {
  const startFlow = useStartScreenFlow(p.board, p.shell.role);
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
