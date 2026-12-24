import {
  ROLE_ASSIGNMENTS,
  createRuleRouter,
  isWorkflowStep,
  validateSurface,
  type CanvasId,
  type DataModel,
  type DeviceRole,
  type Surface,
  type WorkflowStep,
} from "@p10ns11y/sdk";
import { MicIcon, XIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type Ref } from "react";
import { cn } from "@/lib/utils";
import {
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Segmented,
  SwitchField,
  Textarea,
} from "@/ui";
import { SurfaceView, type SurfaceAction, type SurfaceFlags } from "./SurfaceView";

export type RunTurn = {
  index: number;
  prompt: string;
  messages: { id: string; text: string }[];
  surfaces: ShownSurface[];
};
export type HarnessCard = {
  id: string;
  label: string;
  place: string;
  detail: string;
  reach: "live" | "installed" | "signed-out" | "missing" | "replay";
  reason: string;
  role: "visual" | "engineering" | "review" | null;
};
export const PULLS_URL = "https://github.com/p10ns11y/visualizer/pulls";
const ROLE_NAME = { visual: "Visual", engineering: "Engineering", review: "Review" } as const;
const REACH_LABEL = {
  live: "Live",
  installed: "Sign-in unknown",
  "signed-out": "Not signed in",
  replay: "Replay",
} as const;
const REACH_GEM = {
  live: "emerald",
  installed: "citrine",
  "signed-out": "ruby",
  missing: "onyx",
  replay: "pearl",
} as const;
const CANVASES = [
  { value: "workflow", label: "Graph" },
  { value: "decisions", label: "Decisions" },
  { value: "preview", label: "Built page" },
] as const;
const BUILTIN_SURFACES: ReadonlySet<string> = new Set(["workflow", "decisions", "preview"]);

type ShownSurface = Surface | { surfaceId: string; rejectReason: string };

function shownSurfaces(items: readonly ShownSurface[]): ShownSurface[] {
  return items.map((item) => {
    if ("rejectReason" in item && item.rejectReason) return item;
    const live = item as Surface;
    const res = validateSurface({
      type: "A2UI_SURFACE",
      surfaceId: live.surfaceId,
      rootId: live.rootId,
      nodes: live.nodes,
      ...(live.dataModel !== undefined ? { dataModel: live.dataModel } : {}),
    });
    return res.ok ? res.surface : { surfaceId: item.surfaceId || "rejected-surface", rejectReason: res.detail };
  });
}

function admittedOnly(items: readonly ShownSurface[]): Surface[] {
  return items.filter((item): item is Surface => !("rejectReason" in item));
}

function surfaceLabel(surfaceId: string): string {
  const clean = surfaceId.replace(/[-_]+/g, " ").trim();
  return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : surfaceId;
}

export const ARTIFACT_SANDBOX = "allow-scripts";

function formatOwnership(owns: string, transport?: string): string {
  return [owns, transport]
    .map((part) => part?.trim().replace(/\.+$/, "") ?? "")
    .filter(Boolean)
    .join(". ")
    .replace(/([^.])$/, "$1.");
}

