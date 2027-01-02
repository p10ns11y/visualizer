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
  const start = p.phase === "empty";

  return (
    <div
      className={`shell-frame bg-background text-foreground ${start ? "shell-frame-start" : "shell-frame-board"}`}
      data-lcv-machine="board"
      data-lcv-ui-state={p.uiState}
      data-lcv-states="empty drafting picked refining reviewing handedOff"
      data-phase={p.phase}
      data-flow={p.flow}
    >
      {start ? bar : null}
      <div className="shell-body flex min-h-0 min-w-0 flex-col overflow-hidden">{p.children}</div>
      {start ? null : bar}
    </div>
  );
};
