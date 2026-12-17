import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SectionHeaderProps {
  title: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function SectionHeader({ title, meta, action, className }: SectionHeaderProps) {
  return (
    <div data-slot="section-header" className={cn("flex min-w-0 items-baseline justify-between gap-2", className)}>
      <div className="flex min-w-0 items-baseline gap-2">
        <h2 className="min-w-0 font-heading text-2xl font-medium tracking-tight">{title}</h2>
        {meta ? <div className="text-sm text-muted-foreground">{meta}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
