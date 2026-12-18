import type { Flow, Phase } from "@p10ns11y/sdk";
import type { ReactNode } from "react";

export function AppShell({
  phase,
  flow,
  uiState,
  headerStart,
  headerEnd,
  children,
}: {
  phase: Phase;
  flow: Flow;
  uiState: Phase | Flow;
  headerStart?: ReactNode;
  headerEnd?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className="flex h-dvh flex-col gap-3 overflow-hidden bg-background p-3 text-foreground"
      data-lcv-machine="board"
      data-lcv-ui-state={uiState}
      data-lcv-states="empty drafting picked refining reviewing handedOff"
      data-phase={phase}
      data-flow={flow}
    >
      <header className="flex min-h-9 shrink-0 items-center justify-between gap-2">
        {headerStart ?? <span />}
        <div className="flex shrink-0 items-center gap-1">{headerEnd}</div>
      </header>
      {children}
    </div>
  );
}
