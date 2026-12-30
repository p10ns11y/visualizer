// [SPIKE][journey] The journey feature slice. It mounts beside the real board (App.tsx keeps useBoardSlice,
// the board machines, WebMCP board tools and the runner) and takes the stage while a journey is open.
import { useEffect } from "react";
import { journeyActions, journeyPath, journeyStage, journeyStatus, type JourneyActionId } from "@p10ns11y/sdk";
import { Button } from "@/ui";
import type { AppContext, FeatureDef } from "@/shell/registry";
import { registerJourneyTools } from "@/lib/webmcp-journey";
import {
  actJourney,
  connectJourney,
  journeyState,
  requestTravel,
  setJourneyView,
  startJourney,
  useJourney,
} from "./journeyClient";
import { JourneyView, PHASE_LABEL, askToApprove } from "./JourneyView";

const PILL =
  "h-8 gap-1.5 rounded-full border border-border/80 bg-card/85 px-3 text-xs text-foreground shadow-xs transition-all duration-200 ease-(--ease-gem)";

export function useJourneySlice(_board: { openAgent: () => void }) {
  const j = useJourney();

  useEffect(() => {
    connectJourney();
    return registerJourneyTools({
      read: () => {
        const snap = journeyState().snap;
        return {
          stage: journeyStage(snap),
          status: journeyStatus(snap),
          path: journeyPath(snap),
          actions: journeyActions(snap),
          journey: snap,
        };
      },
      start: async (prompt) => (await startJourney(prompt)).body,
      act: async (action, input) => {
        if (action === "finish") {
          const waiting = journeyState().snap?.approval;
          if (!waiting) return { ok: false, error: "Nothing to finish yet." };
          // Finishing is the person's call: an agent can ask, the person answers in the page.
          const yes = await askToApprove(waiting.title);
          if (!yes) return { ok: false, error: "The person said not now." };
        }
        return (await actJourney(action as JourneyActionId, input)).body;
      },
      travel: (dimension, coordinate, lens) => ({
        ok: requestTravel({ dimension, ...(coordinate ? { coordinate } : {}), ...(lens ? { lens } : {}) }),
      }),
    });
  }, []);

  const open = Boolean(j.snap || j.pending);
  const phase = j.snap?.phase ?? "idle";

  // In the journey the page header stays quiet: the journey's own status line says what is happening.
  // From the board, one pill leads back to the journey.
  const feature: FeatureDef = {
    id: "journey",
    order: 40,
    matches: () => open && j.view === "journey",
    headerEnd: () =>
      !open || j.view !== "board" ? null : (
        <Button
          variant="ghost"
          size="sm"
          data-gem="aquamarine"
          className={PILL}
          onClick={() => setJourneyView("journey")}
        >
          Back to the journey · {PHASE_LABEL[phase] ?? phase}
        </Button>
      ),
    render: (ctx: AppContext) => <JourneyView appearance={ctx.appearance} onBoard={() => setJourneyView("board")} />,
  };
  return { feature, open };
}
