import {
  SOURCE_LOCALITY_LABEL,
  TYPE_LABEL,
  defaultSourceManifests,
  groupSourceManifests,
  type SourceManifest,
} from "@p10ns11y/sdk";
import { ChevronDownIcon, PanelRightOpenIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ago, type Project } from "@/lib/storage";
import { cn } from "@/lib/utils";
import { useWholeLines } from "@/lib/whole-lines";
import { Button, Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/ui";

export function hasOverflowBelow({
  scrollHeight,
  scrollTop,
  clientHeight,
}: {
  scrollHeight: number;
  scrollTop: number;
  clientHeight: number;
}): boolean {
  if (clientHeight <= 0) return false;
  return scrollHeight - scrollTop - clientHeight > 1;
}

const COLLAPSED_KEY = "visualizer:projects-collapsed:v1";
const readCollapsed = () => {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
};

export function ProjectsSidebar({
  projects,
  activeId,
  gem,
  collapsed: controlledCollapsed,
  onToggleCollapsed,
  onOpen,
  onNew,
  onRemove,
  openFolder,
  sources,
}: {
  projects: Project[];
  activeId?: string;
  gem: (type: string) => string;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  onOpen: (project: Project) => void;
  onNew: () => void;
  onRemove: (project: Project) => void;
  /** Open folder (VIS-17) entry point, rendered as given so the sidebar owns no folder logic. */
  openFolder?: ReactNode;
  sources?: readonly SourceManifest[];
}) {
  const [confirming, setConfirming] = useState<string | undefined>();
  const [localCollapsed, setLocalCollapsed] = useState(readCollapsed);
  const [moreBelow, setMoreBelow] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const collapsed = controlledCollapsed ?? localCollapsed;
  const sourceGroups = useMemo(() => groupSourceManifests(sources ?? defaultSourceManifests()), [sources]);

  useWholeLines(scrollRef, [collapsed, projects.length, sourceGroups.length]);

  useLayoutEffect(() => {
    if (collapsed) {
      setMoreBelow(false);
      return;
    }
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      setMoreBelow(
        hasOverflowBelow({
          scrollHeight: el.scrollHeight,
          scrollTop: el.scrollTop,
          clientHeight: el.clientHeight,
        }),
      );
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (observer) {
      observer.observe(el);
      for (const child of Array.from(el.children)) observer.observe(child);
    }
    return () => {
      el.removeEventListener("scroll", measure);
      observer?.disconnect();
    };
  }, [collapsed, projects.length, sourceGroups.length]);
  const toggle = () => {
    if (onToggleCollapsed) return onToggleCollapsed();
    setLocalCollapsed((was) => {
      try {
        localStorage.setItem(COLLAPSED_KEY, was ? "0" : "1");
      } catch {
        // ignore storage failure in private mode
      }
      return !was;
    });
  };

  if (collapsed) {
    return (
      <aside
        aria-label="Projects"
        className="flex shrink-0 items-center gap-1 rounded-full border border-border/85 bg-card/90 px-1.5 py-1 shadow-md backdrop-blur transition-all duration-200 ease-(--ease-gem) hover:border-phase/55"
      >
        <Button
          variant="ghost"
          size="icon-sm"
          className="rounded-full"
          aria-label="Show projects"
          aria-expanded={false}
          onClick={toggle}
        >
          <PanelRightOpenIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="rounded-full"
          aria-label="New app"
          data-agent-confirm="Leaves the current board and starts a new app"
          onClick={onNew}
        >
          <PlusIcon />
        </Button>
        <span className="text-micro pr-2 font-mono text-muted-foreground tabular-nums" aria-hidden="true">
          {projects.length}
        </span>
      </aside>
    );
  }
  const now = Date.now();
  const groups = [
    { name: "In progress", items: projects.filter((p) => !p.done) },
    { name: "Done", items: projects.filter((p) => p.done) },
  ].filter((g) => g.items.length > 0);

  return (
    <aside
      aria-label="Projects"
      className="anim-drawer-right flex h-full w-full min-w-0 shrink-0 flex-col gap-2 overflow-hidden rounded-2xl border border-border bg-card p-2.5 shadow-xl max-md:max-h-56"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          toggle();
        }
      }}
    >
      <div className="flex shrink-0 items-center gap-1">
        <Button
          variant="outline"
          className="h-8 min-w-0 flex-1 justify-start gap-2"
          data-agent-confirm="Leaves the current board and starts a new app"
          onClick={onNew}
        >
          <PlusIcon />
          New app
        </Button>
        {groups.length > 0 && openFolder ? <div className="flex shrink-0">{openFolder}</div> : null}
        <Button
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 rounded-lg px-2 text-xs text-muted-foreground hover:text-foreground"
          aria-label="Esc, hide projects"
          aria-expanded={true}
          onClick={toggle}
        >
          <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono text-foreground">
            Esc
          </kbd>
          <XIcon className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
      <div
        ref={scrollRef}
        role="region"
        aria-label="Workspace drawer"
        data-slot="workspace-scroll"
        tabIndex={0}
        className="flex min-h-0 flex-1 flex-col gap-2 overflow-x-hidden overflow-y-auto rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {groups.length === 0 ? (
          <Empty className="rounded-xl border border-dashed border-border p-4" data-slot="projects-empty">
            <EmptyHeader>
              <EmptyTitle className="type-display text-base">No projects yet</EmptyTitle>
              <EmptyDescription>Start a new app, or open a project folder you already have.</EmptyDescription>
            </EmptyHeader>
            {openFolder ? (
              <EmptyContent>
                <div className="grid w-full">{openFolder}</div>
              </EmptyContent>
            ) : null}
          </Empty>
        ) : null}
        {groups.map((g) => (
          <section key={g.name} className="grid gap-0.5" aria-label={g.name}>
            <h2 className="type-eyebrow px-1.5">{g.name}</h2>
            <ul className="grid gap-0.5">
              {g.items.map((project) => {
                const active = project.id === activeId;
                return (
                  <li
                    key={project.id}
                    className={cn(
                      "flex items-center gap-1 rounded-lg pr-1 transition-colors",
                      active ? "bg-gem-wash/70 ring-1 ring-gem/40" : "hover:bg-muted",
                    )}
                    data-gem={gem(project.type)}
                    data-active={active ? "true" : undefined}
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "h-auto min-w-0 flex-1 justify-start gap-2 rounded-lg px-2 py-1 text-left hover:bg-transparent",
                        active ? "font-medium text-foreground" : "font-normal",
                      )}
                      onClick={() => onOpen(project)}
                    >
                      <span className="size-2 shrink-0 rounded-full bg-gem ring-4 ring-gem-wash" aria-hidden="true" />
                      <span className="grid min-w-0">
                        <span className="truncate text-sm">{project.title}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {TYPE_LABEL[project.type as keyof typeof TYPE_LABEL] ?? project.type} ·{" "}
                          {ago(project.updatedAt, now)}
                        </span>
                      </span>
                    </Button>
                    {confirming === project.id ? (
                      <Button
                        size="sm"
                        variant="destructive"
                        className="h-7"
                        data-agent-confirm={`Removes saved project "${project.title}" from this browser`}
                        onClick={() => onRemove(project)}
                        onBlur={() => setConfirming(undefined)}
                      >
                        Remove
                      </Button>
                    ) : (
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        className="text-muted-foreground"
                        aria-label={`Remove ${project.title}`}
                        onClick={() => setConfirming(project.id)}
                      >
                        <Trash2Icon />
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <section
          aria-label="Sources"
          data-slot="workspace-sources"
          className="grid gap-1.5 border-t border-border/80 pt-2"
        >
          <div className="grid gap-0.5 px-1.5">
            <h2 className="type-eyebrow">Sources</h2>
            <p className="text-micro text-muted-foreground">Detection only. All sources stay off by default.</p>
          </div>
          <ul aria-label="Source groups" className="grid gap-1.5">
            {sourceGroups.map((bucket) => (
              <li key={bucket.group} className="grid gap-0.5">
                <h3 className="text-micro px-1.5 font-medium text-muted-foreground">{bucket.group}</h3>
                <ul aria-label={bucket.group} className="grid gap-1">
                  {bucket.items.map((manifest) => (
                    <li
                      key={manifest.id}
                      data-source-id={manifest.id}
                      data-source-enabled={String(manifest.enabled)}
                      data-source-locality={manifest.locality}
                      className="flex items-center justify-between gap-1.5 rounded-md border border-border/70 bg-background/60 px-2 py-1"
                    >
                      <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0">
                        <span className="text-xs font-medium text-foreground">{manifest.name}</span>
                        <span className="text-micro shrink-0 text-muted-foreground">
                          {SOURCE_LOCALITY_LABEL[manifest.locality]}
                        </span>
                      </span>
                      <span
                        data-slot="source-status"
                        className="text-micro shrink-0 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-foreground"
                      >
                        {manifest.status}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {moreBelow ? (
        <div
          data-slot="workspace-more-cue"
          className="text-micro flex shrink-0 items-center justify-center gap-1 border-t border-border/60 pt-1 text-muted-foreground"
        >
          <ChevronDownIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span>More below</span>
        </div>
      ) : null}
    </aside>
  );
}
