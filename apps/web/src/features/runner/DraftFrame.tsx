import type { DataModel, DeviceRole, Surface } from "@p10ns11y/sdk";
import { useMemo } from "react";
import { discardDraft, mountDraft } from "@/lib/draftSurfaces";
import { Button, createConfirm, toast } from "@/ui";
import { SurfaceView, type SurfaceAction } from "./SurfaceView";

export function DraftFrame({
  surface,
  deviceRole,
  dataModel,
  receivedAt,
  onDataModel,
  onAction,
}: {
  surface: Surface;
  deviceRole?: DeviceRole;
  dataModel?: DataModel;
  receivedAt?: number;
  onDataModel?: (surfaceId: string, next: DataModel) => void;
  onAction: (action: SurfaceAction, surfaceId: string) => void;
}) {
  const ask = useMemo(() => createConfirm(), []);
  const mount = async () => {
    const ok = await ask({
      title: "Mount this draft?",
      description: "The live board stays unchanged until you mount.",
      confirmLabel: "Mount",
      cancelLabel: "Keep draft",
      confirmAgent: "Mounts the agent draft onto the live surface",
    });
    if (!ok) return;
    mountDraft(surface.surfaceId);
    toast.success("Draft mounted");
  };
  const discard = () => {
    discardDraft(surface.surfaceId);
    toast.success("Draft discarded");
  };
  return (
    <section
      data-slot="draft-frame"
      data-gem="amethyst"
      data-surface={surface.surfaceId}
      className="grid min-w-0 gap-2 rounded-xl border border-dashed border-gem bg-gem-wash/35 p-3"
      aria-label={`Draft ${surface.surfaceId}`}
    >
      <p className="type-eyebrow text-foreground">DRAFT</p>
      <SurfaceView
        surface={surface}
        deviceRole={deviceRole}
        dataModel={dataModel}
        source="agent-draft"
        receivedAt={receivedAt}
        onDataModelChange={(_path, _value, next) => onDataModel?.(surface.surfaceId, next)}
        onAction={(action) => onAction(action, surface.surfaceId)}
      />
      <div
        className="sticky bottom-0 flex flex-nowrap items-center justify-end gap-2 rounded-b-lg border-t border-dashed border-gem/40 bg-gem-wash/95 px-2 py-1.5 backdrop-blur-sm"
        data-slot="draft-actions"
      >
        <Button type="button" variant="outline" className="min-h-11" onClick={discard}>
          Discard
        </Button>
        <Button
          type="button"
          className="min-h-11"
          data-agent-confirm="Mounts the agent draft onto the live surface"
          onClick={() => void mount()}
        >
          Mount
        </Button>
      </div>
    </section>
  );
}
