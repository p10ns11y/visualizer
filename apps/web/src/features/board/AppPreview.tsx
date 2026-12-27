import {
  PREVIEW_TIER_LABEL,
  applyDataModelUpdateToSurface,
  applySurfacePatch,
  previewFrameTitle,
  previewSourceAddress,
  previewSourceKey,
  type DataModel,
  type PreviewSource,
  type PreviewTier,
  type Surface,
} from "@p10ns11y/sdk";
import { ChevronDownIcon, GlobeIcon, LayersIcon, RotateCwIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { SurfaceView } from "@/features/runner/SurfaceView";
import {
  admitPreviewMessage,
  previewMessageAllowed,
  resolvePreviewAddress,
  stripThemeParam,
} from "@/lib/previewBridge";
import * as UI from "@/ui";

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

export function splitMiddleAddress(address: string): { head: string; tail: string } {
  const slash = address.lastIndexOf("/");
  if (slash <= 0 || address[slash - 1] === "/") {
    return { head: "", tail: address };
  }
  const tail = address.slice(slash);
  if (tail.length > 18) {
    return { head: "", tail: address };
  }
  return { head: address.slice(0, slash), tail };
}

type HostedPreview = { surface: Surface | null; dataModel: DataModel | undefined };

const emptyHosted = (): HostedPreview => ({ surface: null, dataModel: undefined });

const TIER_GEM: Record<PreviewTier, string> = {
  example: "aquamarine",
  repo: "emerald",
  draft: "sapphire",
  import: "amethyst",
  remote: "topaz",
  still: "pearl",
};

function appendTheme(url: string, theme: "light" | "dark"): string {
  const hashAt = url.indexOf("#");
  const hash = hashAt === -1 ? "" : url.slice(hashAt);
  const beforeHash = hashAt === -1 ? url : url.slice(0, hashAt);
  const sep = beforeHash.includes("?") ? "&" : "?";
  return `${beforeHash}${sep}theme=${theme}${hash}`;
}

function frameSrcFor(source: PreviewSource, theme: "light" | "dark"): string | undefined {
  const address = previewSourceAddress(source);
  if (source.tier === "example") {
    return appendTheme(address, theme);
  }
  if (address.startsWith("/") || /^https?:\/\//i.test(address)) {
    return address;
  }
  return undefined;
}

function defaultTabLabel(source: PreviewSource, address: string): string {
  if (source.label) return source.label;
  if (source.tier === "draft") return source.draftId;
  try {
    if (/^https?:\/\//i.test(address)) {
      const parsed = new URL(address);
      return parsed.host || "Preview";
    }
  } catch {
    // fall through to path parsing
  }
  const clean = address.split(/[?#]/)[0] ?? "";
  const segment = clean
    .split("/")
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && part.toLowerCase() !== "index")
    .at(-1);
  return segment ?? "Preview";
}

export type AppPreviewProps = {
  src?: string;
  title?: string;
  appearance: "light" | "dark";
  source?: PreviewSource;
  sources?: readonly PreviewSource[];
  onSelectSource?: (source: PreviewSource) => void;
};

export function AppPreview({ src, title, appearance, source, sources, onSelectSource }: AppPreviewProps) {
  const theme = appearance === "dark" ? "dark" : "light";
  const propSource = useMemo<PreviewSource>(() => {
    if (source) return source;
    return { tier: "example", path: src ?? "/runner/examples/kiln" };
  }, [source, src]);
  const propKey = previewSourceKey(propSource);

  const [internalSource, setInternalSource] = useState<PreviewSource>(propSource);
  useEffect(() => {
    setInternalSource(propSource);
  }, [propKey, propSource]);

  const activeSource = onSelectSource ? propSource : internalSource;
  const activeKey = previewSourceKey(activeSource);
  const baseAddress = stripThemeParam(previewSourceAddress(activeSource));
  const framed = frameSrcFor(activeSource, theme);
  const availableSources = useMemo<readonly PreviewSource[]>(() => {
    const list = sources && sources.length > 0 ? [...sources] : [activeSource];
    if (!list.some((item) => previewSourceKey(item) === activeKey)) {
      list.unshift(activeSource);
    }
    return list;
  }, [sources, activeSource, activeKey]);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [hosted, setHosted] = useState<HostedPreview>(emptyHosted);
  const [address, setAddress] = useState<string>(baseAddress);
  const [routeTitle, setRouteTitle] = useState<string | undefined>(undefined);
  const [reloadSeq, setReloadSeq] = useState(0);
  const [unavailable, setUnavailable] = useState<boolean>(!framed);
  const [liveStatus, setLiveStatus] = useState<string>(!framed ? "Unavailable" : "");

  useEffect(() => {
    setHosted(emptyHosted());
    setAddress(baseAddress);
    setRouteTitle(undefined);
    if (!framed) {
      setUnavailable(true);
      setLiveStatus("Unavailable");
    } else {
      setUnavailable(false);
    }
  }, [baseAddress, framed]);

  useEffect(() => {
    let cancelled = false;
    const onMessage = (event: MessageEvent) => {
      if (!previewMessageAllowed(event, iframeRef.current?.contentWindow)) return;
      void admitPreviewMessage(event.data).then((admitted) => {
        if (cancelled || !admitted) return;
        if (admitted.kind === "route") {
          setAddress(resolvePreviewAddress(baseAddress, admitted.path));
          if (admitted.title) setRouteTitle(admitted.title);
          return;
        }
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
  }, [baseAddress, framed, reloadSeq]);

  const tierLabel = PREVIEW_TIER_LABEL[activeSource.tier];
  const tabLabel = routeTitle ?? defaultTabLabel(activeSource, address);
  const resolvedTitle = title ?? previewFrameTitle(activeSource, address);
  const addressParts = splitMiddleAddress(address);

  const handleReload = () => {
    setHosted(emptyHosted());
    setAddress(baseAddress);
    setRouteTitle(undefined);
    if (!framed) {
      setUnavailable(true);
      setLiveStatus("Unavailable");
      return;
    }
    setUnavailable(false);
    setReloadSeq((seq) => seq + 1);
    setLiveStatus("Reloaded");
  };

  const handlePickSource = (nextKey: string | null) => {
    if (!nextKey) return;
    const picked = availableSources.find((item) => previewSourceKey(item) === nextKey);
    if (!picked) return;
    if (onSelectSource) {
      onSelectSource(picked);
    } else {
      setInternalSource(picked);
    }
    const nextAddress = stripThemeParam(previewSourceAddress(picked));
    setLiveStatus(
      frameSrcFor(picked, theme) ? `Preview source: ${PREVIEW_TIER_LABEL[picked.tier]}, ${nextAddress}` : "Unavailable",
    );
  };

  return (
    <section
      aria-label="Preview"
      data-slot="preview-chrome"
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-card"
    >
      <header className="flex shrink-0 flex-col border-b border-border bg-muted/40">
        <div
          className="flex min-w-0 items-center justify-between gap-2 border-b border-border/70 px-2.5 pt-1.5"
          data-slot="preview-tab-bar"
        >
          <div className="flex min-w-0 items-center gap-1.5 rounded-t-lg border border-b-0 border-border/80 bg-card px-2.5 py-1 text-xs font-medium text-foreground">
            <GlobeIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 truncate">{tabLabel}</span>
          </div>
          <UI.Badge
            variant="secondary"
            data-slot="preview-tier-chip"
            data-preview-tier={activeSource.tier}
            data-gem={TIER_GEM[activeSource.tier]}
            className="shrink-0 border border-gem/45 bg-gem-wash text-foreground"
          >
            {tierLabel}
          </UI.Badge>
        </div>
        <div className="flex min-w-0 items-center gap-1.5 px-2 py-1.5" data-slot="preview-toolbar">
          <UI.Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Reload"
            className="shrink-0 text-foreground max-sm:min-h-11 max-sm:min-w-11"
            onClick={handleReload}
          >
            <RotateCwIcon className="size-3.5" aria-hidden="true" />
          </UI.Button>
          <output
            aria-label="Preview address"
            aria-live="off"
            data-slot="preview-address"
            title={address}
            className="flex min-w-0 flex-1 items-center overflow-hidden rounded-md border border-border bg-background px-2.5 py-1 font-mono text-xs text-foreground"
          >
            {addressParts.head ? (
              <>
                <span className="min-w-0 truncate" data-slot="preview-address-head">
                  {addressParts.head}
                </span>
                <span className="shrink-0 whitespace-nowrap" data-slot="preview-address-tail">
                  {addressParts.tail}
                </span>
              </>
            ) : (
              <span className="min-w-0 truncate">{addressParts.tail}</span>
            )}
          </output>
          <UI.DropdownMenu>
            <UI.DropdownMenuTrigger
              render={
                <UI.Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Preview source"
                  className="shrink-0 gap-1.5 text-xs text-foreground max-sm:min-h-11 max-sm:min-w-11 max-sm:px-2.5"
                />
              }
            >
              <LayersIcon className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="max-sm:hidden">Source</span>
              <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </UI.DropdownMenuTrigger>
            <UI.DropdownMenuContent align="end" className="min-w-56">
              <UI.DropdownMenuRadioGroup value={activeKey} onValueChange={handlePickSource}>
                <UI.DropdownMenuLabel>Preview source</UI.DropdownMenuLabel>
                {availableSources.map((item) => {
                  const key = previewSourceKey(item);
                  const itemAddress = stripThemeParam(previewSourceAddress(item));
                  const itemTier = PREVIEW_TIER_LABEL[item.tier];
                  return (
                    <UI.DropdownMenuRadioItem key={key} value={key} className="py-1.5">
                      <span className="grid min-w-0 flex-1 gap-0.5">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate font-medium text-foreground">{item.label ?? itemTier}</span>
                          <span className="shrink-0 font-mono text-xs text-muted-foreground">{itemTier}</span>
                        </span>
                        <span className="truncate font-mono text-xs text-muted-foreground">{itemAddress}</span>
                      </span>
                    </UI.DropdownMenuRadioItem>
                  );
                })}
              </UI.DropdownMenuRadioGroup>
            </UI.DropdownMenuContent>
          </UI.DropdownMenu>
        </div>
      </header>
      <div
        role="status"
        aria-live="polite"
        aria-label="Preview status"
        data-slot="preview-live-status"
        className="sr-only"
      >
        {liveStatus}
      </div>
      {unavailable || !framed ? (
        <div className="flex min-h-0 flex-1 items-center justify-center p-4" data-slot="preview-unavailable">
          <UI.Empty className="max-w-sm rounded-xl border border-dashed border-border bg-background/60 py-6">
            <UI.EmptyHeader>
              <UI.EmptyTitle className="type-display text-base">Preview unavailable</UI.EmptyTitle>
              <UI.EmptyDescription>
                {tierLabel} ({address}) cannot be loaded right now. Pick another source or press Reload.
              </UI.EmptyDescription>
            </UI.EmptyHeader>
          </UI.Empty>
        </div>
      ) : (
        <iframe
          ref={iframeRef}
          title={resolvedTitle}
          key={`${framed}:${reloadSeq}`}
          src={framed}
          sandbox="allow-scripts"
          onError={() => {
            setUnavailable(true);
            setLiveStatus("Unavailable");
          }}
          className="min-h-0 w-full flex-1 border-0 bg-background"
          data-slot="app-preview"
        />
      )}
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
    </section>
  );
}
