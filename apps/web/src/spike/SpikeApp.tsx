/**
 * [SPIKE] One product shell that sweeps all 37 open issues.
 * Layout: header (flow, surface, save, ⌘K) · left nav · view · right Agent panel · centered voice dock.
 * Everything is mocked in ./fixtures and ./state; nothing reaches a runner.
 */
import { useEffect, useState } from "react";
import {
  Badge,
  Button,
  CommandMenu,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  LiveActivity,
  ResizeHandle,
  SaveState,
  Segmented,
  StatusDot,
  ToastStack,
  type Command,
} from "@/ui";
import { AgentPanel } from "./AgentPanel";
import { FLOWS, VIEWS, type ViewId } from "./fixtures";
import { MobileCompanion } from "./MobileCompanion";
import { SpikeProvider, useSpike, type Surface } from "./state";
import { VoiceDock } from "./VoiceDock";
import { CanvasView } from "./views/CanvasView";
import { FlowView } from "./views/FlowView";
import { HandoffView } from "./views/HandoffView";
import { PreviewView } from "./views/PreviewView";
import { SandboxView } from "./views/SandboxView";
import { StartView } from "./views/StartView";
import { OpsView } from "./views/OpsView";
import { TraceView } from "./views/TraceView";

type IssueTarget = ViewId | "agent" | "voice" | "header" | "wait";

