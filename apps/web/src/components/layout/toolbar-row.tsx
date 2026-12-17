import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useNarrow } from "./use-narrow";

export interface ToolbarRowProps {
  start?: ReactNode;
  nav?: ReactNode;
  end?: ReactNode;
  className?: string;
}

export function ToolbarRow({ start, nav, end, className }: ToolbarRowProps) {
  const narrow = useNarrow();
  return (
    <div
      data-slot="toolbar-row"
      data-narrow={narrow ? "" : undefined}
      className={cn("flex min-h-9 min-w-0 shrink-0 items-center justify-between gap-2", className)}
    >
      <div data-slot="toolbar-start" className="flex min-w-0 items-center gap-2">
        {start}
      </div>
      {nav ? (
        <div data-slot="toolbar-nav" className="flex shrink-0 flex-nowrap items-center gap-2">
          {nav}
        </div>
      ) : null}
      <div data-slot="toolbar-end" className="flex shrink-0 items-center gap-2">
        {end}
      </div>
    </div>
  );
}
