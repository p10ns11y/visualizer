import {
  SOURCE_LOCALITY_LABEL,
  TYPE_LABEL,
  defaultSourceManifests,
  groupSourceManifests,
  type SourceManifest,
} from "@p10ns11y/sdk";
import { PanelRightOpenIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { ago, type Project } from "@/lib/storage";
import { cn } from "@/lib/utils";
import { Button } from "@/ui";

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
  sources?: readonly SourceManifest[];
}) {
  const [confirming, setConfirming] = useState<string | undefined>();
  const [localCollapsed, setLocalCollapsed] = useState(readCollapsed);
  const collapsed = controlledCollapsed ?? localCollapsed;
  const sourceGroups = useMemo(() => groupSourceManifests(sources ?? defaultSourceManifests()), [sources]);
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
      className="anim-drawer-right flex h-full w-full min-w-0 shrink-0 flex-col gap-4 overflow-y-auto rounded-2xl border border-border bg-card p-3 shadow-xl max-md:max-h-56"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          toggle();
        }
      }}
    >
      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          className="flex-1 justify-start gap-2"
          data-agent-confirm="Leaves the current board and starts a new app"
          onClick={onNew}
        >
          <PlusIcon />
          New app
        </Button>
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
      {groups.map((g) => (
        <section key={g.name} className="grid gap-1" aria-label={g.name}>
          <h2 className="type-eyebrow px-2">{g.name}</h2>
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
                      "h-auto min-w-0 flex-1 justify-start gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-transparent",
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
      <section aria-label="Sources" data-slot="workspace-sources" className="grid gap-2 border-t border-border/80 pt-3">
        <div className="grid gap-0.5 px-2">
          <h2 className="type-eyebrow">Sources</h2>
          <p className="text-xs text-muted-foreground">Detection only. All sources stay off by default.</p>
        </div>
        <ul aria-label="Source groups" className="grid gap-2.5">
          {sourceGroups.map((bucket) => (
            <li key={bucket.group} className="grid gap-1">
              <h3 className="px-2 text-xs font-medium text-muted-foreground">{bucket.group}</h3>
              <ul aria-label={bucket.group} className="grid gap-1">
                {bucket.items.map((manifest) => (
                  <li
                    key={manifest.id}
                    data-source-id={manifest.id}
                    data-source-enabled={String(manifest.enabled)}
                    data-source-locality={manifest.locality}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/60 px-2.5 py-2"
                  >
                    <span className="grid min-w-0 gap-0.5">
                      <span className="truncate text-sm font-medium text-foreground">{manifest.name}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {SOURCE_LOCALITY_LABEL[manifest.locality]}
                      </span>
                    </span>
                    <span
                      data-slot="source-status"
                      className="shrink-0 rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground"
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
    </aside>
  );
}
