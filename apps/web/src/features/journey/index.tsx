// [SPIKE][journey] The journey feature slice. It mounts beside the real board (App.tsx keeps useBoardSlice,
// the board machines, WebMCP board tools and the runner) and takes the stage while a journey is open.
import { useEffect } from "react";
import { Button, StatusPill } from "@/ui";
import type { AppContext, FeatureDef } from "@/shell/registry";
import { registerJourneyTools } from "@/lib/webmcp-journey";
import {
  answerJourney,
  approveJourney,
  connectJourney,
  designJourney,
  journeyState,
  requestTravel,
  setJourneyView,
  startJourney,
  useJourney,
} from "./journeyClient";
import { JourneyView, PHASE_LABEL, askToApprove } from "./JourneyView";

const PILL =
  "h-8 gap-1.5 rounded-full border border-border/80 bg-card/85 px-3 text-xs text-foreground shadow-xs transition-all duration-200 ease-(--ease-gem)";

export function useJourneySlice(board: { openAgent: () => void }) {
  const j = useJourney();

  useEffect(() => {
    connectJourney();
    return registerJourneyTools({
      read: () => journeyState().snap,
      start: async (prompt) => (await startJourney(prompt)).body,
      answer: async (id, value) => (await answerJourney(id, value)).body,
      design: async (id) => (await designJourney(id)).body,
      travel: (dimension, coordinate, lens) => ({
        ok: requestTravel({ dimension, ...(coordinate ? { coordinate } : {}), ...(lens ? { lens } : {}) }),
      }),
      approve: async (requestId) => {
        const waiting = journeyState().snap?.approval;
        if (!waiting || waiting.requestId !== requestId)
          return { ok: false, error: "Nothing with that id is waiting." };
        const yes = await askToApprove(waiting.title);
        if (!yes) return { ok: false, error: "The person declined." };
        return (await approveJourney(requestId, true)).body;
      },
    });
  }, []);

  const open = Boolean(j.snap || j.pending);
  const phase = j.snap?.phase ?? "idle";

  const feature: FeatureDef = {
    id: "journey",
    order: 40,
    matches: () => open && j.view === "journey",
    headerStart: () => (
      <StatusPill gem={phase === "shipped" ? "emerald" : phase === "failed" ? "garnet" : "aquamarine"} dot>
        {PHASE_LABEL[phase] ?? phase}
      </StatusPill>
    ),
    headerCenter: () => (
      <Button variant="ghost" size="sm" className={PILL} onClick={() => setJourneyView("board")}>
        Board
      </Button>
    ),
    headerEnd: () =>
      !open ? null : j.view === "board" ? (
        <Button
          variant="ghost"
          size="sm"
          data-gem="aquamarine"
          className={PILL}
          onClick={() => setJourneyView("journey")}
        >
          Journey · {PHASE_LABEL[phase] ?? phase}
        </Button>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          data-gem="amethyst"
          className={PILL}
          aria-label="Connect an SI agent"
          title="Connect Grok, Claude or Gemini over ACP; each step then briefs it."
          onClick={() => {
            setJourneyView("board");
            requestAnimationFrame(() => board.openAgent());
          }}
        >
          Agent
        </Button>
      ),
    render: (ctx: AppContext) => <JourneyView appearance={ctx.appearance} onBoard={() => setJourneyView("board")} />,
  };
  return { feature, open };
}
