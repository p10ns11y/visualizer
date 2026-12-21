import * as S from "@p10ns11y/sdk";
import type { BoardState } from "@/features/board";
import * as C from "@/features/board/catalog";
import { GemDust } from "@/features/board/Showcase";
import type { StartScreenFlow } from "@/flows/useStartScreenFlow";
import { ago } from "@/lib/storage";
import * as UI from "@/ui";

export function MobileStartScreen({ flow }: { board: BoardState; flow: StartScreenFlow }) {
  const latest = flow.latestSession;
  const gem = latest ? (C.TYPE_GEM[latest.type as S.AppType] ?? "pearl") : "pearl";
  const typeLabel = latest ? (S.TYPE_LABEL[latest.type as S.AppType] ?? latest.type) : "";

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      data-surface-profile="mobile"
      data-can-enter-workspace="false"
      data-can-start-new-session="false"
    >
      <main className="studio-start @container relative -mx-3 flex min-h-0 flex-1 flex-col items-center overflow-x-hidden overflow-y-auto px-3">
        <GemDust />
        <div className="studio-center relative z-10 flex w-full max-w-md flex-col items-center gap-4">
          <div className="grid gap-1 text-center">
            <h1 className="text-2xl tracking-tight text-balance">Current session</h1>
            <p className="text-sm text-muted-foreground">Pick up the latest session right where you left off.</p>
          </div>
          <div data-slot="primary-content" className="flex w-full flex-col gap-3">
            {latest ? (
              <UI.Card data-gem={gem} className="w-full border-border bg-card">
                <UI.CardHeader className="gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <UI.Badge variant="secondary" className="bg-gem-wash text-gem">
                      {typeLabel}
                    </UI.Badge>
                    <span className="font-mono text-xs text-muted-foreground">
                      {latest.done ? "Done" : "In progress"} · {ago(latest.updatedAt, Date.now())}
                    </span>
                  </div>
                  <UI.CardTitle className="font-heading text-lg leading-snug">{latest.title}</UI.CardTitle>
                  <UI.CardDescription>
                    Full canvas editing opens on desktop. Mobile stays focused on your single latest session.
                  </UI.CardDescription>
                </UI.CardHeader>
              </UI.Card>
            ) : (
              <UI.Empty className="w-full rounded-xl border border-border bg-card">
                <UI.EmptyHeader>
                  <UI.EmptyTitle>No active session yet</UI.EmptyTitle>
                  <UI.EmptyDescription>
                    Start a session on desktop and your latest session will appear here.
                  </UI.EmptyDescription>
                </UI.EmptyHeader>
              </UI.Empty>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
