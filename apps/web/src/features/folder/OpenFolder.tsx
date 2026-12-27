import type { FolderInspection } from "@p10ns11y/sdk";
import { FolderOpenIcon, XIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { openFolderMachine } from "@/flows/openFolderMachine";
import { useMachineActor } from "@/lib/actor";
import { openFolderPath, pickFolder } from "@/lib/folderClient";
import { cn } from "@/lib/utils";
import * as UI from "@/ui";

// Open folder (VIS-17). The single entry point for choosing a local project folder.
// Folder and path handling lives here and in the runner folder routes, never in the Local agent (VIS-21).

export function useOpenFolderFlow(onOpened: (inspection: FolderInspection) => void) {
  const actor = useMachineActor(openFolderMachine);
  const [, setTick] = useState(0);
  useEffect(() => {
    const sub = actor.current.subscribe(() => setTick((n) => n + 1));
    return () => sub.unsubscribe();
  }, [actor]);
  const snap = actor.current.getSnapshot();
  const phase = snap.value as "idle" | "picking" | "manual" | "opening";

  const start = () => {
    if (phase !== "idle") return;
    actor.current.send({ type: "START" });
    void pickFolder().then((reply) => {
      if (reply.kind === "opened") {
        actor.current.send({ type: "OPENED" });
        onOpened(reply.inspection);
      } else if (reply.kind === "cancelled") actor.current.send({ type: "CANCELLED" });
      else if (reply.kind === "manual") actor.current.send({ type: "NO_DIALOG", error: reply.error });
      else actor.current.send({ type: "FAILED", error: reply.error });
    });
  };
  const submit = (path: string) => {
    if (phase !== "manual") return;
    actor.current.send({ type: "SUBMIT" });
    void openFolderPath(path).then((reply) => {
      if (reply.kind === "opened") {
        actor.current.send({ type: "OPENED" });
        onOpened(reply.inspection);
      } else {
        actor.current.send({
          type: "FAILED",
          error: reply.kind === "cancelled" ? "Type the folder path." : reply.error,
        });
      }
    });
  };
  const close = () => actor.current.send({ type: "CLOSE" });
  return { phase, error: snap.context.error, start, submit, close };
}

export type OpenFolderFlow = ReturnType<typeof useOpenFolderFlow>;

/** The manual fallback when the host has no native folder dialog (headless, CI, or a remote runner). */
export function FolderPathDialog({ flow }: { flow: OpenFolderFlow }) {
  const [path, setPath] = useState("");
  const open = flow.phase === "manual" || flow.phase === "opening";
  const busy = flow.phase === "opening";
  return (
    <UI.Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) flow.close();
      }}
    >
      <UI.DialogContent showCloseButton={false} data-slot="open-folder-dialog">
        <UI.DialogHeader>
          <div className="flex items-start justify-between gap-2">
            <UI.DialogTitle className="type-display text-lg">Open a project folder</UI.DialogTitle>
            <UI.Button
              type="button"
              variant="ghost"
              size="sm"
              className="-mt-1 -mr-1 h-8 shrink-0 gap-1.5 rounded-lg px-2 text-xs text-muted-foreground hover:text-foreground max-sm:min-h-11"
              aria-label="Esc, close Open folder"
              onClick={flow.close}
              disabled={busy}
            >
              <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono text-foreground">
                Esc
              </kbd>
              <XIcon className="size-3.5" aria-hidden="true" />
            </UI.Button>
          </div>
          <UI.DialogDescription>
            Type the full path of a folder on the machine running Visualizer. Visualizer reads it inside a sandbox and
            never starts anything on its own.
          </UI.DialogDescription>
        </UI.DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (path.trim()) flow.submit(path.trim());
          }}
        >
          <UI.Field>
            <UI.FieldLabel htmlFor="open-folder-path">Folder path</UI.FieldLabel>
            <UI.Input
              id="open-folder-path"
              autoComplete="off"
              spellCheck={false}
              placeholder="/path/to/your-project"
              value={path}
              onChange={(event) => setPath(event.target.value)}
              className="font-mono text-sm max-sm:min-h-11"
              aria-invalid={flow.error ? true : undefined}
              aria-describedby={flow.error ? "open-folder-error" : undefined}
            />
            {flow.error ? (
              <p id="open-folder-error" role="status" className="text-sm text-destructive">
                {flow.error}
              </p>
            ) : null}
          </UI.Field>
          <div className="flex justify-end gap-2">
            <UI.Button type="submit" disabled={busy || !path.trim()} className="max-sm:min-h-11">
              {busy ? "Opening…" : "Open"}
            </UI.Button>
          </div>
        </form>
      </UI.DialogContent>
    </UI.Dialog>
  );
}

/** The Open folder entry point: native dialog via the runner, manual path field as the fallback. */
export function OpenFolderButton({
  onOpened,
  label = "Open folder",
  className,
  variant = "outline",
  size = "sm",
  children,
}: {
  onOpened: (inspection: FolderInspection) => void;
  label?: string;
  className?: string;
  variant?: "outline" | "ghost";
  size?: "sm" | "default";
  children?: ReactNode;
}) {
  const flow = useOpenFolderFlow(onOpened);
  const picking = flow.phase === "picking";
  return (
    <>
      <UI.Button
        type="button"
        variant={variant}
        size={size}
        className={cn("gap-1.5", className)}
        aria-busy={picking || undefined}
        disabled={picking}
        onClick={flow.start}
      >
        <FolderOpenIcon aria-hidden="true" />
        {children ?? <span className="truncate">{picking ? "Choosing…" : label}</span>}
      </UI.Button>
      <FolderPathDialog flow={flow} />
    </>
  );
}
