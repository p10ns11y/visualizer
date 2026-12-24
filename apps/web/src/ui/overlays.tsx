import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  createConfirm as createSdkConfirm,
  type ConfirmEntry,
  type ConfirmOptions,
} from "@ui-sdk/react/alert-dialog";
import { overlays, type OverlayEntry, type Overlays } from "@ui-sdk/react/overlays";
import { Toast, ToastClose, ToastDescription, ToastRegion, ToastTitle, type Toaster } from "@ui-sdk/react/toast";
import { XIcon } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

export type ConfirmAsk = ConfirmOptions & {
  confirmVariant?: "default" | "destructive" | "outline" | "ghost";
  confirmAgent?: string;
};

export function createConfirm() {
  return createSdkConfirm<ConfirmAsk>();
}

function toasterOf(data: unknown): Toaster<ReactNode> | null {
  if (!data || typeof data !== "object") return null;
  if ("toaster" in data && typeof data.toaster === "function") {
    return data.toaster as Toaster<ReactNode>;
  }
  if ("success" in data && typeof (data as Toaster<ReactNode>).success === "function") {
    return data as Toaster<ReactNode>;
  }
  return null;
}

function confirmOf(data: unknown): ConfirmEntry<ConfirmAsk> | null {
  if (!data || typeof data !== "object") return null;
  if ("controller" in data && "open" in data && "done" in data) {
    return data as ConfirmEntry<ConfirmAsk>;
  }
  return null;
}

function HostToast({ toaster }: { toaster: Toaster<ReactNode> }) {
  return (
    <ToastRegion
      toaster={toaster}
      side="top"
      align="center"
      className="overlay-toast-viewport fixed top-4 left-1/2 z-50 -translate-x-1/2"
    >
      {() => (
        <Toast className="grid w-full grid-cols-[1fr_auto] items-start gap-2 rounded-xl border border-border bg-card p-3 text-card-foreground shadow-soft">
          <div className="grid min-w-0 gap-1">
            <ToastTitle className="type-ui-label text-sm" />
            <ToastDescription className="text-sm text-muted-foreground" />
          </div>
          <ToastClose
            render={<Button type="button" variant="ghost" size="icon-sm" aria-label="Dismiss notification" />}
          >
            <XIcon className="size-3.5" aria-hidden="true" />
          </ToastClose>
        </Toast>
      )}
    </ToastRegion>
  );
}

function HostConfirm({ entry }: { entry: ConfirmEntry<ConfirmAsk> }) {
  const finished = useRef(false);
  useEffect(() => {
    entry.open();
  }, [entry]);

  const ask = entry.payload;
  return (
    <AlertDialog
      controller={entry.controller}
      onOpenChangeComplete={(open) => {
        if (!open && !finished.current) {
          finished.current = true;
          entry.done();
        }
      }}
    >
      <AlertDialogBackdrop className="fixed inset-0 z-50 bg-foreground/20" />
      <AlertDialogContent className="overlay-confirm-content fixed top-1/2 left-1/2 z-50 grid -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-popover p-4 text-sm text-popover-foreground ring-1 ring-foreground/10">
        <div className="flex items-start justify-between gap-2">
          <div className="grid min-w-0 gap-1">
            <AlertDialogTitle className="type-display text-base">{ask?.title}</AlertDialogTitle>
            {ask?.description ? (
              <AlertDialogDescription className="text-sm text-muted-foreground">
                {ask.description}
              </AlertDialogDescription>
            ) : null}
          </div>
          <AlertDialogClose
            aria-label="Esc, close confirm"
            render={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 shrink-0 gap-1.5 rounded-lg px-2 text-xs text-muted-foreground hover:text-foreground"
              />
            }
          >
            <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono text-foreground">
              Esc
            </kbd>
            <XIcon className="size-3.5" aria-hidden="true" />
          </AlertDialogClose>
        </div>
        <div className="flex justify-end gap-2">
          <AlertDialogClose
            data-agent-hidden=""
            render={<Button type="button" variant="outline" className="overlay-confirm-action min-h-10" />}
          >
            {ask?.cancelLabel ?? "Cancel"}
          </AlertDialogClose>
          <AlertDialogClose
            value="confirm"
            data-agent-confirm={ask?.confirmAgent}
            render={
              <Button
                type="button"
                variant={ask?.confirmVariant ?? "default"}
                className="overlay-confirm-action min-h-10"
              />
            }
          >
            {ask?.confirmLabel ?? "Continue"}
          </AlertDialogClose>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function OverlayHost({ overlays: registry = overlays }: { overlays?: Overlays } = {}) {
  const entries = useSyncExternalStore(
    (onStoreChange) => registry.subscribe(onStoreChange),
    () => registry.entries(),
    () => registry.entries(),
  );
  useEffect(() => registry.attachHost(), [registry]);

  return (
    <>
      {entries.map((entry: OverlayEntry) => {
        if (entry.type === "toaster") {
          const toaster = toasterOf(entry.data);
          return toaster ? <HostToast key={entry.id} toaster={toaster} /> : null;
        }
        if (entry.type === "confirm") {
          const confirm = confirmOf(entry.data);
          return confirm ? <HostConfirm key={entry.id} entry={confirm} /> : null;
        }
        return null;
      })}
    </>
  );
}
