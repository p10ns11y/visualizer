import type { FeatureDef } from "@/shell/registry";
import { Button } from "@/ui";
import { HistoryView } from "./HistoryView";

export { HistoryView } from "./HistoryView";
export * from "./model";

export const historyFeature: FeatureDef = {
  id: "history",
  order: 10,
  matches: (ctx) => ctx.historyOn,
  headerEnd: (ctx) => (
    <Button ref={ctx.historyRef} variant="ghost" size="sm" className="min-h-11 min-w-11 px-3" onClick={ctx.openHistory}>
      History
    </Button>
  ),
  render: (ctx) => (
    <HistoryView
      projects={ctx.projects}
      onClose={ctx.closeHistory}
      onOpenProject={(id) => {
        const project = ctx.projects.find((p) => p.id === id);
        if (!project) return;
        ctx.closeHistory();
        ctx.openProject(project);
      }}
    />
  ),
};
