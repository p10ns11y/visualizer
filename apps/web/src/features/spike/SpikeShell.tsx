import {
  CloudIcon,
  CommandIcon,
  FolderOpenIcon,
  GitBranchIcon,
  HomeIcon,
  LaptopIcon,
  LayersIcon,
  Maximize2Icon,
  MessageSquareIcon,
  MicIcon,
  Minimize2Icon,
  MonitorIcon,
  PenToolIcon,
  PlusIcon,
  ServerIcon,
  ShieldIcon,
  SmartphoneIcon,
  TabletIcon,
  TerminalIcon,
  WorkflowIcon,
  XIcon,
} from "lucide-react";
import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { useSettingsSlice } from "@/features/settings";
import { useMachineActor } from "@/lib/actor";
import { useDeviceRole } from "@/lib/media";
import { cn } from "@/lib/utils";
import {
  Badge,
  Button,
  CallOverlay,
  ChatComposer,
  CommandMenu,
  LiveActivity,
  MonoLabel,
  ResizableSplit,
  SaveState,
  SetupWizard,
  toast,
  type CommandMenuAction,
} from "@/ui";
import { diagramCanvasMachine } from "../board/diagramCanvasMachine";
import { SpikeAgentDrawer } from "./SpikeAgentDrawer";
import { SpikeAnnotationsDrawer } from "./SpikeAnnotationsDrawer";
import { SpikeDesignCanvas } from "./SpikeDesignCanvas";
import { SpikeFlowGraphCanvas } from "./SpikeFlowGraphCanvas";
import { SpikeMemorySandboxCanvas } from "./SpikeMemorySandboxCanvas";
import { SpikePreviewCanvas } from "./SpikePreviewCanvas";
import { SpikeStartScreen } from "./SpikeStartScreen";
import type { ActiveCanvasTab, SessionFlowMode } from "./spikeFixtures";
import { nowStamp, openOrCreateExample, updateSpike, useSpikeStore } from "./spikeStore";

const LazyArchifyLiteCanvas = lazy(() =>
  import("../board/ArchifyLiteCanvas").then((m) => ({ default: m.ArchifyLiteCanvas })),
);
const LazyCanvasPane = lazy(() => import("../board/CanvasPane").then((m) => ({ default: m.CanvasPane })));

const SESSION_FLOW_META: Record<SessionFlowMode, { label: string; detail: string; gem: string }> = {
  local: { label: "Local · sandbox", detail: "workstation-1 · install-dir locked", gem: "emerald" },
  remote: { label: "Remote · workstation-2", detail: "Shared local/remote auth + GitHub sync", gem: "sapphire" },
  cloud: { label: "Cloud · delegated", detail: "Live follow over GitHub handoff backbone", gem: "amethyst" },
};

const CANVAS_TABS: readonly { id: ActiveCanvasTab; label: string; gem: string }[] = [
  { id: "design", label: "Design", gem: "aquamarine" },
  { id: "preview", label: "Preview", gem: "emerald" },
  { id: "system", label: "System", gem: "sapphire" },
  { id: "graph", label: "Flow Graph", gem: "amethyst" },
  { id: "memory", label: "Memory & Sandbox", gem: "garnet" },
  { id: "freehand", label: "+ Freehand", gem: "topaz" },
];

