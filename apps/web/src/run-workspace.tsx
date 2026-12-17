import { Segmented } from "@/components/segmented";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { ROLE_ASSIGNMENTS, createRuleRouter, isWorkflowStep, type CanvasId, type DeviceRole, type Surface, type WorkflowStep } from "@p10ns11y/sdk";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { useEffect, useMemo, useRef, useState, type Ref } from "react";
import { SurfaceView, type SurfaceAction, type SurfaceFlags } from "./surface-view";

export type RunTurn = {
  index: number;
  prompt: string;
  messages: { id: string; text: string }[];
  surfaces: Surface[];
};

export const PULLS_URL = "https://github.com/p10ns11y/visualizer/pulls";

export type HarnessCard = {
  id: string;
  label: string;
  place: string;
  detail: string;
  reach: "live" | "installed" | "signed-out" | "missing" | "replay";
  reason: string;
  role: "visual" | "engineering" | "review" | null;
};

export function openHtml(html: string): void {
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  window.open(url, "_blank", "noopener,noreferrer");
}

function roleName(role: (typeof ROLE_ASSIGNMENTS)[number]["role"]): string {
  switch (role) {
    case "visual":
      return "Visual";
    case "engineering":
      return "Engineering";
    case "review":
      return "Review";
    default: {
      const exhaustive: never = role;
      return exhaustive;
    }
  }
}

