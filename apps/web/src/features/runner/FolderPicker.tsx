import { FolderIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";
import {
  createWorkspaceTarget,
  folderBasename,
  readWorkspaceTarget,
  selectWorkspaceTarget,
  type WorkspaceTarget,
} from "@/lib/workspaceTarget";
import {
  Alert,
  AlertDescription,
  Button,
  Field,
  FieldLabel,
  Input,
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@/ui";

export function FolderPicker({ busy }: { busy: boolean }) {
  const [target, setTarget] = useState<WorkspaceTarget | null>(null);
  const [offline, setOffline] = useState(false);
  const [open, setOpen] = useState(false);
  const [path, setPath] = useState("");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let closed = false;
    void readWorkspaceTarget().then((reply) => {
      if (closed) return;
      if (!reply.ok) {
        setOffline(true);
        setTarget(null);
        return;
      }
      setOffline(false);
      setTarget(reply.target);
    });
    return () => {
      closed = true;
    };
  }, []);

  const apply = async (work: () => ReturnType<typeof readWorkspaceTarget>) => {
    setPending(true);
    const reply = await work();
    setPending(false);
    if (!reply.ok) {
      setNote(reply.status === 409 ? reply.error : reply.error);
      if (reply.status === 0) setOffline(true);
      return;
    }
    setOffline(false);
    setTarget(reply.target);
    setNote("");
    setPath("");
    setName("");
    setOpen(false);
  };

  const label = offline ? "No runner" : target ? folderBasename(target.cwd) : "Folder";

  return (
    <div className="min-w-0" data-slot="workspace-target">
      <Popover open={open} onOpenChange={setOpen} presentation="popover">
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="outline"
              className="h-9 max-w-full min-w-0 justify-start gap-1.5 px-2"
              aria-label={offline ? "Workspace folder unavailable" : `Workspace folder ${label}`}
              disabled={offline}
            />
          }
        >
          <FolderIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate type-ui-label text-xs">{label}</span>
        </PopoverTrigger>
        <PopoverContent className="z-50 grid max-h-[min(24rem,calc(100dvh-6rem))] w-72 max-w-[calc(100vw-2rem)] gap-3 overflow-auto rounded-xl border border-border bg-card p-3 text-card-foreground opacity-100 shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <PopoverTitle className="type-ui-label text-sm">Workspace folder</PopoverTitle>
            <Button
              variant="ghost"
              size="sm"
              type="button"
              className="h-7 gap-1 px-2 text-xs text-muted-foreground"
              aria-label="Esc, close folder picker"
              onClick={() => setOpen(false)}
            >
              <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono">Esc</kbd>
              <XIcon className="size-3" aria-hidden="true" />
            </Button>
          </div>
          <PopoverDescription className="truncate text-xs text-muted-foreground">
            {target ? folderBasename(target.cwd) : "Pick or create a folder for this run."}
          </PopoverDescription>
          {busy ? (
            <Alert>
              <AlertDescription>Stop the current run before changing the workspace folder.</AlertDescription>
            </Alert>
          ) : null}
          {note ? (
            <Alert>
              <AlertDescription>{note}</AlertDescription>
            </Alert>
          ) : null}
          <Field>
            <FieldLabel>Switch to path</FieldLabel>
            <Input
              value={path}
              onValueChange={setPath}
              placeholder="child"
              disabled={busy || pending || offline}
              className="min-h-11"
            />
          </Field>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={busy || pending || offline || !path.trim()}
            onClick={() => void apply(() => selectWorkspaceTarget(path.trim()))}
          >
            Switch folder
          </Button>
          <Field>
            <FieldLabel>Create folder</FieldLabel>
            <Input
              value={name}
              onValueChange={setName}
              placeholder="fresh"
              disabled={busy || pending || offline}
              className="min-h-11"
            />
          </Field>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={busy || pending || offline || !name.trim()}
            onClick={() => void apply(() => createWorkspaceTarget(name.trim(), target?.cwd))}
          >
            Create folder
          </Button>
        </PopoverContent>
      </Popover>
    </div>
  );
}
