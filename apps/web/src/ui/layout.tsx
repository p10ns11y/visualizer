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
const GRID_COLS = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
} as const;
export type GridColumns = keyof typeof GRID_COLS;

export const Stack = (p: { gap?: SpaceToken; children: ReactNode; className?: string }) => (
  <div data-slot="stack" className={cn("flex min-w-0 flex-col", GAP[p.gap ?? 3], p.className)}>
    {p.children}
  </div>
);

export const Grid = (p: { columns?: GridColumns; gap?: SpaceToken; children: ReactNode; className?: string }) => (
  <div data-slot="grid" className={cn("grid min-w-0", GRID_COLS[p.columns ?? 2], GAP[p.gap ?? 3], p.className)}>
    {p.children}
  </div>
);

export const Inline = (p: {
  gap?: SpaceToken;
  align?: keyof typeof ALIGN;
  nowrap?: boolean;
  children: ReactNode;
  className?: string;
}) => (
  <div
    data-slot="inline"
    className={cn("flex min-w-0", ALIGN[p.align ?? "center"], GAP[p.gap ?? 2], p.nowrap && "flex-nowrap", p.className)}
  >
    {p.children}
  </div>
);

export const SectionHeader = (p: {
  title: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  className?: string;
  titleId?: string;
  titleRef?: Ref<HTMLHeadingElement>;
  titleTabIndex?: number;
}) => (
  <div data-slot="section-header" className={cn("flex min-w-0 items-baseline justify-between gap-2", p.className)}>
    <div className="flex min-w-0 items-baseline gap-2">
      <h2
        id={p.titleId}
        ref={p.titleRef}
        tabIndex={p.titleTabIndex}
        className="min-w-0 font-heading text-2xl font-medium tracking-tight break-words outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {p.title}
      </h2>
      {p.meta ? <div className="text-sm text-muted-foreground">{p.meta}</div> : null}
    </div>
    {p.action ? <div className="shrink-0">{p.action}</div> : null}
  </div>
);

export const ToolbarRow = (p: { start?: ReactNode; nav?: ReactNode; end?: ReactNode; className?: string }) => (
  <div
    data-slot="toolbar-row"
    className={cn("flex min-h-9 min-w-0 shrink-0 items-center justify-between gap-2", p.className)}
  >
    <div data-slot="toolbar-start" className="flex min-w-0 items-center gap-2">
      {p.start}
    </div>
    {p.nav ? (
      <div data-slot="toolbar-nav" className="flex shrink-0 flex-nowrap items-center gap-2">
        {p.nav}
      </div>
    ) : null}
    {p.end ? (
      <div data-slot="toolbar-end" className="flex shrink-0 items-center gap-2">
        {p.end}
      </div>
    ) : null}
  </div>
);

export function FilterBar(p: {
  activeCount: number;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  contentId?: string;
  contentLabel?: string;
  children: ReactNode;
  className?: string;
}) {
  const narrow = useNarrow();
  const [local, setLocal] = useState(false);
  if (!narrow) {
    return (
      <div
        data-slot="filter-bar"
        data-state="inline"
        className={cn("flex min-w-0 flex-wrap items-center gap-2", p.className)}
      >
        {p.contentId ? (
          <section id={p.contentId} aria-label={p.contentLabel} className="contents">
            {p.children}
          </section>
        ) : (
          p.children
        )}
      </div>
    );
  }
  return (
    <div data-slot="filter-bar" data-state="disclosure" className={cn("min-w-0", p.className)}>
      <Collapsible open={p.open ?? local} onOpenChange={p.onOpenChange ?? setLocal}>
        <CollapsibleTrigger render={<Button variant="outline" className="min-h-11 w-fit" />}>
          Filters, <Badge variant="secondary">{p.activeCount}</Badge>
        </CollapsibleTrigger>
        <CollapsibleContent
          id={p.contentId}
          aria-label={p.contentLabel}
          role={p.contentLabel ? "region" : undefined}
          className="flex min-w-0 flex-wrap items-center gap-2 pt-2"
        >
          {p.children}
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

export const ViewShell = ({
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
}) => (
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
