import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { useNarrow } from "./use-narrow";

export interface FilterBarProps {
  activeCount: number;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
  className?: string;
}

export function FilterBar({ activeCount, open, onOpenChange, children, className }: FilterBarProps) {
  const narrow = useNarrow();
  const [localOpen, setLocalOpen] = useState(false);
  const shown = open ?? localOpen;

  function setShown(next: boolean) {
    if (onOpenChange) onOpenChange(next);
    else setLocalOpen(next);
  }

  if (!narrow) {
    return (
      <div data-slot="filter-bar" data-state="inline" className={cn("flex min-w-0 flex-wrap items-center gap-2", className)}>
        {children}
      </div>
    );
  }

  return (
    <div data-slot="filter-bar" data-state="disclosure" className={cn("min-w-0", className)}>
      <Collapsible open={shown} onOpenChange={setShown}>
        <CollapsibleTrigger render={<Button variant="outline" className="min-h-11 w-fit" />}>{`Filters, ${activeCount}`}</CollapsibleTrigger>
        <CollapsibleContent className="flex min-w-0 flex-wrap items-center gap-2 pt-2">{children}</CollapsibleContent>
      </Collapsible>
    </div>
  );
}
