import {
  CheckCircle2Icon,
  EyeIcon,
  LayersIcon,
  PinIcon,
  ShieldCheckIcon,
  TerminalIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import {
  AgentCli,
  AgentHandoff,
  AgentLanes,
  AgentLoader,
  AgentMonitor,
  Badge,
  Button,
  CodeBlock,
  FileResult,
  PermissionRequest,
  Segmented,
  StatusDot,
  ThinkingState,
  ToolCallCard,
  toast,
  type CommentRecord,
} from "@/ui";
import { MODEL_OPTIONS, REVIEW_EYES_ROLES, ROLE_ACP_LOGS } from "./spikeFixtures";
import { nowStamp, updateSpike, useSpikeStore } from "./spikeStore";

export function SpikeAgentDrawer({ onClose }: { onClose: () => void }) {
  const store = useSpikeStore();
  const [selectedEyeId, setSelectedEyeId] = useState(REVIEW_EYES_ROLES[0]!.id);

  const selectedHarness = store.harnesses.find((h) => h.id === store.selectedHarnessId) ?? store.harnesses[0]!;
  const activeRoleLane = store.sdlcLanes.find((l) => l.id === store.activeRoleLogId) ?? store.sdlcLanes[1]!;
  const activeLogEntries = ROLE_ACP_LOGS[activeRoleLane.id] ?? ROLE_ACP_LOGS.code!;
  const selectedEye = REVIEW_EYES_ROLES.find((r) => r.id === selectedEyeId) ?? REVIEW_EYES_ROLES[0]!;

  const toggleConnection = () => {
    if (selectedHarness.detected === "not-installed") return;
    if (selectedHarness.connection === "connected") {
      updateSpike((cur) => ({
        ...cur,
        turnRunning: false,
        harnesses: cur.harnesses.map((h) =>
          h.id === selectedHarness.id ? { ...h, connection: "disconnected" } : h,
        ),
      }));
      toast.info(`Disconnected ${selectedHarness.name}.`);
      return;
    }
    updateSpike((cur) => ({
      ...cur,
      harnesses: cur.harnesses.map((h) =>
        h.id === selectedHarness.id ? { ...h, connection: "connecting" } : h,
      ),
    }));
    setTimeout(() => {
      updateSpike((cur) => ({
        ...cur,
        harnesses: cur.harnesses.map((h) =>
          h.id === selectedHarness.id ? { ...h, connection: "connected" } : h,
        ),
      }));
      toast.success(`Connected ${selectedHarness.name} over ACP.`);
    }, 350);
  };

  const pinReviewEye = () => {
    const note: CommentRecord = {
      id: `ann-eye-${Date.now()}`,
      targetId: selectedEye.targetId,
      targetLabel: selectedEye.targetLabel,
      surface: "design",
      author: `Review Eyes · ${selectedEye.role}`,
      roleLens: selectedEye.role,
      body: selectedEye.finding,
      version: "v3",
      status: "open",
      timestamp: nowStamp(),
      xPct: 48,
      yPct: 42,
    };
    updateSpike((cur) => ({
      ...cur,
      annotations: [note, ...cur.annotations],
      activeCanvas: "design",
      activeDrawer: "annotations",
    }));
    toast.success(`Pinned ${selectedEye.role} review note onto canvas.`);
  };

  return (
    <aside
      aria-label="Agent and Review Panel"
      className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-lg"
    >
      <header className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <TerminalIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="type-strong truncate text-sm text-foreground">Agent &amp; SDLC Panel</h2>
            <p className="truncate font-mono text-[10px] text-muted-foreground">
              ACP client + Grok Agent SDK decision layer
            </p>
          </div>
        </div>
        <Button type="button" variant="ghost" size="xs" onClick={onClose} className="gap-1 font-mono text-[10px]">
          <span>Esc</span>
          <XIcon className="size-3.5" aria-hidden="true" />
        </Button>
      </header>

      <div className="border-b border-border/75 bg-muted/30 px-3 py-2">
        <Segmented
          label="Agent panel view"
          value={store.agentTab}
          options={[
            { value: "session", label: "Session" },
            { value: "fleet", label: "Roles" },
            { value: "handoff", label: "Handoff" },
            { value: "eyes", label: "Review Eyes" },
          ]}
          onChange={(val) => updateSpike((cur) => ({ ...cur, agentTab: val }))}
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5">
        {store.agentTab === "session" ? (
          <>
            {/* Harness detection separated cleanly from ACP connection (ISS-110, ISS-195, ISS-221) */}
            <div className="grid gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="type-eyebrow text-muted-foreground">ACP Harnesses &amp; Decision SDK</span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  No Web/folder picker here
                </Badge>
              </div>
              {store.harnesses.map((h) => {
                const selected = h.id === selectedHarness.id;
                return (
                  <Button
                    key={h.id}
                    type="button"
                    variant="outline"
                    aria-pressed={selected}
                    onClick={() => updateSpike((cur) => ({ ...cur, selectedHarnessId: h.id }))}
                    className={`h-auto justify-between rounded-xl px-3 py-2 text-left ${
                      selected ? "border-primary bg-accent/55" : "border-border bg-background/60"
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                        <span>{h.name}</span>
                        <Badge variant="secondary" className="font-mono text-[9px]">
                          {h.tier}
                        </Badge>
                      </span>
                      <span className="block truncate font-mono text-[10px] text-muted-foreground">
                        {h.detected === "installed"
                          ? `Installed · ${h.hostAlias}`
                          : h.detected === "remote-only"
                            ? `Remote only · ${h.hostAlias}`
                            : "Not installed"}
                      </span>
                    </span>
                    <StatusDot
                      tone={
                        h.connection === "connected"
                          ? "online"
                          : h.connection === "connecting"
                            ? "running"
                            : "offline"
                      }
                      label={h.connection}
                    />
                  </Button>
                );
              })}
            </div>

            {/* Exact spawn command shown before launch (ISS-195) */}
            <CodeBlock label="Command to run (exact spawn)" code={selectedHarness.command} />

            {/* Single clear mode control, locked per turn while running (ISS-195, ISS-221) */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-background/65 px-3 py-2 text-xs">
              <div className="grid gap-0.5">
                <span className="font-medium text-foreground">Turn permission policy</span>
                <span className="text-[11px] text-muted-foreground">
                  {store.turnRunning
                    ? "Locked until active turn finishes (ISS-221)."
                    : "Applies before next prompt send."}
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={store.turnRunning}
                onClick={() =>
                  updateSpike((cur) => ({
                    ...cur,
                    permissionMode:
                      cur.permissionMode === "ask-irreversible"
                        ? "supervised"
                        : cur.permissionMode === "supervised"
                          ? "auto-safe"
                          : "ask-irreversible",
                  }))
                }
              >
                <ShieldCheckIcon className="size-3 text-primary" aria-hidden="true" />
                <span>{store.permissionMode}</span>
              </Button>
            </div>

            <Button type="button" onClick={toggleConnection} className="min-h-11 w-full">
              {selectedHarness.connection === "connected"
                ? `Disconnect ${selectedHarness.name}`
                : selectedHarness.connection === "connecting"
                  ? "Connecting…"
                  : `Connect ${selectedHarness.name}`}
            </Button>

            {/* Interactive approve-a-tool-call flow (ISS-109, ISS-110, ISS-164) */}
            <PermissionRequest
              title="Grok Build needs approval for tool call"
              command="fs.mount_outside --read-only ~/projects/bakery-orders/assets"
              layerDecision="Grok Agent SDK: deterministic rule blocked auto-approval because path crosses sandbox boundary."
              crossingLabel="outside"
              resolved={store.pendingToolApproval === "pending" ? undefined : store.pendingToolApproval}
              onAllowOnce={() => {
                updateSpike((cur) => ({ ...cur, pendingToolApproval: "allowed" }));
                toast.success("Tool call approved once.");
              }}
              onAllowSession={() => {
                updateSpike((cur) => ({ ...cur, pendingToolApproval: "allowed" }));
                toast.success("Tool call approved for session.");
              }}
              onDecline={() => {
                updateSpike((cur) => ({ ...cur, pendingToolApproval: "declined" }));
                toast.info("Tool call declined.");
              }}
            />

            <ThinkingState
              summary="SI reasoning · bakery pickup state alignment"
              active={store.turnRunning}
              steps={[
                "Read pinned intent: a bakery order web app (ISS-119)",
                "Bound A2UI /order/window and /order/loafCount through ui-sdk bridge (ISS-164)",
                "Verified static HTML mock cost & layout invariants (ISS-120, ISS-258)",
              ]}
            />

            <ToolCallCard
              name="a2ui.emit_surface"
              summary="Streamed reactive Pickup Window ChoiceCard to Design canvas"
              status="done"
              durationMs={142}
              crossingTag="sandbox"
              argsPreview={`{ "surfaceId": "bakery-pickup", "bindings": ["/order/window"] }`}
              outputPreview={`{ "admitted": true, "validator": "adaptate-v4" }`}
            />

            {store.turnRunning ? (
              <AgentLoader label={`${selectedHarness.name} streaming ACP turn…`} detail={selectedHarness.command} />
            ) : null}

            {/* Pretext-virtualized live ACP CLI stream */}
            <AgentCli
              harnessName={`${selectedHarness.name} · ACP`}
              command={selectedHarness.command}
              status={selectedHarness.connection === "connected" ? "running" : "idle"}
              entries={activeLogEntries}
            />
          </>
        ) : store.agentTab === "fleet" ? (
          <>
            <AgentMonitor
              activeCount={store.harnesses.filter((h) => h.connection === "connected").length}
              idleTeardownSec={store.idleTeardownSec}
              permissionLocked={store.turnRunning}
              onTeardownIdle={() => {
                updateSpike((cur) => ({ ...cur, idleTeardownSec: 0 }));
                toast.success("Swept idle background services (ISS-221).");
              }}
            />
            <AgentLanes
              lanes={store.sdlcLanes}
              selectedRoleId={store.activeRoleLogId}
              modelOptions={MODEL_OPTIONS}
              onChangeModel={(roleId, nextModel) => {
                updateSpike((cur) => ({
                  ...cur,
                  sdlcLanes: cur.sdlcLanes.map((l) => (l.id === roleId ? { ...l, model: nextModel } : l)),
                }));
              }}
              onSelectRole={(roleId) => updateSpike((cur) => ({ ...cur, activeRoleLogId: roleId }))}
            />
            <AgentCli
              harnessName={`Linked Stream · ${activeRoleLane.role} (${activeRoleLane.model})`}
              command={`acp-stream --role=${activeRoleLane.id} --host=${activeRoleLane.hostAlias}`}
              status={activeRoleLane.status}
              entries={activeLogEntries}
            />
          </>
        ) : store.agentTab === "handoff" ? (
          <>
            <AgentHandoff
              title={store.pinnedPrompt}
              sha256="8f4c12e9a7b0314de88c42b1"
              targetHarness={selectedHarness.name}
              staged={store.stagedHandoff}
              artifacts={[
                "bakery-system.svg (Editorial tokens)",
                "bakery-system.mmd",
                "handoff.json",
                "design/screens/bakery.elyx",
              ]}
              onStartInAgent={() => {
                updateSpike((cur) => ({ ...cur, stagedHandoff: true, agentTab: "session", stageStep: "handoff" }));
                toast.success(`Zero-step handoff staged for ${selectedHarness.name} (ISS-222).`);
              }}
              onExportBundle={() => toast.success("Exported deterministic handoff bundle (SHA-256 verified).")}
            />
            <div className="grid gap-2">
              <span className="type-eyebrow text-muted-foreground">Export Formats — SVG Primary, Mermaid Secondary (ISS-222)</span>
              <FileResult
                name="bakery-system.svg"
                format="SVG"
                sizeLabel="18.4 KB"
                fidelityNote="Concrete preset colors preserved, zero var(--)"
                onCopy={() => toast.success("Copied style-faithful SVG markup.")}
                onDownload={() => toast.success("Downloaded bakery-system.svg")}
              />
              <FileResult
                name="bakery-system.mmd"
                format="MERMAID"
                sizeLabel="1.2 KB"
                fidelityNote="Deterministic projectToMermaid output"
                onCopy={() => toast.success("Copied Mermaid source.")}
                onDownload={() => toast.success("Downloaded bakery-system.mmd")}
              />
              <FileResult
                name="handoff.json"
                format="JSON"
                sizeLabel="4.8 KB"
                fidelityNote="Pinned prompt + A2UI model + System IR"
                onCopy={() => toast.success("Copied handoff.json.")}
                onDownload={() => toast.success("Downloaded handoff.json")}
              />
            </div>
          </>
        ) : (
          /* Product Review Eyes: 10 distinct organizational role lenses (ISS-226) */
          <div className="grid gap-3">
            <div>
              <span className="type-eyebrow text-muted-foreground">Product Review Eyes (ISS-226)</span>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Switch across all 10 organizational lenses to inspect product coherence beyond code review.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {REVIEW_EYES_ROLES.map((eye) => (
                <Button
                  key={eye.id}
                  type="button"
                  size="xs"
                  variant={selectedEye.id === eye.id ? "default" : "outline"}
                  aria-pressed={selectedEye.id === eye.id}
                  onClick={() => setSelectedEyeId(eye.id)}
                >
                  {eye.role}
                </Button>
              ))}
            </div>
            <div data-gem="amethyst" className="grid gap-2.5 rounded-xl border border-gem/45 bg-gem-wash/45 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-medium text-foreground">
                  <EyeIcon className="size-3.5 text-gem" aria-hidden="true" />
                  <span>{selectedEye.role}</span>
                </span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {selectedEye.severity}
                </Badge>
              </div>
              <p className="text-[11px] font-medium text-muted-foreground">{selectedEye.lens}</p>
              <p className="text-foreground">{selectedEye.finding}</p>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
                <span className="font-mono text-[10px] text-muted-foreground">
                  Target: {selectedEye.targetLabel}
                </span>
                <Button type="button" size="xs" onClick={pinReviewEye}>
                  <PinIcon className="size-3" aria-hidden="true" />
                  <span>Pin onto canvas</span>
                </Button>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-border/75 bg-background/60 px-3 py-2 text-[11px] text-muted-foreground">
              <CheckCircle2Icon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span>Pinned role notes flow straight into Commenting mode and agent handoffs.</span>
            </div>
          </div>
        )}
      </div>

      <footer className="flex items-center justify-between gap-2 border-t border-border/80 bg-muted/25 px-3.5 py-2 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <LayersIcon className="size-3.5 text-primary" aria-hidden="true" />
          <span>Session: {store.sessionFlow}</span>
        </span>
        <span className="font-mono">A2UI over AG-UI</span>
      </footer>
    </aside>
  );
}