export function HarnessPicker({ cards, onStart }: { cards: readonly HarnessCard[]; onStart: (id: string) => void }) {
  const body = (c: HarnessCard, click: boolean) => (
    <>
      <span className="flex w-full min-w-0 flex-wrap items-center justify-between gap-1.5">
        <span className={cn("min-w-0 font-medium break-words", !click && "text-sm")}>{c.label}</span>
        <Badge
          variant="outline"
          data-gem={REACH_GEM[c.reach]}
          className="shrink-0 gap-1.5 border-gem/45 bg-gem-wash/60 text-foreground"
        >
          <span className="size-1.5 rounded-full bg-gem" aria-hidden="true" />
          {c.reach === "missing"
            ? c.reason.includes("mac-mini")
              ? "Not this machine"
              : "Not installed"
            : REACH_LABEL[c.reach]}
        </Badge>
      </span>
      <span className={cn("text-xs text-muted-foreground break-words", click && "font-normal")}>{c.place}</span>
      <span className={cn("text-xs break-words", click && "font-normal")}>{c.detail}</span>
      {c.reach === "live" ? null : (
        <span className={cn("text-xs text-muted-foreground break-words", click && "font-normal")}>{c.reason}</span>
      )}
    </>
  );
  return (
    <div className="grid min-w-0 gap-4">
      <div className="grid min-w-0 gap-2 @xl:grid-cols-2">
        {cards.map((c) =>
          c.reach === "live" || c.reach === "installed" ? (
            <Button
              key={c.id}
              variant="outline"
              className="h-auto min-h-11 w-full min-w-0 flex-col items-start gap-1 overflow-hidden px-3 py-3 text-left whitespace-normal"
              onClick={() => onStart(c.id)}
            >
              {body(c, true)}
            </Button>
          ) : (
            <div
              key={c.id}
              className="grid min-h-11 min-w-0 gap-1 overflow-hidden rounded-lg border px-3 py-3 text-left"
            >
              {body(c, false)}
            </div>
          ),
        )}
      </div>
      <div className="min-w-0 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="type-eyebrow pb-2 text-left">Role routing</caption>
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="py-1 pr-3 font-medium">Role</th>
              <th className="py-1 pr-3 font-medium">Target</th>
              <th className="py-1 font-medium">Owns</th>
            </tr>
          </thead>
          <tbody>
            {ROLE_ASSIGNMENTS.map((row) => (
              <tr key={row.role} className="border-t align-top">
                <th className="py-2 pr-3 font-medium">{ROLE_NAME[row.role]}</th>
                <td className="py-2 pr-3">{row.targetLabel}</td>
                <td className="py-2 text-muted-foreground">{formatOwnership(row.owns, row.transport)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export const PromptBox = ({
  value,
  onValueChange,
  onRun,
  fieldRef,
  label = "Prompt",
  action = "Run",
  voiceOpen = false,
  onVoiceToggle,
  voiceButtonRef,
}: {
  value: string;
  onValueChange: (v: string) => void;
  onRun: () => void;
  fieldRef?: Ref<HTMLTextAreaElement>;
  label?: string;
  action?: string;
  voiceOpen?: boolean;
  onVoiceToggle?: () => void;
  voiceButtonRef?: Ref<HTMLButtonElement>;
}) => (
  <div className="grid gap-3">
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Textarea ref={fieldRef} value={value} onValueChange={onValueChange} />
    </Field>
    <div className="flex items-center justify-end gap-2">
      {onVoiceToggle ? (
        <Button
          ref={voiceButtonRef}
          variant={voiceOpen ? "secondary" : "outline"}
          size="icon"
          type="button"
          className="min-h-11 min-w-11 rounded-full"
          aria-label={voiceOpen ? "Close voice dock" : "Open voice dock"}
          aria-pressed={voiceOpen}
          onClick={onVoiceToggle}
        >
          <MicIcon className="size-4" />
        </Button>
      ) : null}
      <Button className="min-h-11" onClick={onRun} disabled={!value.trim().length}>
        {action}
      </Button>
    </div>
  </div>
);

function currentStep(surface?: Surface): WorkflowStep {
  const steps = surface?.nodes.filter((n) => n.component === "Step") ?? [];
  if (steps.some((n) => n.props.status === "failed")) return "planning";
  const running = steps.find((n) => n.props.status === "running");
  if (running) return isWorkflowStep(running.id) ? running.id : "planning";
  return steps.length > 0 && !steps.some((n) => n.props.status === "pending") ? "done" : "planning";
}

const PullRow = ({ text }: { text: string }) => (
  <div className="flex flex-wrap items-center justify-between gap-3">
    <p className="text-sm text-muted-foreground">{text}</p>
    <a className="text-sm font-medium underline underline-offset-4" href={PULLS_URL} target="_blank" rel="noreferrer">
      Open pull requests
    </a>
  </div>
);

type Props = {
  surfaces: ShownSurface[];
  messages: { id: string; text: string }[];
  turns?: RunTurn[];
  prompt: string;
  full?: boolean;
  deviceRole?: DeviceRole;
  approval?: Surface;
  onAction: (a: SurfaceAction, surfaceId: string) => void;
  dataModels?: Record<string, DataModel>;
  onDataModel?: (surfaceId: string, next: DataModel) => void;
};

export function RunWorkspace({
  surfaces,
  messages,
  turns = [],
  prompt,
  full,
  deviceRole = "desktop",
  approval,
  onAction,
  dataModels = {},
  onDataModel,
}: Props) {
  const liveSurfaces = useMemo(() => shownSurfaces(surfaces), [surfaces]);
  const validSurfaces = useMemo(() => admittedOnly(liveSurfaces), [liveSurfaces]);
  const byId = (id: string) => validSurfaces.find((s) => s.surfaceId === id);
  const shownById = (id: string) => liveSurfaces.find((s) => s.surfaceId === id);
  const [workflow, decisions, preview] = [byId("workflow"), byId("decisions"), byId("preview")];
  const customSurfaces = liveSurfaces.filter((s) => !BUILTIN_SURFACES.has(s.surfaceId));
  const step = currentStep(workflow);
  const plan = useMemo(() => createRuleRouter().route({ prompt, step }), [prompt, step]);
  const [pin, setPin] = useState<CanvasId | null>(null);
  const [tracked, setTracked] = useState(step);
  const [plainDiff, setPlainDiff] = useState(true);
  const [affected, setAffected] = useState(true);
  const [artifactHtml, setArtifactHtml] = useState<string | null>(null);
  const logRef = useRef<HTMLOListElement>(null);
  if (tracked !== step) {
    setTracked(step);
    setPin(null);
  }
  const canvas = pin ?? plan.canvas;
  useEffect(() => {
    if (logRef.current && messages.length > 0) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [messages.length]);

  const act = (action: SurfaceAction, surfaceId: string) => {
    if (action.name === "open_artifact") {
      const target = byId(surfaceId) ?? preview;
      const page = target?.nodes.find((n) => n.component === "Artifact");
      if (page?.component === "Artifact") setArtifactHtml(page.props.html);
      return;
    }
    onAction(action, surfaceId);
  };
  const show = (s: ShownSurface, flags?: SurfaceFlags) => (
    <SurfaceView
      surface={s}
      flags={flags}
      deviceRole={deviceRole}
      dataModel={"rejectReason" in s ? undefined : dataModels[s.surfaceId]}
      onDataModelChange={"rejectReason" in s ? undefined : (_path, _value, next) => onDataModel?.(s.surfaceId, next)}
      onAction={(a) => act(a, s.surfaceId)}
    />
  );
  const artifact = preview?.nodes.find((n) => n.component === "Artifact");
  const schematic = preview?.nodes.find((n) => n.component === "Schematic");
  const openBtn = preview?.nodes.find((n) => n.component === "Button" && n.props.label === "Open in a new tab");

  return (
    <div className={cn("grid min-h-0 flex-1 gap-4", full && "run-split-full")}>
      <div className="grid min-h-0 content-start gap-4 overflow-auto pr-1">
        {turns.map((turn) => {
          const turnLive = shownSurfaces(turn.surfaces);
          const wf = admittedOnly(turnLive).find((s) => s.surfaceId === "workflow");
          const turnCustom = turnLive.filter((s) => !BUILTIN_SURFACES.has(s.surfaceId));
          return (
            <section key={turn.index} aria-label={`Turn ${turn.index}`} className="grid gap-3 rounded-xl border p-3">
              <h3 className="type-display text-lg">Turn {turn.index}</h3>
              <p
                data-gem="garnet"
                className="rounded-lg border-l-2 border-l-gem bg-gem-wash/35 px-3 py-1.5 text-sm text-foreground"
              >
                {turn.prompt}
              </p>
              {wf ? show(wf) : null}
              {turnCustom.map((s) => (
                <div key={s.surfaceId} data-surface={s.surfaceId} className="min-w-0">
                  {show(s)}
                </div>
              ))}
            </section>
          );
        })}
        {turns.length > 0 ? (
          <div className="grid gap-2">
            <h3 className="font-heading text-lg font-medium">Turn {turns.length + 1}</h3>
            {prompt ? <p className="text-sm">{prompt}</p> : null}
          </div>
        ) : null}
        <Segmented label="Run canvas" value={canvas} options={CANVASES} onChange={setPin} />
        {canvas === "workflow" ? (
          workflow ? (
            show(workflow)
          ) : shownById("workflow") ? (
            show(shownById("workflow") as ShownSurface)
          ) : customSurfaces.length === 0 ? (
            <p className="text-sm text-muted-foreground">The graph appears when the run starts.</p>
          ) : null
        ) : null}
        {canvas === "decisions" ? (
          <div className="grid gap-3">
            <PullRow text="Only the decision documents that changed. Code stays on the pull request." />
            {decisions ? (
              show(decisions, { lines: true })
            ) : (
              <p className="text-sm text-muted-foreground">Documents appear when the run extracts them.</p>
            )}
          </div>
        ) : null}
        {canvas === "preview" ? (
          <section className="grid gap-4" aria-label="App preview">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <SwitchField label="Plain diff" checked={plainDiff} onCheckedChange={setPlainDiff} />
              <SwitchField label="Affected area" checked={affected} onCheckedChange={setAffected} />
            </div>
            <div className="preview-frame-h relative min-h-80 overflow-auto rounded-xl border bg-card">
              {artifact?.component === "Artifact" ? (
                <iframe
                  title={artifact.props.title}
                  sandbox={ARTIFACT_SANDBOX}
                  srcDoc={artifact.props.html}
                  className="absolute inset-0 h-full w-full border-0 bg-background"
                />
              ) : (
                <div className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">
                  The built page appears here when the run finishes.
                </div>
              )}
              {affected && preview && schematic ? show({ ...preview, rootId: schematic.id }, { regions: true }) : null}
            </div>
            <PullRow text="Code stays on the pull request." />
            {openBtn && preview ? show({ ...preview, rootId: openBtn.id }) : null}
            {plainDiff && decisions ? show(decisions, { lines: true }) : null}
          </section>
        ) : null}
        {customSurfaces.length > 0 ? (
          <div data-slot="dynamic-surfaces" className="grid min-w-0 gap-3">
            {customSurfaces.map((s) => (
              <section
                key={s.surfaceId}
                data-surface={s.surfaceId}
                aria-label={surfaceLabel(s.surfaceId)}
                className="grid min-w-0 gap-3 rounded-xl border border-border bg-card p-3"
              >
                {show(s)}
              </section>
            ))}
          </div>
        ) : null}
      </div>
      <aside
        aria-label="Harness log"
        tabIndex={0}
        className="grid min-h-40 content-start gap-3 overflow-auto rounded-xl bg-muted/50 p-3"
      >
        <h3 className="type-eyebrow">Harness log</h3>
        <ol
          ref={logRef}
          tabIndex={0}
          aria-label="Agent log"
          className="grid max-h-80 gap-2 overflow-auto rounded-lg focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none lg:max-h-none"
        >
          {!messages.length ? <li className="text-sm text-muted-foreground">The harness log streams here.</li> : null}
          {messages.map((m) => (
            <li
              key={m.id}
              data-gem="aquamarine"
              className="type-log rounded-lg border-l-2 border-l-gem bg-background px-3 py-2 text-foreground break-words whitespace-pre-wrap"
            >
              {m.text.trim()}
            </li>
          ))}
        </ol>
        {approval ? show(approval) : null}
      </aside>
      <Dialog open={artifactHtml !== null} onOpenChange={(open) => !open && setArtifactHtml(null)}>
        <DialogContent showCloseButton={false} className="flex h-dvh w-full max-w-4xl flex-col gap-3 sm:max-w-4xl">
          <DialogHeader className="flex-row items-center justify-between gap-2">
            <DialogTitle>Built page</DialogTitle>
            <DialogClose
              render={
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 gap-1.5 rounded-lg px-2"
                  aria-label="Esc, close built page"
                />
              }
            >
              <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono">Esc</kbd>
              <XIcon className="size-3.5" aria-hidden="true" />
            </DialogClose>
          </DialogHeader>
          <DialogDescription className="sr-only">Sandboxed preview of the built page.</DialogDescription>
          {artifactHtml !== null ? (
            <iframe
              title="Built page preview"
              sandbox={ARTIFACT_SANDBOX}
              srcDoc={artifactHtml}
              className="min-h-0 w-full flex-1 rounded-xl border border-border bg-background"
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
