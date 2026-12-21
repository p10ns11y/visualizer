import { dayKey } from "@p10ns11y/sdk";
import { useEffect, useRef, useState } from "react";
import type { FeatureDef } from "@/shell/registry";
import { Button } from "@/ui";
import { HistoryView } from "./HistoryView";

const isHistoryHash = () => window.location.hash.startsWith("#history");

export function useHistorySlice() {
  const [open, setOpen] = useState(isHistoryHash);
  const triggerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const sync = () => setOpen(isHistoryHash());
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const openHistory = () => {
    if (!isHistoryHash()) window.location.hash = `#history/month/${dayKey(new Date().toISOString())}`;
    setOpen(true);
  };
  const closeHistory = () => {
    window.history.pushState(null, "", `${window.location.pathname}${window.location.search}`);
    setOpen(false);
    triggerRef.current?.focus();
  };
  const feature: FeatureDef = {
    id: "history",
    order: 10,
    matches: () => open,
    headerEnd: () => (
      <Button ref={triggerRef} variant="ghost" size="sm" className="min-h-11 min-w-11 px-3" onClick={openHistory}>
        History
      </Button>
    ),
    render: (ctx) => (
      <HistoryView
        projects={ctx.projects}
        onClose={closeHistory}
        onOpenProject={(id) => {
          const p = ctx.projects.find((i) => i.id === id);
          if (!p) return;
          closeHistory();
          ctx.openProject(p);
        }}
      />
    ),
  };
  return { open, feature };
}
