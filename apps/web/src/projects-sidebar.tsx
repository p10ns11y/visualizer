import { TYPE_LABEL } from "@p10ns11y/sdk";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ago, type Project } from "./projects";

type Props = {
  projects: Project[];
  gem: (type: string) => string;
  onOpen: (project: Project) => void;
  onNew: () => void;
  onRemove: (project: Project) => void;
};

export function ProjectsSidebar({ projects, gem, onOpen, onNew, onRemove }: Props) {
  const [confirming, setConfirming] = useState<string | undefined>();
  const now = Date.now();
  const groups = [
    { name: "In progress", items: projects.filter((project) => !project.done) },
    { name: "Done", items: projects.filter((project) => project.done) },
  ].filter((group) => group.items.length > 0);

  return (
    <aside
      aria-label="Projects"
      className="flex w-64 shrink-0 flex-col gap-4 overflow-y-auto rounded-xl bg-card p-3 ring-1 ring-foreground/10 max-md:max-h-56 max-md:w-full"
    >
      <Button variant="outline" className="justify-start gap-2" onClick={onNew}>
        <PlusIcon />
        New app
      </Button>
      {groups.map((group) => (
        <section key={group.name} className="grid gap-1" aria-label={group.name}>
          <h2 className="px-2 font-mono text-[11px] tracking-wide text-muted-foreground uppercase">{group.name}</h2>
          <ul className="grid gap-0.5">
            {group.items.map((project) => (
              <li key={project.id} className="flex items-center gap-1 rounded-lg hover:bg-muted" data-gem={gem(project.type)}>
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  onClick={() => onOpen(project)}
                >
                  <span className="size-2 shrink-0 rounded-full bg-gem ring-4 ring-gem-wash" aria-hidden="true" />
                  <span className="grid min-w-0">
                    <span className="truncate text-sm">{project.title}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {TYPE_LABEL[project.type as keyof typeof TYPE_LABEL] ?? project.type} · {ago(project.updatedAt, now)}
                    </span>
                  </span>
                </button>
                {confirming === project.id ? (
                  <Button size="sm" variant="destructive" className="mr-1 h-7" onClick={() => onRemove(project)} onBlur={() => setConfirming(undefined)}>
                    Remove
                  </Button>
                ) : (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="mr-1 text-muted-foreground"
                    aria-label={`Remove ${project.title}`}
                    onClick={() => setConfirming(project.id)}
                  >
                    <Trash2Icon />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </aside>
  );
}
