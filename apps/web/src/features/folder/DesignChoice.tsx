import { DESIGN_LIBRARIES, addLibrary, isFigmaUrl, type FolderSource } from "@p10ns11y/sdk";
import { CheckIcon, ExternalLinkIcon, PenToolIcon, LayersIcon, PlusIcon, RefreshCwIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import * as UI from "@/ui";

// Open folder (VIS-17): the Design tab for a codebase with no design files yet.
// Pick a design-system library, link a Figma file, use .elyx, or None (the general renderer).

export function DesignChoice({
  folder,
  onChoose,
  onRescan,
  rescanning,
}: {
  folder: FolderSource;
  onChoose: (patch: Partial<FolderSource>) => void;
  onRescan: () => void;
  rescanning: boolean;
}) {
  const [extra, setExtra] = useState("");
  const [figma, setFigma] = useState(folder.figmaUrl ?? "");
  const [figmaError, setFigmaError] = useState("");
  const known = DESIGN_LIBRARIES.map((lib) => lib.label);
  const listed = [...known, ...folder.libraries.filter((lib) => !known.includes(lib))];
  const detected = new Set(folder.detected);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3 sm:p-5" data-slot="design-choice">
      <div className="mx-auto grid w-full max-w-3xl gap-4">
        <header className="grid gap-1">
          <p className="type-eyebrow">Design source</p>
          <h2 className="type-display text-xl text-balance sm:text-2xl">How should Design show {folder.name}?</h2>
          <p className="text-sm text-muted-foreground">
            No design files were found. Preview, System, and the Agent work either way.
          </p>
        </header>

        <section aria-labelledby="design-libraries" className="grid gap-2">
          <h3 id="design-libraries" className="type-ui-label flex items-center gap-1.5 text-sm">
            <LayersIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            Design-system library
          </h3>
          <ul className="flex flex-wrap gap-1.5" aria-label="Libraries">
            {listed.map((lib) => {
              const chosen = folder.design === "library" && folder.library === lib;
              return (
                <li key={lib} className="min-w-0">
                  <UI.Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-pressed={chosen}
                    className={cn(
                      "max-w-full gap-1.5 rounded-full max-sm:min-h-11",
                      chosen && "border-ring bg-accent text-accent-foreground",
                    )}
                    onClick={() => onChoose({ design: "library", library: lib })}
                  >
                    {chosen ? <CheckIcon aria-hidden="true" /> : null}
                    <span className="truncate">{lib}</span>
                    {detected.has(lib) ? (
                      <UI.Badge variant="secondary" className="text-micro">
                        in package.json
                      </UI.Badge>
                    ) : null}
                  </UI.Button>
                </li>
              );
            })}
          </ul>
          <form
            className="flex min-w-0 gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const name = extra.trim();
              if (!name) return;
              onChoose({ libraries: addLibrary(folder.libraries, name) });
              setExtra("");
            }}
          >
            <UI.Input
              aria-label="Add a library"
              placeholder="Add a library"
              value={extra}
              maxLength={32}
              onChange={(event) => setExtra(event.target.value)}
              className="min-w-0 flex-1 max-sm:min-h-11"
            />
            <UI.Button
              type="submit"
              variant="outline"
              size="sm"
              className="shrink-0 gap-1.5 max-sm:min-h-11"
              disabled={!extra.trim()}
            >
              <PlusIcon aria-hidden="true" />
              Add
            </UI.Button>
          </form>
        </section>

        <div className="grid gap-3 sm:grid-cols-2">
          <section
            aria-labelledby="design-figma"
            className="grid content-start gap-2 rounded-xl border border-border p-3"
          >
            <h3 id="design-figma" className="type-ui-label flex items-center gap-1.5 text-sm">
              <PenToolIcon className="size-4 text-muted-foreground" aria-hidden="true" />
              Figma file
            </h3>
            <form
              className="grid gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (!isFigmaUrl(figma)) {
                  setFigmaError("Paste a figma.com file or design link.");
                  return;
                }
                setFigmaError("");
                onChoose({ design: "figma", figmaUrl: figma.trim() });
              }}
            >
              <UI.Input
                aria-label="Figma file link"
                placeholder="https://www.figma.com/design/…"
                value={figma}
                onChange={(event) => setFigma(event.target.value)}
                className="min-w-0 max-sm:min-h-11"
                aria-invalid={figmaError ? true : undefined}
              />
              {figmaError ? (
                <p className="text-xs text-destructive" role="status">
                  {figmaError}
                </p>
              ) : null}
              <UI.Button type="submit" variant="outline" size="sm" className="justify-self-start max-sm:min-h-11">
                Import Figma link
              </UI.Button>
            </form>
          </section>

          <section
            aria-labelledby="design-elyx"
            className="grid content-start gap-2 rounded-xl border border-border p-3"
          >
            <h3 id="design-elyx" className="type-ui-label text-sm">
              Elyx design files
            </h3>
            <p className="text-xs text-muted-foreground">
              Add <code className="type-mono-num">.elyx</code> screens to this folder, then rescan. They open here.
            </p>
            <UI.Button
              type="button"
              variant="outline"
              size="sm"
              className="justify-self-start gap-1.5 max-sm:min-h-11"
              onClick={onRescan}
              disabled={rescanning}
            >
              <RefreshCwIcon
                aria-hidden="true"
                className={cn(rescanning && "animate-spin motion-reduce:animate-none")}
              />
              {rescanning ? "Rescanning…" : "Rescan for .elyx"}
            </UI.Button>
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <p className="min-w-0 text-xs text-muted-foreground">
            None keeps the general renderer: sketches, notes, and Agent drafts.
          </p>
          <UI.Button
            type="button"
            variant="ghost"
            size="sm"
            className="max-sm:min-h-11"
            onClick={() => onChoose({ design: "none" })}
          >
            None, continue
          </UI.Button>
        </div>
      </div>
    </div>
  );
}

/** Design tab after a Figma link was imported. */
export function FigmaLinked({ folder, onChange }: { folder: FolderSource; onChange: () => void }) {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center p-4" data-slot="design-figma">
      <UI.Card className="w-full max-w-md">
        <UI.CardHeader>
          <UI.CardTitle className="type-display flex items-center gap-2 text-lg">
            <PenToolIcon className="size-5 text-muted-foreground" aria-hidden="true" />
            Figma file linked
          </UI.CardTitle>
          <UI.CardDescription className="break-all">{folder.figmaUrl}</UI.CardDescription>
        </UI.CardHeader>
        <UI.CardContent className="flex flex-wrap gap-2">
          <UI.Button
            variant="outline"
            size="sm"
            className="gap-1.5 max-sm:min-h-11"
            render={<a href={folder.figmaUrl} target="_blank" rel="noreferrer noopener" />}
          >
            <ExternalLinkIcon aria-hidden="true" />
            Open in Figma
          </UI.Button>
          <UI.Button variant="ghost" size="sm" className="max-sm:min-h-11" onClick={onChange}>
            Change design source
          </UI.Button>
        </UI.CardContent>
      </UI.Card>
    </div>
  );
}