export function RoleTable() {
  return (
    <table className="w-full text-left text-sm">
      <caption className="mb-2 text-left text-xs font-medium tracking-wide text-muted-foreground uppercase">Role routing</caption>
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
            <th className="py-2 pr-3 font-medium">{roleName(row.role)}</th>
            <td className="py-2 pr-3">{row.targetLabel}</td>
            <td className="py-2 text-muted-foreground">
              {row.owns}
              {row.transport ? `. ${row.transport}.` : ""}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function reachBadge(card: HarnessCard): string {
  switch (card.reach) {
    case "live":
      return "Live";
    case "installed":
      return "Sign-in unknown";
    case "signed-out":
      return "Not signed in";
    case "missing":
      return card.reason.includes("mac-mini") ? "Not this machine" : "Not installed";
    case "replay":
      return "Replay";
    default: {
      const exhaustive: never = card.reach;
      return exhaustive;
    }
  }
}

export function HarnessPicker({
  cards,
  onStart,
  onReplay,
}: {
  cards: readonly HarnessCard[];
  onStart: (id: string) => void;
  onReplay: () => void;
}) {
  return (
    <div className="grid gap-4">
      <div className="grid gap-2 sm:grid-cols-2">
        {cards.map((card) =>
          card.reach === "live" || card.reach === "installed" ? (
            <Button
              key={card.id}
              variant="outline"
              className="h-auto min-h-11 w-full flex-col items-start gap-1 px-3 py-3 text-left whitespace-normal"
              onClick={() => onStart(card.id)}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className="font-medium">{card.label}</span>
                <Badge variant={card.reach === "live" ? "default" : "secondary"}>{reachBadge(card)}</Badge>
              </span>
              <span className="text-xs font-normal text-muted-foreground">{card.place}</span>
              <span className="text-xs font-normal">{card.detail}</span>
              {card.reach === "live" ? null : <span className="text-xs font-normal text-muted-foreground">{card.reason}</span>}
            </Button>
          ) : (
            <div key={card.id} className="grid min-h-11 gap-1 rounded-lg border px-3 py-3 text-left">
              <span className="flex w-full items-center justify-between gap-2">
                <span className="text-sm font-medium">{card.label}</span>
                <Badge variant={card.reach === "signed-out" ? "destructive" : "outline"}>{reachBadge(card)}</Badge>
              </span>
              <span className="text-xs text-muted-foreground">{card.place}</span>
              <span className="text-xs">{card.detail}</span>
              <span className="text-xs text-muted-foreground">{card.reason}</span>
            </div>
          ),
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Replay plays a recorded run. It does not start Claude, Grok or Gemini.</p>
        <Button variant="outline" className="min-h-11" onClick={onReplay}>
          Replay
        </Button>
      </div>
      <RoleTable />
    </div>
  );
}

export function PromptBox({
  value,
  onValueChange,
  onRun,
  fieldRef,
  label = "Prompt",
  action = "Run",
}: {
  value: string;
  onValueChange: (value: string) => void;
  onRun: () => void;
  fieldRef?: Ref<HTMLTextAreaElement>;
  label?: string;
  action?: string;
}) {
  return (
    <div className="grid gap-3">
      <Field>
        <FieldLabel>{label}</FieldLabel>
        <Textarea ref={fieldRef} value={value} onValueChange={onValueChange} />
      </Field>
      <div className="flex justify-end">
        <Button className="min-h-11" onClick={onRun} disabled={value.trim().length === 0}>
          {action}
        </Button>
      </div>
    </div>
  );
}

function Setting({ label, checked, onCheckedChange }: { label: string; checked: boolean; onCheckedChange: (checked: boolean) => void }) {
  return (
    <div className="flex min-h-11 items-center gap-3 text-sm font-medium">
      <span>{label}</span>
      <Switch
        aria-label={label}
        checked={checked}
        onCheckedChange={onCheckedChange}
        className="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border border-border bg-muted p-0.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:bg-primary"
      >
        <SwitchThumb className="pointer-events-none block size-6 rounded-full bg-card shadow-sm transition-transform data-checked:translate-x-5 rtl:data-checked:-translate-x-5" />
      </Switch>
    </div>
  );
}

function currentStep(surface: Surface | undefined): WorkflowStep {
  const steps = surface?.nodes.filter((node) => node.component === "Step") ?? [];
  const failed = steps.some((node) => node.component === "Step" && node.props.status === "failed");
  if (failed) return "planning";
  const running = steps.find((node) => node.component === "Step" && node.props.status === "running");
  if (running && running.component === "Step" && isWorkflowStep(running.id)) return running.id;
  if (running) return "planning";
  const waiting = steps.some((node) => node.component === "Step" && node.props.status === "pending");
  if (steps.length > 0 && !waiting) return "done";
  return "planning";
}

function rooted(surface: Surface, rootId: string): Surface {
  return { ...surface, rootId };
}

function PullLink() {
  return (
    <a className="text-sm font-medium underline underline-offset-4" href={PULLS_URL} target="_blank" rel="noreferrer">
      Open pull requests
    </a>
  );
}

function PreviewPane({
  preview,
  decisions,
  plainDiff,
  affected,
  deviceRole,
  onPlainDiff,
  onAffected,
  onAction,
}: {
  preview?: Surface;
  decisions?: Surface;
  plainDiff: boolean;
  affected: boolean;
  deviceRole: DeviceRole;
  onPlainDiff: (checked: boolean) => void;
  onAffected: (checked: boolean) => void;
  onAction: (action: SurfaceAction, surfaceId: string) => void;
}) {
  const artifact = preview?.nodes.find((node) => node.component === "Artifact");
  const schematic = preview?.nodes.find((node) => node.component === "Schematic");
  const open = preview?.nodes.find((node) => node.component === "Button" && node.props.label === "Open in a new tab");
  return (
    <section className="grid gap-4" aria-label="App preview">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Setting label="Plain diff" checked={plainDiff} onCheckedChange={onPlainDiff} />
        <Setting label="Affected area" checked={affected} onCheckedChange={onAffected} />
      </div>
      <div className="relative h-[min(68vh,560px)] min-h-80 overflow-auto rounded-xl border bg-card">
        {artifact && artifact.component === "Artifact" ? (
          <iframe title={artifact.props.title} sandbox="allow-same-origin" srcDoc={artifact.props.html} className="absolute inset-0 h-full w-full border-0 bg-background" />
        ) : (
          <div className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">The built page appears here when the run finishes.</div>
        )}
        {affected && preview && schematic ? (
          <SurfaceView surface={rooted(preview, schematic.id)} flags={{ regions: true }} deviceRole={deviceRole} onAction={(action) => onAction(action, preview.surfaceId)} />
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Code stays on the pull request.</p>
        <PullLink />
      </div>
      {open && preview ? <SurfaceView surface={rooted(preview, open.id)} deviceRole={deviceRole} onAction={(action) => onAction(action, preview.surfaceId)} /> : null}
      {plainDiff && decisions ? (
        <SurfaceView surface={decisions} flags={{ lines: true } satisfies SurfaceFlags} deviceRole={deviceRole} onAction={(action) => onAction(action, decisions.surfaceId)} />
      ) : null}
    </section>
  );
}

export function RunWorkspace({
  surfaces,
  messages,
  turns = [],
  prompt,
  full,
  deviceRole = "desktop",
  approval,
  onAction,
}: {
  surfaces: Surface[];
  messages: { id: string; text: string }[];
  turns?: RunTurn[];
  prompt: string;
  full?: boolean;
  deviceRole?: DeviceRole;
  approval?: Surface;
  onAction: (action: SurfaceAction, surfaceId: string) => void;
}) {
  const workflow = surfaces.find((surface) => surface.surfaceId === "workflow");
  const decisions = surfaces.find((surface) => surface.surfaceId === "decisions");
  const preview = surfaces.find((surface) => surface.surfaceId === "preview");
  const step = currentStep(workflow);
  const plan = useMemo(() => createRuleRouter().route({ prompt, step }), [prompt, step]);
  const [pin, setPin] = useState<CanvasId | null>(null);
  const [tracked, setTracked] = useState(step);
  const [plainDiff, setPlainDiff] = useState(true);
  const [affected, setAffected] = useState(true);
  const logRef = useRef<HTMLOListElement>(null);
  if (tracked !== step) {
    setTracked(step);
    setPin(null);
  }
  const canvas = pin ?? plan.canvas;

  const logLength = messages.length;
  useEffect(() => {
    const node = logRef.current;
    if (!node || logLength === 0) return;
    node.scrollTop = node.scrollHeight;
  }, [logLength]);

  function act(action: SurfaceAction, surfaceId: string) {
    if (action.name === "open_artifact") {
      const page = preview?.nodes.find((node) => node.component === "Artifact");
      if (page && page.component === "Artifact") openHtml(page.props.html);
      return;
    }
    onAction(action, surfaceId);
  }

  return (
    <div className={cn("grid min-h-0 flex-1 gap-4", full && "lg:grid-cols-[minmax(0,1fr)_22rem]")}>
      <div className="grid min-h-0 content-start gap-4 overflow-auto pr-1">
        {turns.map((turn) => {
          const workflow = turn.surfaces.find((surface) => surface.surfaceId === "workflow");
          return (
            <section key={turn.index} aria-label={`Turn ${turn.index}`} className="grid gap-3 rounded-xl border p-3">
              <h3 className="font-heading text-lg font-medium">Turn {turn.index}</h3>
              <p className="text-sm">{turn.prompt}</p>
              {workflow ? <SurfaceView surface={workflow} deviceRole={deviceRole} onAction={(action) => act(action, workflow.surfaceId)} /> : null}
            </section>
          );
        })}
        {turns.length > 0 ? (
          <div className="grid gap-2">
            <h3 className="font-heading text-lg font-medium">Turn {turns.length + 1}</h3>
            {prompt ? <p className="text-sm">{prompt}</p> : null}
          </div>
        ) : null}
        <Segmented
          label="Run canvas"
          value={canvas}
          options={[
            { value: "workflow", label: "Graph" },
            { value: "decisions", label: "Decisions" },
            { value: "preview", label: "Built page" },
          ]}
          onChange={setPin}
        />
        {canvas === "workflow" ? (
          workflow ? (
            <SurfaceView surface={workflow} deviceRole={deviceRole} onAction={(action) => act(action, workflow.surfaceId)} />
          ) : (
            <p className="text-sm text-muted-foreground">The graph appears when the run starts.</p>
          )
        ) : null}
        {canvas === "decisions" ? (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">Only the decision documents that changed. Code stays on the pull request.</p>
              <PullLink />
            </div>
            {decisions ? (
              <SurfaceView surface={decisions} flags={{ lines: true }} deviceRole={deviceRole} onAction={(action) => act(action, decisions.surfaceId)} />
            ) : (
              <p className="text-sm text-muted-foreground">Documents appear when the run extracts them.</p>
            )}
          </div>
        ) : null}
        {canvas === "preview" ? (
          <PreviewPane
            preview={preview}
            decisions={decisions}
            plainDiff={plainDiff}
            affected={affected}
            deviceRole={deviceRole}
            onPlainDiff={setPlainDiff}
            onAffected={setAffected}
            onAction={act}
          />
        ) : null}
      </div>
      <aside aria-label="Harness log" className="grid min-h-40 content-start gap-3 overflow-auto rounded-xl bg-muted/50 p-3">
        <h3 className="text-sm font-medium">Harness log</h3>
        <ol ref={logRef} className="grid max-h-80 gap-2 overflow-auto text-sm lg:max-h-none">
          {messages.length === 0 ? <li className="text-muted-foreground">The harness log streams here.</li> : null}
          {messages.map((message) => (
            <li key={message.id} className="rounded-lg bg-background px-3 py-2 break-words whitespace-pre-wrap">
              {message.text.trim()}
            </li>
          ))}
        </ol>
        {approval ? <SurfaceView surface={approval} deviceRole={deviceRole} onAction={(action) => act(action, approval.surfaceId)} /> : null}
      </aside>
    </div>
  );
}
