import * as S from "@p10ns11y/sdk";
import { CommandIcon, XIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { setRoleOverride, useRoleOverride, type RoleOverride } from "@/lib/media";
import { Badge, Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input } from "@/ui";
import type { BoardState } from "./index";

type CommandAction = {
  id: string;
  group: string;
  label: string;
  hint?: string;
  run: () => void;
};

/**
 * Keyboard-first quick command palette (Cmd/Ctrl+K), carried from PR 259 onto the real runtime.
 * Only executes reversible navigation, panel, prediction-accept, and surface-role actions;
 * consequential operations (Hand off, Reset, Delete) remain strictly human-confirmed in context.
 */
export function BoardCommandMenu({ board }: { board: BoardState }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const roleOverride = useRoleOverride();
  const { state, commit } = board;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((cur) => !cur);
        setQuery("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const actions = useMemo<CommandAction[]>(() => {
    const list: CommandAction[] = [
      {
        id: "sheet-design",
        group: "Canvas",
        label: "Switch to Design canvas",
        run: () => {
          board.selectSheet("app");
          board.setDesignFace("design");
          commit(S.applySheet(state, "app"));
        },
      },
      {
        id: "sheet-system",
        group: "Canvas",
        label: "Switch to System diagram",
        run: () => {
          board.selectSheet("system");
          commit(S.applySheet(state, "system"));
        },
      },
      {
        id: "sheet-freehand",
        group: "Canvas",
        label: "Add freehand sketch sheet",
        run: () => {
          const next = S.applyAddSheet(state);
          board.selectSheet(next.state.activeSheet);
          commit(next);
        },
      },
      {
        id: "panel-questions",
        group: "Panels",
        label: "Open Questions drawer",
        run: () => board.openQuestions(),
      },
      {
        id: "panel-agent",
        group: "Panels",
        label: "Open Local agent drawer",
        run: () => board.openAgent(),
      },
      {
        id: "panel-workspace",
        group: "Panels",
        label: "Toggle Workspace projects",
        run: () => board.toggleRail(),
      },
      {
        id: "mode-zen",
        group: "Panels",
        label: board.zen ? "Exit Zen mode" : "Enter Zen mode",
        run: () => (board.zen ? board.exitZen() : board.enterZen()),
      },
      {
        id: "dim-lens",
        group: "Dimensions",
        label:
          board.dimensionLens === "skeletal" ? "Switch to Solid (solidus) view" : "Switch to Skeletal (vacuus) view",
        run: () => board.toggleDimensionLens(),
      },
      {
        id: "dim-past",
        group: "Dimensions",
        label: "Travel to Past decisions",
        run: () => board.moveDimension("time", "past"),
      },
      {
        id: "dim-present",
        group: "Dimensions",
        label: "Travel to Live Present",
        run: () => board.moveDimension("time", "present"),
      },
      {
        id: "dim-future",
        group: "Dimensions",
        label: "Travel to Future & approvals",
        run: () => board.moveDimension("time", "future"),
      },
      {
        id: "dim-unknowns",
        group: "Dimensions",
        label: "Surface unknowns lens",
        run: () => {
          board.toggleDimensionUnknowns();
          board.setDimensionLens("skeletal");
        },
      },
    ];

    if (board.previewPath) {
      list.splice(1, 0, {
        id: "sheet-preview",
        group: "Canvas",
        label: "Switch to Live Preview",
        run: () => {
          board.selectSheet("app");
          commit(S.applySheet(state, "app"));
          board.setDesignFace("preview");
        },
      });
    }

    const plan = S.predictBoardAnswers(state);
    if (state.flow === "composing" && plan.prefilledCount > 0) {
      list.push({
        id: "flow-accept-predicted",
        group: "Flow",
        label: `Accept ${plan.prefilledCount} predicted answers`,
        hint: plan.unknownCards.length > 0 ? `${plan.unknownCards.length} unknown left` : "Ready for review",
        run: () => {
          const applied = S.applyHighConfidencePredictions(state, plan);
          if (applied.applied.length > 0) commit({ state: applied.state });
        },
      });
    }
    if (state.flow === "composing" && state.type) {
      list.push({
        id: "flow-review",
        group: "Flow",
        label: "Move to Review",
        run: () => commit(S.applyFlow(state, "REVIEW")),
      });
    }
    if (state.flow !== "composing") {
      list.push({
        id: "flow-edit",
        group: "Flow",
        label: "Back to Editing",
        run: () => commit(S.applyFlow(state, "EDIT")),
      });
    }

    const roles: readonly { id: RoleOverride; label: string }[] = [
      { id: "auto", label: "Surface role: Auto (viewport)" },
      { id: "desktop", label: "Surface role: Desktop deep work" },
      { id: "tablet", label: "Surface role: Tablet pen-first" },
      { id: "mobile", label: "Surface role: Mobile companion" },
    ];
    for (const r of roles) {
      list.push({
        id: `role-${r.id}`,
        group: "Viewport role",
        label: r.label,
        hint: roleOverride === r.id ? "Active" : undefined,
        run: () => setRoleOverride(r.id),
      });
    }

    return list;
  }, [board, commit, roleOverride, state]);

  const trimmed = query.trim().toLowerCase();
  const filtered = trimmed
    ? actions.filter((a) => a.label.toLowerCase().includes(trimmed) || a.group.toLowerCase().includes(trimmed))
    : actions;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent aria-label="Command palette" data-slot="command-palette" className="max-w-lg gap-3 p-4">
        <DialogHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
          <div className="flex items-center gap-2">
            <CommandIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            <DialogTitle className="type-display text-base">Quick commands</DialogTitle>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5 rounded-lg px-2 text-xs text-muted-foreground hover:text-foreground"
            aria-label="Esc, close commands"
            onClick={() => setOpen(false)}
          >
            <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono text-foreground">
              Esc
            </kbd>
            <XIcon className="size-3.5" aria-hidden="true" />
          </Button>
        </DialogHeader>
        <DialogDescription className="sr-only">
          Filter and run reversible canvas, drawer, prediction, and viewport role commands.
        </DialogDescription>
        <Input
          aria-label="Filter commands"
          placeholder="Jump to canvas, drawer, prediction, or viewport role…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="grid max-h-64 gap-1 overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="px-2 py-4 text-center text-xs text-muted-foreground">No matching commands.</p>
          ) : (
            filtered.map((action) => (
              <Button
                key={action.id}
                type="button"
                variant="ghost"
                size="sm"
                className="h-9 justify-between px-2.5 text-left text-xs font-normal"
                onClick={() => {
                  action.run();
                  setOpen(false);
                }}
              >
                <span className="truncate font-medium text-foreground">{action.label}</span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {action.hint ? (
                    <Badge variant="secondary" className="text-micro h-4 px-1.5 font-mono">
                      {action.hint}
                    </Badge>
                  ) : null}
                  <span className="font-mono text-xs text-muted-foreground">{action.group}</span>
                </span>
              </Button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
