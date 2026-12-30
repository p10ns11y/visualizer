import type { Flow, Phase } from "@p10ns11y/sdk";
import type { ReactNode } from "react";

type P = {
  phase: Phase;
  flow: Flow;
  uiState: Phase | Flow;
  headerStart?: ReactNode;
  headerCenter?: ReactNode;
  headerEnd?: ReactNode;
  children: ReactNode;
};

export const AppShell = (p: P) => {
  const bar = (
    <header className="shell-header grid min-h-9 shrink-0 items-center gap-2">
      <div className="flex min-w-0 items-center justify-start gap-2">{p.headerStart}</div>
      <div className="flex shrink-0 items-center justify-center">{p.headerCenter}</div>
      <div className="flex shrink-0 items-center justify-end gap-1">{p.headerEnd}</div>
    </header>
  );

  return (
    <div
      className="flex h-dvh flex-col gap-3 overflow-hidden bg-background p-3 text-foreground"
      data-lcv-machine="board"
      data-lcv-ui-state={p.uiState}
      data-lcv-states="empty drafting picked refining reviewing handedOff"
      data-phase={p.phase}
      data-flow={p.flow}
    >
      {/* [SPIKE] The bar keeps one place in every phase. It used to jump from top to bottom on the first typed
          character, which moved the whole start screen (layout shift). */}
      {p.children}
      {bar}
    </div>
  );
};