export function SpikeShell() {
  const store = useSpikeStore();
  const settings = useSettingsSlice();
  const detectedRole = useDeviceRole();
  const diagramActor = useMachineActor(diagramCanvasMachine);
  const [composerDraft, setComposerDraft] = useState("");
  const [mobileTab, setMobileTab] = useState<"agent" | "preview" | "pins" | "design">("agent");
  const [splitDrawerMode, setSplitDrawerMode] = useState(false);

  const effectiveRole = store.deviceRoleOverride === "auto" ? detectedRole : store.deviceRoleOverride;
  const selectedHarness = store.harnesses.find((h) => h.id === store.selectedHarnessId) ?? store.harnesses[0]!;
  const openAnnotationsCount = store.annotations.filter((a) => a.status !== "resolved").length;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        updateSpike((cur) => ({ ...cur, commandMenuOpen: !cur.commandMenuOpen }));
        return;
      }
      if (event.key === "Escape" && store.activeDrawer !== "none") {
        updateSpike((cur) => ({ ...cur, activeDrawer: "none" }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [store.activeDrawer]);

  const handleComposerSend = (text: string) => {
    setComposerDraft("");
    updateSpike((cur) => ({
      ...cur,
      turnRunning: true,
      saveStatus: "saving",
      receipt: {
        id: `rcpt-${Date.now()}`,
        source: "harness",
        summary: `Sent to ${selectedHarness.name}: “${text}”`,
        timestamp: nowStamp(),
      },
    }));
    setTimeout(() => {
      updateSpike((cur) => ({
        ...cur,
        turnRunning: false,
        saveStatus: "saved",
        receipt: {
          id: `rcpt-${Date.now()}`,
          source: "harness",
          summary: `${selectedHarness.name} updated A2UI surface & verified invariants.`,
          timestamp: nowStamp(),
        },
      }));
    }, 900);
  };

  const handleVoiceCommand = (phrase: string) => {
    updateSpike((cur) => ({
      ...cur,
      voiceTranscript: `Heard: “${phrase}” — applied cleanly.`,
      receipt: {
        id: `rcpt-${Date.now()}`,
        source: "voice",
        summary: phrase,
        timestamp: nowStamp(),
      },
      ...(phrase.toLowerCase().includes("preview") ? { view: "workspace", activeCanvas: "preview" } : {}),
      ...(phrase.toLowerCase().includes("graph") ? { view: "workspace", activeCanvas: "graph" } : {}),
      ...(phrase.toLowerCase().includes("comment")
        ? { view: "workspace", activeCanvas: "design", commentingMode: true }
        : {}),
    }));
    toast.success(`Voice executed: ${phrase}`);
  };

  const commandActions = useMemo<CommandMenuAction[]>(
    () => [
      {
        id: "cmd-start",
        group: "Navigation",
        label: "Go to Progressive Start Screen",
        issueRef: "ISS-79 / ISS-220",
        onSelect: () => updateSpike((cur) => ({ ...cur, view: "start" })),
      },
      {
        id: "cmd-bakery",
        group: "Navigation",
        label: "Open Bakery Order Web App Journey",
        issueRef: "ISS-119",
        onSelect: () => openOrCreateExample("bakery", "a bakery order web app", "a bakery order web app", "topaz"),
      },
      {
        id: "cmd-design",
        group: "Canvases (always available)",
        label: "Switch to Design Canvas (Static HTML Mock + A2UI)",
        issueRef: "ISS-120 / ISS-164",
        onSelect: () => updateSpike((cur) => ({ ...cur, view: "workspace", activeCanvas: "design" })),
      },
      {
        id: "cmd-preview",
        group: "Canvases (always available)",
        label: "Switch to Live Browser-Chrome Preview",
        issueRef: "ISS-198",
        onSelect: () => updateSpike((cur) => ({ ...cur, view: "workspace", activeCanvas: "preview" })),
      },
      {
        id: "cmd-system",
        group: "Canvases (always available)",
        label: "Switch to System Diagram (Archify-Lite)",
        issueRef: "ISS-222",
        onSelect: () => updateSpike((cur) => ({ ...cur, view: "workspace", activeCanvas: "system" })),
      },
      {
        id: "cmd-graph",
        group: "Canvases (always available)",
        label: "Open Interconnected Flow Graph & SDLC Roles",
        issueRef: "ISS-109 / ISS-118 / ISS-242",
        onSelect: () => updateSpike((cur) => ({ ...cur, view: "workspace", activeCanvas: "graph" })),
      },
      {
        id: "cmd-memory",
        group: "Canvases (always available)",
        label: "Open Sandbox Boundary, Forensic Trace & Memory Layer",
        issueRef: "ISS-216 / ISS-243 / ISS-163",
        onSelect: () => updateSpike((cur) => ({ ...cur, view: "workspace", activeCanvas: "memory" })),
      },
      {
        id: "cmd-agent",
        group: "Panels & Review",
        label: "Open ACP Agent Panel & Spawn Commands",
        issueRef: "ISS-110 / ISS-195 / ISS-221",
        onSelect: () => updateSpike((cur) => ({ ...cur, view: "workspace", activeDrawer: "agent", agentTab: "session" })),
      },
      {
        id: "cmd-eyes",
        group: "Panels & Review",
        label: "Open Product Review Eyes (10 Organizational Roles)",
        issueRef: "ISS-226",
        onSelect: () => updateSpike((cur) => ({ ...cur, view: "workspace", activeDrawer: "agent", agentTab: "eyes" })),
      },
      {
        id: "cmd-comment",
        group: "Panels & Review",
        label: "Toggle In-App Commenting Mode & Chrome Extension Bridge",
        issueRef: "ISS-123 / ISS-257 / ISS-258",
        onSelect: () =>
          updateSpike((cur) => ({
            ...cur,
            view: "workspace",
            activeCanvas: "design",
            commentingMode: !cur.commentingMode,
            activeDrawer: "annotations",
          })),
      },
      {
        id: "cmd-folder",
        group: "Workspace & Flows",
        label: "Open Local Folder & Import Setup Wizard",
        issueRef: "ISS-223",
        onSelect: () => updateSpike((cur) => ({ ...cur, importWizardOpen: true })),
      },
      {
        id: "cmd-voice",
        group: "Workspace & Flows",
        label: "Launch Hands-Off Voice Call Overlay",
        issueRef: "ISS-96 / ISS-193",
        onSelect: () => updateSpike((cur) => ({ ...cur, voiceCallOpen: true })),
      },
      {
        id: "cmd-flow-local",
        group: "Three-Flow Session (ISS-131)",
        label: "Session Flow: Local Sandbox",
        onSelect: () => updateSpike((cur) => ({ ...cur, sessionFlow: "local" })),
      },
      {
        id: "cmd-flow-remote",
        group: "Three-Flow Session (ISS-131)",
        label: "Session Flow: Remote Workstation (shared auth)",
        onSelect: () => updateSpike((cur) => ({ ...cur, sessionFlow: "remote" })),
      },
      {
        id: "cmd-flow-cloud",
        group: "Three-Flow Session (ISS-131)",
        label: "Session Flow: Cloud Delegation (GitHub sync)",
        onSelect: () => updateSpike((cur) => ({ ...cur, sessionFlow: "cloud" })),
      },
    ],
    [],
  );

  const cycleSessionFlow = () => {
    const order: SessionFlowMode[] = ["local", "remote", "cloud"];
    const next = order[(order.indexOf(store.sessionFlow) + 1) % order.length]!;
    updateSpike((cur) => ({ ...cur, sessionFlow: next }));
    toast.info(`Session flow switched to ${SESSION_FLOW_META[next].label}`);
  };

  const cycleSaveState = () => {
    const order = ["saved", "unsaved", "saving", "failed", "conflict"] as const;
    const next = order[(order.indexOf(store.saveStatus) + 1) % order.length]!;
    updateSpike((cur) => ({ ...cur, saveStatus: next }));
  };

  const renderActiveCanvas = () => {
    if (store.activeCanvas === "design") return <SpikeDesignCanvas />;
    if (store.activeCanvas === "preview") return <SpikePreviewCanvas />;
    if (store.activeCanvas === "graph") return <SpikeFlowGraphCanvas />;
    if (store.activeCanvas === "memory") return <SpikeMemorySandboxCanvas />;
    if (store.activeCanvas === "system") {
      return (
        <Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
              Loading System canvas…
            </div>
          }
        >
          <LazyArchifyLiteCanvas
            prompt={store.pinnedPrompt}
            appType="webApp"
            appearance={settings.appearance}
            sheetId="system"
            diagramActor={diagramActor.current}
            onStatus={(msg) => toast.info(msg)}
          />
        </Suspense>
      );
    }
    return (
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
            Loading Freehand canvas…
          </div>
        }
      >
        <LazyCanvasPane
          sheet="freehand-1"
          type="webApp"
          items={[]}
          ink=""
          paper=""
          appearance={settings.appearance}
          files={{}}
          revision={1}
          penMode={effectiveRole === "tablet"}
          fitWidth={effectiveRole === "tablet"}
          onItems={() => {}}
          onStatus={(msg) => toast.info(msg)}
        />
      </Suspense>
    );
  };

  const renderDrawer = () => {
    if (store.activeDrawer === "agent") {
      return <SpikeAgentDrawer onClose={() => updateSpike((cur) => ({ ...cur, activeDrawer: "none" }))} />;
    }
    if (store.activeDrawer === "annotations") {
      return <SpikeAnnotationsDrawer onClose={() => updateSpike((cur) => ({ ...cur, activeDrawer: "none" }))} />;
    }
    if (store.activeDrawer === "projects") {
      return (
        <aside
          aria-label="Workspace projects"
          className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-lg"
        >
          <header className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
            <h2 className="type-strong text-sm text-foreground">Workspace ({store.projects.length})</h2>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => updateSpike((cur) => ({ ...cur, activeDrawer: "none" }))}
              className="gap-1 font-mono text-[10px]"
            >
              <span>Esc</span>
              <XIcon className="size-3.5" aria-hidden="true" />
            </Button>
          </header>
          <div className="flex flex-1 flex-col gap-2 overflow-y-auto p-3">
            {store.projects.map((p) => (
              <Button
                key={p.id}
                type="button"
                variant="outline"
                onClick={() =>
                  updateSpike((cur) => ({
                    ...cur,
                    view: "workspace",
                    activeProjectId: p.id,
                    pinnedPrompt: p.prompt,
                    activeDrawer: "none",
                  }))
                }
                className={cn(
                  "h-auto flex-col items-start gap-1 rounded-xl p-3 text-left",
                  p.id === store.activeProjectId && "border-primary bg-accent/55",
                )}
              >
                <span className="flex w-full items-center justify-between gap-2 text-xs font-medium text-foreground">
                  <span className="truncate">{p.title}</span>
                  <Badge variant="secondary" className="font-mono text-[9px]">
                    {p.stage}
                  </Badge>
                </span>
                <span className="line-clamp-1 text-[11px] text-muted-foreground">{p.prompt}</span>
                {p.folderPath ? (
                  <span className="font-mono text-[10px] text-primary">{p.folderPath}</span>
                ) : null}
              </Button>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-1 justify-start"
              onClick={() => updateSpike((cur) => ({ ...cur, importWizardOpen: true }))}
            >
              <FolderOpenIcon className="size-3.5" aria-hidden="true" />
              <span>Open local folder…</span>
            </Button>
          </div>
        </aside>
      );
    }
    return null;
  };

  const flowMeta = SESSION_FLOW_META[store.sessionFlow];

  const shellHeader = (
    <header className="flex min-h-10 shrink-0 flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 rounded-full px-2.5 text-xs"
          onClick={() => updateSpike((cur) => ({ ...cur, view: cur.view === "start" ? "workspace" : "start" }))}
        >
          <HomeIcon className="size-3.5 text-primary" aria-hidden="true" />
          <span className="max-sm:hidden">{store.view === "start" ? "Workspace" : "Start"}</span>
        </Button>

        {store.view === "workspace" ? (
          <div
            data-gem="topaz"
            className="flex h-8 max-w-60 items-center gap-1.5 rounded-full border border-gem/45 bg-gem-wash/60 px-3 text-xs"
            title={`Pinned prompt (ISS-119): ${store.pinnedPrompt}`}
          >
            <span className="size-2 shrink-0 rounded-full bg-gem" aria-hidden="true" />
            <span className="truncate font-medium text-foreground">{store.pinnedPrompt}</span>
          </div>
        ) : null}

        <Button
          type="button"
          variant="outline"
          size="sm"
          data-gem={flowMeta.gem}
          onClick={cycleSessionFlow}
          title={`${flowMeta.detail} — click to switch session flow (ISS-131)`}
          className="h-8 rounded-full border-gem/40 bg-card/90 px-2.5 text-xs"
        >
          {store.sessionFlow === "local" ? (
            <LaptopIcon className="size-3.5 text-gem" aria-hidden="true" />
          ) : store.sessionFlow === "remote" ? (
            <ServerIcon className="size-3.5 text-gem" aria-hidden="true" />
          ) : (
            <CloudIcon className="size-3.5 text-gem" aria-hidden="true" />
          )}
          <span className="hidden md:inline">{flowMeta.label}</span>
          <GitBranchIcon className="hidden size-3 text-muted-foreground lg:inline" aria-hidden="true" />
        </Button>
      </div>

      <div className="flex items-center gap-1.5">
        {store.view === "workspace" ? (
          <LiveActivity
            title={store.turnRunning ? `${selectedHarness.name} working` : "ACP ready · 4 roles"}
            meta={store.sessionFlow}
            tone={store.turnRunning ? "running" : "online"}
            onClick={() => updateSpike((cur) => ({ ...cur, activeDrawer: "agent", agentTab: "fleet" }))}
            className="hidden xl:inline-flex"
          />
        ) : null}

        {/* Device surface role switcher (ISS-96) */}
        <div
          role="group"
          aria-label="Device surface profile"
          className="hidden items-center rounded-full border border-border bg-card p-0.5 md:inline-flex"
        >
          {(
            [
              { id: "desktop", label: "Desktop", icon: MonitorIcon },
              { id: "tablet", label: "Tablet", icon: TabletIcon },
              { id: "mobile", label: "Mobile", icon: SmartphoneIcon },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = effectiveRole === item.id;
            return (
              <Button
                key={item.id}
                type="button"
                variant={active ? "default" : "ghost"}
                size="xs"
                aria-pressed={active}
                onClick={() => updateSpike((cur) => ({ ...cur, deviceRoleOverride: item.id }))}
                className="h-6 rounded-full px-2 text-[11px]"
              >
                <Icon className="size-3" aria-hidden="true" />
                <span className="hidden lg:inline">{item.label}</span>
              </Button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => updateSpike((cur) => ({ ...cur, commandMenuOpen: true }))}
          className="h-8 gap-1.5 rounded-full px-2.5 text-xs"
          aria-label="Open Command Menu"
        >
          <CommandIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
          <span className="hidden font-mono text-[11px] sm:inline">⌘K</span>
        </Button>

        {store.view === "workspace" ? (
          <>
            <Button
              type="button"
              variant={store.activeDrawer === "annotations" ? "default" : "outline"}
              size="sm"
              onClick={() =>
                updateSpike((cur) => ({
                  ...cur,
                  activeDrawer: cur.activeDrawer === "annotations" ? "none" : "annotations",
                }))
              }
              className="h-8 gap-1.5 rounded-full px-2.5 text-xs"
            >
              <MessageSquareIcon className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Pins</span>
              <Badge variant="secondary" className="px-1.5 font-mono text-[10px]">
                {openAnnotationsCount}
              </Badge>
            </Button>

            <Button
              type="button"
              variant={store.activeDrawer === "agent" ? "default" : "outline"}
              size="sm"
              onClick={() =>
                updateSpike((cur) => ({
                  ...cur,
                  activeDrawer: cur.activeDrawer === "agent" ? "none" : "agent",
                }))
              }
              className="h-8 gap-1.5 rounded-full px-2.5 text-xs"
            >
              <TerminalIcon className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Agent</span>
            </Button>

            <Button
              type="button"
              variant={store.activeDrawer === "projects" ? "default" : "outline"}
              size="sm"
              onClick={() =>
                updateSpike((cur) => ({
                  ...cur,
                  activeDrawer: cur.activeDrawer === "projects" ? "none" : "projects",
                }))
              }
              className="hidden h-8 gap-1.5 rounded-full px-2.5 text-xs sm:inline-flex"
            >
              <LayersIcon className="size-3.5" aria-hidden="true" />
              <span>Workspace</span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Enter Zen mode"
              onClick={() => updateSpike((cur) => ({ ...cur, zenMode: true, activeDrawer: "none" }))}
              className="hidden h-8 w-8 rounded-full sm:inline-flex"
            >
              <Maximize2Icon className="size-3.5" aria-hidden="true" />
            </Button>
          </>
        ) : null}

        {settings.feature.headerEnd?.({
          role: effectiveRole,
          appearance: settings.appearance,
        } as never)}
      </div>
    </header>
  );

  return (
    <div
      className="flex h-dvh flex-col gap-2.5 overflow-hidden bg-background p-3 text-foreground"
      data-role={effectiveRole}
      data-session-flow={store.sessionFlow}
    >
      {!store.zenMode ? shellHeader : null}

      {store.view === "start" ? (
        <SpikeStartScreen />
      ) : effectiveRole === "mobile" ? (
        /* Mobile Calm Companion (ISS-96) */
        <div className="mx-auto flex min-h-0 w-full max-w-[420px] flex-1 flex-col gap-2.5 overflow-hidden rounded-3xl border border-border bg-card/60 p-2.5 shadow-sm">
          <nav aria-label="Mobile companion views" className="grid shrink-0 grid-cols-4 gap-1 rounded-2xl bg-muted/70 p-1">
            {(
              [
                { id: "agent", label: "Agent" },
                { id: "preview", label: "Preview" },
                { id: "pins", label: "Pins" },
                { id: "design", label: "Design" },
              ] as const
            ).map((tab) => (
              <Button
                key={tab.id}
                type="button"
                variant={mobileTab === tab.id ? "default" : "ghost"}
                size="sm"
                className="min-h-11 rounded-xl text-xs"
                onClick={() => setMobileTab(tab.id)}
              >
                {tab.label}
              </Button>
            ))}
          </nav>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {mobileTab === "agent" ? (
              <SpikeAgentDrawer onClose={() => setMobileTab("preview")} />
            ) : mobileTab === "preview" ? (
              <SpikePreviewCanvas />
            ) : mobileTab === "pins" ? (
              <SpikeAnnotationsDrawer onClose={() => setMobileTab("design")} />
            ) : (
              <SpikeDesignCanvas />
            )}
          </div>
          <ChatComposer
            value={composerDraft}
            onChange={setComposerDraft}
            onSend={handleComposerSend}
            onStop={() => updateSpike((cur) => ({ ...cur, turnRunning: false }))}
            onVoiceToggle={() => updateSpike((cur) => ({ ...cur, voiceCallOpen: !cur.voiceCallOpen }))}
            busy={store.turnRunning}
            voiceActive={store.voiceCallOpen}
            harnessLabel={selectedHarness.name}
            receipt={store.receipt}
            onDismissReceipt={() => updateSpike((cur) => ({ ...cur, receipt: null }))}
          />
        </div>
      ) : (
        /* Desktop Deep Work & Tablet Pen-First Workspace */
        <>
          <div className={cn("relative flex min-h-0 flex-1 flex-col overflow-hidden", store.zenMode && "fixed inset-0 z-40 bg-background p-3")}>
            {effectiveRole === "tablet" && !store.zenMode ? (
              <div
                data-gem="aquamarine"
                className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gem/45 bg-gem-wash/55 px-3 py-1.5 text-xs"
              >
                <span className="flex items-center gap-2 font-medium text-foreground">
                  <PenToolIcon className="size-3.5 text-gem" aria-hidden="true" />
                  <span>Tablet Pen-First Mode (ISS-96) · Pen draws, two-finger pans, 44px off-pen controls</span>
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  className="min-h-9"
                  onClick={() => updateSpike((cur) => ({ ...cur, voiceCallOpen: true }))}
                >
                  <MicIcon className="size-3.5" aria-hidden="true" />
                  <span>Voice + Pen</span>
                </Button>
              </div>
            ) : null}

            {splitDrawerMode && store.activeDrawer !== "none" && !store.zenMode ? (
              <ResizableSplit
                left={
                  <section
                    data-slot="primary-content"
                    aria-label="Workspace canvas"
                    className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-card"
                  >
                    {renderActiveCanvas()}
                  </section>
                }
                right={renderDrawer()}
              />
            ) : (
              <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
                <section
                  data-slot="primary-content"
                  aria-label="Workspace canvas"
                  className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-card"
                >
                  {renderActiveCanvas()}

                  {!store.zenMode ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/80 bg-card/95 px-3 py-1.5">
                      <nav aria-label="Canvas sheets" className="flex min-w-0 flex-wrap items-center gap-1">
                        {CANVAS_TABS.map((tab) => {
                          const active = store.activeCanvas === tab.id;
                          return (
                            <Button
                              key={tab.id}
                              type="button"
                              variant={active ? "secondary" : "ghost"}
                              size="sm"
                              data-gem={tab.gem}
                              aria-pressed={active}
                              onClick={() => updateSpike((cur) => ({ ...cur, activeCanvas: tab.id }))}
                              className={cn(
                                "h-8 text-xs",
                                effectiveRole === "tablet" && "min-h-11 px-3",
                                active && "border border-gem/45 bg-gem-wash/75 text-foreground",
                              )}
                            >
                              {tab.id === "graph" ? <WorkflowIcon className="size-3.5 text-gem" aria-hidden="true" /> : null}
                              {tab.id === "memory" ? <ShieldIcon className="size-3.5 text-gem" aria-hidden="true" /> : null}
                              {tab.id === "freehand" ? <PlusIcon className="size-3.5 text-gem" aria-hidden="true" /> : null}
                              <span>{tab.label}</span>
                            </Button>
                          );
                        })}
                      </nav>

                      <div className="flex shrink-0 items-center gap-2">
                        {store.activeDrawer !== "none" ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => setSplitDrawerMode((v) => !v)}
                            className="hidden font-mono text-[10px] lg:inline-flex"
                          >
                            {splitDrawerMode ? "Overlay drawer" : "Resizable split"}
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={cycleSaveState}
                          title="Click to test Unsaved / Saving / Failed / Stale tab conflict recovery (ISS-219)"
                          className="h-auto p-0 hover:bg-transparent"
                        >
                          <SaveState
                            status={store.saveStatus}
                            detail="Explicit write-backed save state (ISS-219)"
                            onRetry={() => {
                              updateSpike((cur) => ({ ...cur, saveStatus: "saved" }));
                              toast.success("Recovered workspace write.");
                            }}
                          />
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </section>

                {/* Zero-jiggle transform overlay drawer (ISS-219) */}
                {!store.zenMode && store.activeDrawer !== "none" ? (
                  <div className="pointer-events-auto absolute top-3 right-3 bottom-14 z-30 flex w-[clamp(330px,35vw,470px)] max-w-[calc(100%-1.5rem)] flex-col">
                    {renderDrawer()}
                  </div>
                ) : null}
              </div>
            )}

            {store.zenMode ? (
              <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-card/95 p-1 shadow-md backdrop-blur">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="rounded-full"
                  onClick={() => updateSpike((cur) => ({ ...cur, voiceCallOpen: !cur.voiceCallOpen }))}
                >
                  <MicIcon className="size-3.5" aria-hidden="true" />
                  <span>Voice</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="rounded-full"
                  onClick={() => updateSpike((cur) => ({ ...cur, zenMode: false }))}
                >
                  <Minimize2Icon className="size-3.5" aria-hidden="true" />
                  <span>Exit Zen</span>
                </Button>
              </div>
            ) : null}
          </div>

          {/* Centered compact bottom voice/chat composer with narrow receipt (ISS-193) */}
          {!store.zenMode ? (
            <div className="shrink-0">
              <ChatComposer
                value={composerDraft}
                onChange={setComposerDraft}
                onSend={handleComposerSend}
                onStop={() => updateSpike((cur) => ({ ...cur, turnRunning: false }))}
                onVoiceToggle={() => updateSpike((cur) => ({ ...cur, voiceCallOpen: !cur.voiceCallOpen }))}
                busy={store.turnRunning}
                voiceActive={store.voiceCallOpen}
                harnessLabel={selectedHarness.name}
                receipt={store.receipt}
                onDismissReceipt={() => updateSpike((cur) => ({ ...cur, receipt: null }))}
              />
              <div className="mt-1 flex items-center justify-center gap-3 text-[11px] text-muted-foreground">
                <MonoLabel as="span">25-Issue Unified Prototype</MonoLabel>
                <span aria-hidden="true">·</span>
                <span>Press ⌘K anywhere to inspect all 25 issue flows</span>
              </div>
            </div>
          ) : null}
        </>
      )}

      <CommandMenu
        open={store.commandMenuOpen}
        onOpenChange={(open) => updateSpike((cur) => ({ ...cur, commandMenuOpen: open }))}
        actions={commandActions}
      />

      <SetupWizard
        open={store.importWizardOpen}
        onOpenChange={(open) => updateSpike((cur) => ({ ...cur, importWizardOpen: open }))}
        onComplete={({ folderPath, designSource }) => {
          updateSpike((cur) => ({
            ...cur,
            view: "workspace",
            activeCanvas: "design",
            pinnedPrompt: `${folderPath} (${designSource})`,
            projects: [
              {
                id: `proj-folder-${Date.now()}`,
                title: folderPath.split("/").at(-1) ?? "Imported folder",
                prompt: `${folderPath} — ${designSource}`,
                folderPath,
                updatedAt: "Just now",
                stage: "Drafting",
                gem: "emerald",
              },
              ...cur.projects,
            ],
            receipt: {
              id: `rcpt-${Date.now()}`,
              source: "system",
              summary: `Connected ${folderPath} inside sandbox (preview stays opt-in).`,
              timestamp: nowStamp(),
            },
          }));
          toast.success(`Imported ${folderPath}`);
        }}
      />

      <CallOverlay
        open={store.voiceCallOpen}
        muted={store.voiceMuted}
        onToggleMute={() => updateSpike((cur) => ({ ...cur, voiceMuted: !cur.voiceMuted }))}
        onHangUp={() => updateSpike((cur) => ({ ...cur, voiceCallOpen: false }))}
        transcript={store.voiceTranscript}
        onQuickCommand={handleVoiceCommand}
      />
    </div>
  );
}