export const ISSUES: readonly { n: number; title: string; where: string; view: IssueTarget; group?: string; note?: string; ops?: "roadmap" | "security" | "provenance" | "install" | "product" | "enhancer" }[] = [
  { n: 79, title: "Starting screen: progressive disclosure", where: "Start: ghost prompt, magnet chips, More options autofill", view: "start" },
  { n: 96, title: "Tablet voice first, desktop deep work, mobile continuation", where: "Header surface switch, voice call overlay, mobile companion", view: "header" },
  { n: 109, title: "SDLC: SI, deterministic and decision layers", where: "Flow: layered loop graph", view: "flow" },
  { n: 110, title: "Agent panel as an ACP client", where: "Agent panel: harness list, ACP command, chat, tool calls", view: "agent" },
  { n: 118, title: "Model per SDLC role with traceability", where: "Flow: role → model table and lanes; Trace: waterfall", view: "flow" },
  { n: 119, title: "Bakery journey: keep the prompt, one next step", where: "Start: pinned prompt + one next step; Canvas: SI cursor", view: "start" },
  { n: 120, title: "Mock strategy: text spec, HTML mock, images for assets", where: "Canvas: Spec / HTML mock / Assets switch", view: "canvas" },
  { n: 123, title: "Annotations kept across reloads and versions", where: "Canvas: pins stored locally, anchored by element", view: "canvas" },
  { n: 131, title: "Three-flow sessions and design-system audit", where: "Header Local/Remote/Cloud, ⌘K, Consistency audit", view: "header" },
  { n: 163, title: "tui-sdk, unkernel, Adaptate v4 boundaries", where: "Agent panel → Terminal tab", view: "agent" },
  { n: 164, title: "ui-sdk agent bridge and reactive A2UI", where: "Agent chat: A2UI surface bound to a data model", view: "agent" },
  { n: 193, title: "Voice UI as a centered bottom input", where: "Bottom dock", view: "voice" },
  { n: 195, title: "Show the harness spawn command", where: "Agent panel: exact command block + Lanes tab", view: "agent" },
  { n: 198, title: "Preview iframe looks static", where: "Preview: device frame, live badge, interactions", view: "preview" },
  { n: 216, title: "Non-disableable sandbox, labeled crossings", where: "Sandbox: locked toggle, crossings, hold to revoke", view: "sandbox" },
  { n: 219, title: "Sidebar, canvas, modal and save stability", where: "Resizable nav and agent, save chip, fixed geometry", view: "header" },
  { n: 220, title: "Empty state, start flow, build parity", where: "Start: empty state, checklist, parity row", view: "start" },
  { n: 221, title: "Agent, harness connection and runtime reliability", where: "Agent panel: Connect / Connecting… / Try again", view: "agent" },
  { n: 222, title: "Handoff and export", where: "Handoff & import: pack, files, Start in agent", view: "handoff" },
  { n: 223, title: "Open folder and project import", where: "Handoff & import: folder drop, wizard", view: "handoff" },
  { n: 226, title: "Product Review Eyes", where: "Canvas: review role lens on comments", view: "canvas" },
  { n: 242, title: "Loop constraints and SI-delegated loops", where: "Flow: stepper, loop budget, approval", view: "flow" },
  { n: 243, title: "Memory and data layer", where: "Trace & memory: context window, facts, conflicts", view: "trace" },
  { n: 257, title: "Commenting mode and extension bridge", where: "Canvas: Comment mode (C), extension notes", view: "canvas" },
  { n: 258, title: "Layout prover in CI, Send to Visualizer", where: "Preview: layout prover + Send to Visualizer", view: "preview" },
  { n: 112, title: "Distribution and installation plan", where: "Runtime & Guardrails → Install: platforms, loopback default", view: "ops", group: "Runtime and product", ops: "install", note: "Collides with #216: paired tablet access is an outside crossing." },
  { n: 121, title: "Reusable HTML component library", where: "Canvas: Component library inventory", view: "canvas", group: "Canvas and review", note: "Depends on #120: the library is the shared parts of text specs and HTML mocks." },
  { n: 122, title: "Glossary with plain-English hints", where: "Start: dotted terms, hint on focus or tap", view: "start", group: "Start and journey", note: "Collides with #79: hints must stay quiet and not crowd the one-question start." },
  { n: 146, title: "Triaged roadmap, Waves 0–4", where: "Runtime & Guardrails → Roadmap", view: "ops", group: "Runtime and product", ops: "roadmap" },
  { n: 174, title: "Split public/private commit provenance", where: "Runtime & Guardrails → Provenance: public receipt vs private verdict", view: "ops", group: "Runtime and product", ops: "provenance", note: "Collides with #118: public receipts show role class only; the model stays private." },
  { n: 192, title: "Start page folder-on-disk explanation", where: "Start: plain-language folder note, info icons, Settings bottom-right", view: "start", group: "Start and journey", note: "Collides with #79 and #220: extra copy must still fit one viewport." },
  { n: 208, title: "Commercialization: open-source core, crafted paid tier", where: "Runtime & Guardrails → Product", view: "ops", group: "Runtime and product", ops: "product", note: "Grouped under #224 with #217." },
  { n: 217, title: "Open-core commercialization and three-mode parity", where: "Runtime & Guardrails → Product: inside, outside, standalone hub", view: "ops", group: "Runtime and product", ops: "product", note: "SI-optional bridge is shared with #225." },
  { n: 218, title: "Security and privacy baseline", where: "Runtime & Guardrails → Security: microphone, sandbox, labeled outside, forensic trace", view: "ops", group: "Runtime and product", ops: "security", note: "Collides with #193 and #96: mute and a closed voice dock must match capture. Sandbox child is #216." },
  { n: 224, title: "Milestone Group 7: product and commercialization", where: "Runtime & Guardrails → Product", view: "ops", group: "Runtime and product", ops: "product" },
  { n: 225, title: "Laminate / Sheath harness enhancer", where: "Runtime & Guardrails → Enhancer: loadable packages", view: "ops", group: "Runtime and product", ops: "enhancer", note: "Companion to #217 and #195. Name is undecided." },
  { n: 227, title: "Agent activity gaming layer", where: "Agent panel → Wait: empty, 2D game, or landscape, milestones on top", view: "wait", group: "Agent and runtime", note: "Collides with #193 and #195: the game must not hide the dock or harness milestones." },
];


