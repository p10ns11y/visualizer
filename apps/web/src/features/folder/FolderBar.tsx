import { folderHints, type FolderInspection, type FolderSource } from "@p10ns11y/sdk";
import { FolderIcon, PlayIcon, RefreshCwIcon, SquareIcon } from "lucide-react";
import { useState } from "react";
import type { FolderPreviewView } from "@/features/board";
import { rescanFolder } from "@/lib/folderClient";
import { cn } from "@/lib/utils";
import * as UI from "@/ui";
import { OpenFolderButton } from "./OpenFolder";

const KIND_LABEL: Record<FolderSource["kind"], string> = {
  visualizer: "Visualizer project",
  codebase: "Codebase",
  empty: "Empty folder",
};

export function useFolderRescan(onRescanned: (inspection: FolderInspection) => void, onError: (text: string) => void) {
  const [busy, setBusy] = useState(false);
  const run = () => {
    if (busy) return;
    setBusy(true);
    void rescanFolder().then((reply) => {
      setBusy(false);
      if (reply.kind === "opened") onRescanned(reply.inspection);
      else onError(reply.kind === "failed" || reply.kind === "manual" ? reply.error : "Rescan did not finish.");
    });
  };
  return { busy, run };
}

/** Slim strip over the Design tab for a board opened from a folder: Preview control, rescan, design source. */
export function FolderBar({
  folder,
  live,
  preview,
  rescan,
  onReconnected,
  onDesignSource,
}: {
  folder: FolderSource;
  live: boolean;
  preview: FolderPreviewView;
  rescan: { busy: boolean; run: () => void };
  onReconnected: (inspection: FolderInspection) => void;
  onDesignSource: () => void;
}) {
  const hint = live ? folderHints(folder)[0] : undefined;
  const designLabel =
    folder.design === "library" && folder.library
      ? folder.library
      : folder.design === "figma"
        ? "Figma"
        : folder.design === "elyx"
          ? `${folder.elyx} .elyx`
          : folder.design === "none"
            ? "General"
            : undefined;

  return (
    <div
      className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-border bg-card px-2.5 py-1.5"
      data-slot="folder-bar"
      aria-label={`Folder ${folder.name}`}
      role="group"
    >
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <FolderIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="truncate text-sm font-medium">{folder.name}</span>
        <UI.Badge variant="secondary" className="shrink-0 max-sm:hidden">
          {KIND_LABEL[folder.kind]}
        </UI.Badge>
      </span>
      {!live ? (
        <OpenFolderButton onOpened={onReconnected} label="Open again" className="max-sm:min-h-11" />
      ) : (
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          {folder.preview ? (
            preview.status === "running" || preview.status === "stopping" ? (
              <UI.Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5 max-sm:min-h-11"
                onClick={preview.stop}
                disabled={preview.status === "stopping"}
              >
                <SquareIcon aria-hidden="true" />
                {preview.status === "stopping" ? "Stopping…" : "Stop Preview"}
              </UI.Button>
            ) : (
              <UI.Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5 max-sm:min-h-11"
                title={`Runs ${folder.preview.command} in this folder`}
                onClick={preview.start}
                disabled={preview.status === "starting"}
              >
                <PlayIcon aria-hidden="true" />
                {preview.status === "starting" ? "Starting…" : "Start dev server"}
                <code className="type-mono-num text-micro text-muted-foreground max-md:hidden">
                  {folder.preview.command}
                </code>
              </UI.Button>
            )
          ) : null}
          {designLabel && folder.design !== "elyx" ? (
            <UI.Button
              type="button"
              variant="ghost"
              size="sm"
              className="max-sm:min-h-11"
              aria-label={`Design source ${designLabel}, change`}
              onClick={onDesignSource}
            >
              <span className="text-muted-foreground max-sm:hidden">Design:</span>
              <span className="truncate">{designLabel}</span>
            </UI.Button>
          ) : null}
          <UI.Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="max-sm:size-11"
            aria-label="Rescan folder"
            title="Rescan folder"
            onClick={rescan.run}
            disabled={rescan.busy}
          >
            <RefreshCwIcon className={cn(rescan.busy && "animate-spin motion-reduce:animate-none")} />
          </UI.Button>
        </span>
      )}
      {preview.status === "failed" && preview.error ? (
        <p className="w-full text-xs text-destructive" role="status">
          {preview.error}
        </p>
      ) : hint ? (
        <p className="w-full text-xs text-muted-foreground" data-slot="folder-hint">
          {hint}
        </p>
      ) : !live ? (
        <p className="w-full text-xs text-muted-foreground" data-slot="folder-hint">
          The runner no longer holds this folder. Open it again to rescan, preview, or show its design files.
        </p>
      ) : null}
    </div>
  );
}
