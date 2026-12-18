import { useState, type ComponentProps, type ReactNode, type Ref } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useNarrow } from "@/lib/media";
import { cn } from "@/lib/utils";

export type SpaceToken = 1 | 2 | 3 | 4 | 5 | 6 | 8;
const GAP: Record<SpaceToken, string> = {
  1: "gap-1",
  2: "gap-2",
  3: "gap-3",
  4: "gap-4",
  5: "gap-5",
  6: "gap-6",
  8: "gap-8",
};
const ALIGN = { center: "items-center", baseline: "items-baseline", start: "items-start" } as const;

export function Stack({ gap = 3, children, className }: { gap?: SpaceToken; children: ReactNode; className?: string }) {
  return (
    <div data-slot="stack" className={cn("flex min-w-0 flex-col", GAP[gap], className)}>
      {children}
    </div>
  );
}

export function Inline({
  gap = 2,
  align = "center",
  nowrap = false,
  children,
  className,
}: {
  gap?: SpaceToken;
  align?: "center" | "baseline" | "start";
  nowrap?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div data-slot="inline" className={cn("flex min-w-0", ALIGN[align], GAP[gap], nowrap && "flex-nowrap", className)}>
      {children}
    </div>
  );
}

export function SectionHeader({
  title,
  meta,
  action,
  className,
  titleId,
  titleRef,
  titleTabIndex,
}: {
  title: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  className?: string;
  titleId?: string;
  titleRef?: Ref<HTMLHeadingElement>;
  titleTabIndex?: number;
}) {
  return (
    <div data-slot="section-header" className={cn("flex min-w-0 items-baseline justify-between gap-2", className)}>
      <div className="flex min-w-0 items-baseline gap-2">
        <h2
          id={titleId}
          ref={titleRef}
          tabIndex={titleTabIndex}
          className="min-w-0 font-heading text-2xl font-medium tracking-tight break-words outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {title}
        </h2>
        {meta ? <div className="text-sm text-muted-foreground">{meta}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function ToolbarRow({
  start,
  nav,
  end,
  className,
}: {
  start?: ReactNode;
  nav?: ReactNode;
  end?: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="toolbar-row"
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

export function FilterBar({
  activeCount,
  open,
  onOpenChange,
  contentId,
  contentLabel,
  children,
  className,
}: {
  activeCount: number;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  contentId?: string;
  contentLabel?: string;
  children: ReactNode;
  className?: string;
}) {
  const narrow = useNarrow();
  const [localOpen, setLocalOpen] = useState(false);
  const shown = open ?? localOpen;
  const setShown = onOpenChange ?? setLocalOpen;
  if (!narrow) {
    return (
      <div
        data-slot="filter-bar"
        data-state="inline"
        className={cn("flex min-w-0 flex-wrap items-center gap-2", className)}
      >
        {contentId ? (
          <section id={contentId} aria-label={contentLabel} className="contents">
            {children}
          </section>
        ) : (
          children
        )}
      </div>
    );
  }
  return (
    <div data-slot="filter-bar" data-state="disclosure" className={cn("min-w-0", className)}>
      <Collapsible open={shown} onOpenChange={setShown}>
        <CollapsibleTrigger render={<Button variant="outline" className="min-h-11 w-fit" />}>
          Filters, <Badge variant="secondary">{activeCount}</Badge>
        </CollapsibleTrigger>
        <CollapsibleContent
          id={contentId}
          aria-label={contentLabel}
          role={contentLabel ? "region" : undefined}
          className="flex min-w-0 flex-wrap items-center gap-2 pt-2"
        >
          {children}
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

export function ViewShell({
  header,
  toolbar,
  filters,
  children,
  className,
  ...props
}: Omit<ComponentProps<"main">, "children"> & {
  header?: ReactNode;
  toolbar?: ReactNode;
  filters?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main
      data-slot="view-shell"
      {...props}
      className={cn("flex h-dvh min-w-0 flex-col gap-3 overflow-hidden bg-background p-3 text-foreground", className)}
    >
      {header}
      {toolbar}
      {filters}
      <div data-slot="view-shell-content" className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
        {children}
      </div>
    </main>
  );
}