const GROUP_OF: Record<number, string> = {
  79: "Start and journey",
  119: "Start and journey",
  220: "Start and journey",
  120: "Canvas and review",
  123: "Canvas and review",
  226: "Canvas and review",
  257: "Canvas and review",
  219: "Canvas and review",
  198: "Preview",
  258: "Preview",
  109: "Flow",
  118: "Flow",
  242: "Flow",
  110: "Agent and runtime",
  163: "Agent and runtime",
  164: "Agent and runtime",
  195: "Agent and runtime",
  221: "Agent and runtime",
  243: "Memory, sandbox and handoff",
  216: "Memory, sandbox and handoff",
  222: "Memory, sandbox and handoff",
  223: "Memory, sandbox and handoff",
  96: "Shell",
  131: "Shell",
  193: "Shell",
};

function ViewBody({ id }: { id: ViewId }) {
  switch (id) {
    case "start":
      return <StartView />;
    case "canvas":
      return <CanvasView />;
    case "preview":
      return <PreviewView />;
    case "flow":
      return <FlowView />;
    case "trace":
      return <TraceView />;
    case "sandbox":
      return <SandboxView />;
    case "handoff":
      return <HandoffView />;
    case "ops":
      return <OpsView />;
  }
}

const SURFACES: readonly { value: Surface; label: string }[] = [
  { value: "desktop", label: "Desktop" },
  { value: "tablet", label: "Tablet" },
  { value: "mobile", label: "Mobile" },
];

const AUDIT = [
  { check: "Every colour is a semantic token", state: "finished" as const, note: "0 raw hex in feature code" },
  { check: "CSS lives inside @layer blocks", state: "finished" as const, note: "Knowns helpers in @layer components" },
  { check: "Controls come from @/ui", state: "blocked" as const, note: "Knowns adaptations still use some native inputs inside primitives" },
  { check: "Every drawer has Esc ×", state: "finished" as const, note: "Agent, comment thread, dialogs" },
  { check: "One viewport, zero overflow at 320 px", state: "blocked" as const, note: "Flow graph scrolls horizontally under 400 px" },
  { check: "Same header in all three flows", state: "finished" as const, note: "Local, Remote and Cloud share one shell" },
];

