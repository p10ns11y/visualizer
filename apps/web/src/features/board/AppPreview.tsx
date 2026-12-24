import { applyDataModelUpdateToSurface, applySurfacePatch, type DataModel, type Surface } from "@p10ns11y/sdk";
import { useEffect, useRef, useState } from "react";
import { SurfaceView } from "@/features/runner/SurfaceView";
import { admitPreviewMessage, previewMessageAllowed } from "@/lib/previewBridge";

export function iframeSandboxTokens(sandbox: string | null): string[] {
  return (sandbox ?? "")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

export function iframeSandboxIsScriptsOnly(sandbox: string | null): boolean {
  const tokens = iframeSandboxTokens(sandbox);
  return tokens.length === 1 && tokens[0] === "allow-scripts";
}

type HostedPreview = { surface: Surface | null; dataModel: DataModel | undefined };

const emptyHosted = (): HostedPreview => ({ surface: null, dataModel: undefined });

export function AppPreview({ src, title, appearance }: { src: string; title: string; appearance: "light" | "dark" }) {
  const theme = appearance === "dark" ? "dark" : "light";
  const framed = `${src}?theme=${theme}`;
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [hosted, setHosted] = useState<HostedPreview>(emptyHosted);

  useEffect(() => {
    setHosted(emptyHosted());
    let cancelled = false;
    const onMessage = (event: MessageEvent) => {
      if (!previewMessageAllowed(event, iframeRef.current?.contentWindow)) return;
      void admitPreviewMessage(event.data).then((admitted) => {
        if (cancelled || !admitted) return;
        if (admitted.kind === "surface") {
          setHosted({ surface: admitted.surface, dataModel: admitted.surface.dataModel });
          return;
        }
        if (admitted.kind === "patch") {
          setHosted((cur) => {
            if (!cur.surface) return cur;
            const next = applySurfacePatch(cur.surface, admitted.patch);
            return next.ok ? { ...cur, surface: next.surface } : cur;
          });
          return;
        }
        if (admitted.kind === "data") {
          setHosted((cur) => {
            if (!cur.surface) return cur;
            const next = applyDataModelUpdateToSurface(cur.surface, admitted.update);
            return { surface: next, dataModel: next.dataModel };
          });
        }
      });
    };
    window.addEventListener("message", onMessage);
    return () => {
      cancelled = true;
      window.removeEventListener("message", onMessage);
    };
  }, [framed]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <iframe
        ref={iframeRef}
        title={title}
        key={framed}
        src={framed}
        sandbox="allow-scripts"
        className="min-h-0 w-full flex-1 border-0 bg-background"
        data-slot="app-preview"
      />
      {hosted.surface ? (
        <div className="max-h-40 min-h-0 overflow-auto border-t border-border p-2" data-slot="preview-surface-host">
          <SurfaceView
            surface={hosted.surface}
            source="preview"
            dataModel={hosted.dataModel}
            onDataModelChange={(_path, _value, next) => setHosted((cur) => ({ ...cur, dataModel: next }))}
            onAction={() => {}}
          />
        </div>
      ) : null}
    </div>
  );
}
