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

export function AppPreview({ src, title, appearance }: { src: string; title: string; appearance: "light" | "dark" }) {
  const theme = appearance === "dark" ? "dark" : "light";
  const framed = `${src}?theme=${theme}`;
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [hosted, setHosted] = useState<Surface | null>(null);
  const [dataModel, setDataModel] = useState<DataModel | undefined>();

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!previewMessageAllowed(event, iframeRef.current?.contentWindow)) return;
      void admitPreviewMessage(event.data).then((admitted) => {
        if (!admitted) return;
        if (admitted.kind === "surface") {
          setHosted(admitted.surface);
          setDataModel(admitted.surface.dataModel);
          return;
        }
        if (admitted.kind === "patch") {
          setHosted((cur) => {
            if (!cur) return cur;
            const next = applySurfacePatch(cur, admitted.patch);
            return next.ok ? next.surface : cur;
          });
          return;
        }
        if (admitted.kind === "data") {
          setHosted((cur) => {
            if (!cur) return cur;
            const next = applyDataModelUpdateToSurface(cur, admitted.update);
            setDataModel(next.dataModel);
            return next;
          });
        }
      });
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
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
      {hosted ? (
        <div className="max-h-40 min-h-0 overflow-auto border-t border-border p-2" data-slot="preview-surface-host">
          <SurfaceView
            surface={hosted}
            source="preview"
            dataModel={dataModel}
            onDataModelChange={(_path, _value, next) => setDataModel(next)}
            onAction={() => {}}
          />
        </div>
      ) : null}
    </div>
  );
}