function Shell() {
  const s = useSpike();
  const [menu, setMenu] = useState(false);
  const [issues, setIssues] = useState(false);
  const [audit, setAudit] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setMenu(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const commands: Command[] = [
    ...VIEWS.map((v) => ({ id: `v-${v.id}`, label: v.label, group: "Go to", hint: v.hint, run: () => s.setView(v.id) })),
    ...FLOWS.map((f) => ({ id: `f-${f.value}`, label: `${f.label} session`, group: "Session flow", hint: f.detail, run: () => s.setFlow(f.value) })),
    ...SURFACES.map((x) => ({ id: `s-${x.value}`, label: `${x.label} surface`, group: "Surface", run: () => s.setSurface(x.value) })),
    { id: "a-agent", label: s.agentOpen ? "Close Agent panel" : "Open Agent panel", group: "Agent", run: () => s.setAgentOpen(!s.agentOpen) },
    { id: "a-connect", label: s.connection === "connected" ? "Disconnect harness" : "Connect harness", group: "Agent", run: () => s.connect() },
    { id: "a-voice", label: "Start hands-off voice", group: "Agent", run: () => s.setVoice("call") },
    { id: "t-audit", label: "Consistency audit", group: "Checks", run: () => setAudit(true) },
    { id: "t-issues", label: "Issue map (all 37)", group: "Checks", run: () => setIssues(true) },
    { id: "t-theme", label: s.dark ? "Light theme" : "Dark theme", group: "Appearance", run: () => s.setDark(!s.dark) },
  ];

  const goIssue = (i: (typeof ISSUES)[number]) => {
    setIssues(false);
    const v = i.view;
    if (v === "agent" || v === "wait") {
      s.setAgentOpen(true);
      if (v === "wait") s.setAgentTab("wait");
    } else if (v === "voice") s.setVoice("listening");
    else if (v === "header") setMenu(true);
    else {
      if (i.ops) s.setOpsSection(i.ops);
      s.setView(v);
    }
  };

  const current = VIEWS.find((v) => v.id === s.view);
  const flowDetail = FLOWS.find((f) => f.value === s.flow)?.detail ?? "";
  const busy = s.working ? "busy" : s.connection === "connected" ? "finished" : s.connection === "connecting" ? "busy" : s.connection === "failed" ? "failed" : "idle";

  return (
    <div className="grid h-dvh grid-rows-[auto_1fr] overflow-hidden bg-background text-foreground" data-surface={s.surface}>
      <header className="flex h-14 items-center gap-3 border-b border-border bg-card/80 px-3 backdrop-blur">
        <a href="?" className="type-display flex items-center gap-2 text-lg font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <span aria-hidden className="grid size-7 place-items-center rounded-lg bg-primary text-sm text-primary-foreground">
            V
          </span>
          <span className="hidden sm:inline">Visualizer</span>
        </a>
        <span className="hidden truncate text-sm text-muted-foreground md:inline">/ Bakery order web app</span>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden lg:inline-flex" title={flowDetail}>
            <Segmented label="Session flow" value={s.flow} options={FLOWS} onChange={s.setFlow} />
          </span>
          <span className="hidden md:inline-flex">
            <Segmented label="Surface" value={s.surface} options={SURFACES} onChange={s.setSurface} />
          </span>
          <span className="hidden xl:inline-flex">
            <SaveState value={s.save} at={s.savedAt} />
          </span>
          <Button variant="outline" size="sm" onClick={() => setMenu(true)} aria-keyshortcuts="Meta+K Control+K">
            <span className="hidden sm:inline">Search</span>
            <kbd className="font-mono text-[10px] text-muted-foreground">⌘K</kbd>
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => s.setDark(!s.dark)} aria-label={s.dark ? "Light theme" : "Dark theme"}>
            {s.dark ? "☀" : "☾"}
          </Button>
          {s.surface !== "mobile" ? (
            <Button variant={s.agentOpen ? "secondary" : "outline"} size="sm" onClick={() => s.setAgentOpen(!s.agentOpen)} aria-expanded={s.agentOpen}>
              <StatusDot state={busy} label={false} />
              Agent
            </Button>
          ) : null}
        </div>
      </header>

      {s.surface === "mobile" ? (
        <MobileCompanion />
      ) : (
        <div className="flex min-h-0">
          <nav
            aria-label="Views"
            className="flex min-h-0 flex-none flex-col gap-1 border-r border-border bg-sidebar p-2"
            style={{ width: s.surface === "tablet" ? 64 : s.navW }}
          >
            {VIEWS.map((v) => (
              <Button
                key={v.id}
                variant={s.view === v.id ? "secondary" : "ghost"}
                className="h-auto justify-start py-2 text-left"
                aria-current={s.view === v.id ? "page" : undefined}
                onClick={() => s.setView(v.id)}
                title={v.hint}
              >
                <span aria-hidden className="grid size-6 flex-none place-items-center rounded-md bg-muted font-mono text-[11px]">
                  {v.label.slice(0, 1)}
                </span>
                {s.surface === "tablet" ? <span className="sr-only">{v.label}</span> : (
                  <span className="grid min-w-0">
                    <span className="truncate">{v.label}</span>
                    <span className="truncate text-[11px] font-normal text-muted-foreground">{v.hint}</span>
                  </span>
                )}
              </Button>
            ))}
            <div className="mt-auto grid gap-2 pt-2">
              {s.surface !== "tablet" ? (
                <>
                  <LiveActivity state={busy}>
                    {s.connection === "connected" ? `${s.harness} · ${s.flow} session` : "No harness connected"}
                  </LiveActivity>
                  <Button variant="outline" size="sm" onClick={() => setIssues(true)}>
                    Issue map · 37
                  </Button>
                </>
              ) : (
                <Button variant="outline" size="icon" onClick={() => setIssues(true)} aria-label="Issue map">
                  #
                </Button>
              )}
            </div>
          </nav>
          {s.surface === "desktop" ? <ResizeHandle label="Resize navigation" value={s.navW} min={180} max={320} onChange={s.setNavW} /> : null}

          <main className="relative flex min-w-0 flex-1 flex-col" aria-labelledby="view-title">
            <div className="flex h-11 flex-none items-center gap-2 border-b border-border px-4">
              <h1 id="view-title" className="type-display text-base font-semibold">
                {current?.label}
              </h1>
              <span className="hidden text-xs text-muted-foreground sm:inline">{current?.hint}</span>
              <span className="ml-auto flex flex-wrap gap-1">
                {current?.issues.map((n) => (
                  <Badge key={n} variant="outline" render={<a href={`https://github.com/p10ns11y/visualizer/issues/${n}`} target="_blank" rel="noreferrer" />}>
                    #{n}
                  </Badge>
                ))}
              </span>
            </div>
            <div className="min-h-0 flex-1 overflow-auto pb-28">
              <ViewBody id={s.view} />
            </div>
            <VoiceDock />
          </main>

          {s.agentOpen ? (
            <>
              {s.surface === "desktop" ? <ResizeHandle label="Resize agent panel" value={s.agentW} min={320} max={560} onChange={s.setAgentW} invert /> : null}
              <aside
                aria-label="Agent"
                className={s.surface === "tablet" ? "absolute top-14 right-0 bottom-0 z-40 border-l border-border bg-card shadow-[var(--shadow-soft)]" : "min-h-0 flex-none border-l border-border bg-card"}
                style={{ width: s.surface === "tablet" ? 380 : s.agentW }}
              >
                <AgentPanel onAudit={() => setAudit(true)} />
              </aside>
            </>
          ) : null}
        </div>
      )}

      <CommandMenu open={menu} onClose={() => setMenu(false)} commands={commands} />
      <ToastStack toasts={s.toasts} onDismiss={(id) => s.setToasts((t) => t.filter((x) => x.id !== id))} />

      <Dialog open={issues} onOpenChange={setIssues}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Issue map</DialogTitle>
            <DialogDescription>Where each of the 37 open issues lives in this shell. Pick one to go there. Notes mark collisions and dependencies.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            {(["Start and journey", "Canvas and review", "Preview", "Flow", "Agent and runtime", "Memory, sandbox and handoff", "Shell", "Runtime and product"] as const).map((group) => {
              const rows = ISSUES.filter((i) => (i.group ?? GROUP_OF[i.n] ?? "Shell") === group);
              if (rows.length === 0) return null;
              return (
                <section key={group} className="grid gap-1">
                  <h3 className="type-eyebrow px-2">{group}</h3>
                  <ul className="grid gap-1">
                    {rows.map((i) => (
              <li key={i.n}>
                <Button variant="ghost" className="h-auto w-full justify-start py-2 text-left whitespace-normal" onClick={() => goIssue(i)}>
                  <span className="type-mono-num w-10 flex-none text-muted-foreground">#{i.n}</span>
                  <span className="grid">
                    <span>{i.title}</span>
                    <span className="text-xs font-normal text-muted-foreground">{i.where}</span>
                    {i.note ? <span className="text-xs font-normal text-muted-foreground">{i.note}</span> : null}
                  </span>
                </Button>
              </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={audit} onOpenChange={setAudit}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Consistency audit</DialogTitle>
            <DialogDescription>The same shell across Local, Remote and Cloud. Mocked results (#131).</DialogDescription>
          </DialogHeader>
          <ul className="grid gap-2 text-sm">
            {AUDIT.map((a) => (
              <li key={a.check} className="grid grid-cols-[auto_1fr] items-start gap-2">
                <StatusDot state={a.state} className="mt-1.5" />
                <span>
                  {a.check}
                  <span className="block text-xs text-muted-foreground">{a.note}</span>
                </span>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function SpikeApp() {
  return (
    <SpikeProvider>
      <Shell />
    </SpikeProvider>
  );
}
