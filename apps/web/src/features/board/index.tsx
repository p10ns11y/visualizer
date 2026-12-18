import { startPhase, type Flow, type Phase } from "@p10ns11y/sdk";
import { ChevronLeftIcon, PanelRightIcon, TerminalIcon } from "lucide-react";
import type { FeatureDef } from "@/shell/registry";
import { Badge, Button, Separator } from "@/ui";
import { BoardView } from "./BoardView";

export { routeOf, sheetLabel, type BoardCommand } from "./BoardBox";
export { CanvasPane } from "./CanvasPane";
export { HandoffSummary, QuestionsSidebar } from "./QuestionsSidebar";
export { RunView, frameLabels } from "./RunPreview";

const STAGE_LABEL: Record<Phase | Flow, string> = {
  empty: "Empty",
  drafting: "Drafting",
  picked: "Picked",
  refining: "Refining",
  composing: "Composing",
  reviewing: "Reviewing",
  handedOff: "Handed off",
};
const STAGE_EVENTS = new Set(["REVIEW", "HANDOFF", "EDIT", "RESET"]);
const LOG_LABEL: Record<string, string> = {
  REVIEW: "Review",
  HANDOFF: "Handoff",
  EDIT: "Edit",
  RESET: "Reset",
  ASK_HELP: "Ask",
  OPTIONS: "Options",
  DECIDE: "Decide",
  DISMISS: "Dismiss",
  ADD_TO_CANVAS: "On the board",
};
const PILL =
  "h-7 gap-1.5 rounded-full border-phase/30 bg-card/70 px-2.5 text-xs text-phase shadow-xs hover:border-phase/60 hover:bg-card hover:text-phase aria-expanded:border-phase aria-expanded:bg-phase aria-expanded:text-primary-foreground";

export const boardFeature: FeatureDef = {
  id: "board",
  order: 50,
  matches: (ctx) => !ctx.historyOn && (Boolean(ctx.state.type) || !ctx.harnessOpen),
  headerStart: (ctx) => {
    if (!ctx.state.type) return null;
    const uiState = ctx.state.flow === "composing" ? startPhase(ctx.state) : ctx.state.flow;
    const lastEvent = ctx.state.log.at(-1)?.event;
    return (
      <div className="flex min-w-0 items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Back to the start" onClick={ctx.leaveProject}>
          <ChevronLeftIcon />
        </Button>
        <div
          className="flex h-8 items-center gap-1 rounded-full border border-phase bg-phase-wash pr-0.5 pl-3 text-phase transition-colors duration-200 ease-(--ease-gem)"
          data-chrome
        >
          <span className="size-2 rounded-full bg-phase ring-4 ring-phase/20" aria-hidden="true" />
          <span className="pl-1 font-mono text-xs">{STAGE_LABEL[uiState]}</span>
          {lastEvent && !STAGE_EVENTS.has(lastEvent) ? (
            <Badge variant="secondary">{LOG_LABEL[lastEvent] ?? lastEvent}</Badge>
          ) : null}
          <Separator orientation="vertical" className="mx-1 h-4 self-center" />
          <Button
            ref={ctx.toggleRef}
            variant="ghost"
            size="sm"
            className={PILL}
            aria-label="Questions"
            aria-expanded={ctx.panel === "questions"}
            onClick={() => ctx.setPanel((o) => (o === "questions" ? "none" : "questions"))}
          >
            <PanelRightIcon />
            <span className="max-sm:hidden">Questions</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className={PILL}
            aria-label="Local agent"
            aria-expanded={ctx.panel === "agent"}
            onClick={() => ctx.setPanel((o) => (o === "agent" ? "none" : "agent"))}
          >
            <TerminalIcon />
            <span className="max-sm:hidden">Agent</span>
          </Button>
        </div>
      </div>
    );
  },
  render: (ctx) => <BoardView ctx={ctx} />,
};
