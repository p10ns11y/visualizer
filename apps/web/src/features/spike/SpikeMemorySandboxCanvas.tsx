import { ShieldAlertIcon, TerminalIcon } from "lucide-react";
import { useState } from "react";
import {
  ActivityFeed,
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CodeBlock,
  ContextWindow,
  HoldButton,
  JsonInspector,
  LockedAction,
  PermissionRequest,
  TraceWaterfall,
  toast,
} from "@/ui";
import { ENSEMBLY_ACTIVITY, MEMORY_SEGMENTS } from "./spikeFixtures";
import { updateSpike, useSpikeStore } from "./spikeStore";

export function SpikeMemorySandboxCanvas() {
  const store = useSpikeStore();
  const [selectedSpanId, setSelectedSpanId] = useState<string>(store.traceSpans[3]?.id ?? "tr-4");
  const [permState, setPermState] = useState<"allowed" | "declined" | undefined>(undefined);

  const selectedSpan = store.traceSpans.find((s) => s.id === selectedSpanId) ?? store.traceSpans[0]!;
  const usedTokens = MEMORY_SEGMENTS.reduce((sum, s) => sum + s.tokens, 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="type-eyebrow text-muted-foreground">
            Sandbox Boundary, Memory &amp; Runtime (ISS-216 · ISS-243 · ISS-163)
          </span>
          <h2 className="type-display text-lg text-foreground">
            Non-Disableable Sandbox, Forensic Trace &amp; Ensembly Memory Layer
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="destructive" className="font-mono text-[10px] uppercase">
            1 outside crossing
          </Badge>
          <Badge variant="secondary" className="font-mono text-[10px] uppercase">
            1 injected extension event
          </Badge>
        </div>
      </div>

      {/* ISS-216 Non-disableable sandbox invariant */}
      <LockedAction
        title="Default Install-Directory Sandbox Confinement"
        policyLabel="NON-DISABLEABLE · SOLE MODE"
        reason="Visualizer and every attached ACP harness are locked to the workspace sandbox directory. There is no opt-out toggle; any crossing outside this boundary must carry an explicit `outside` or `injected` label and forensic trace."
      />

      <div className="grid gap-3 xl:grid-cols-2">
        <div className="grid content-start gap-3">
          <TraceWaterfall
            spans={store.traceSpans}
            totalMs={520}
            selectedId={selectedSpan.id}
            onSelect={(span) => setSelectedSpanId(span.id)}
          />

          <JsonInspector
            title={`Forensic Provenance · ${selectedSpan.label}`}
            data={{
              spanId: selectedSpan.id,
              actor: selectedSpan.actor,
              hostAlias: selectedSpan.hostAlias,
              crossing: selectedSpan.crossing,
              startMs: selectedSpan.startMs,
              durationMs: selectedSpan.durationMs,
              sandboxConfinement: "enforced:install-dir",
              signature: "adaptate-v4:sha256:9f3a8c4e",
            }}
          />

          <Card className="bg-card shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-xs">
                <ShieldAlertIcon className="size-3.5 text-destructive" aria-hidden="true" />
                <span>Explicit Outside Crossing Gate (ISS-216)</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2.5">
              <PermissionRequest
                title="Read external bakery-orders assets"
                command="fs.mount_outside --read-only ~/projects/bakery-orders/assets"
                layerDecision="Decision Model: outside-sandbox read cannot auto-approve. Labelled `outside` in audit trail."
                crossingLabel="outside"
                resolved={permState}
                onAllowOnce={() => {
                  setPermState("allowed");
                  updateSpike((cur) => ({ ...cur, outsideCrossingApproved: true }));
                  toast.success("Explicit `outside` mount approved once and recorded.");
                }}
                onDecline={() => {
                  setPermState("declined");
                  toast.info("Outside crossing declined.");
                }}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/75 bg-background/60 p-2.5 text-xs">
                <span className="text-muted-foreground">High-impact boundary confirmation:</span>
                <HoldButton
                  label="Hold to attest outside mount"
                  holdingLabel="Holding…"
                  doneLabel="Outside crossing attested"
                  onConfirm={() => {
                    updateSpike((cur) => ({ ...cur, outsideCrossingApproved: true }));
                    toast.success("Forensic attestation recorded in trace log.");
                  }}
                />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid content-start gap-3">
          {/* ISS-243 Memory and Data Layer */}
          <ContextWindow usedTokens={usedTokens} maxTokens={64000} segments={MEMORY_SEGMENTS} />

          <Card className="bg-card shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center justify-between text-xs">
                <span>Ensembly Append-Only Record Core &amp; Reservoir (ISS-243)</span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  drain &ge; inflow
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2.5">
              <ActivityFeed items={ENSEMBLY_ACTIVITY} />
              <JsonInspector
                title="Settled Decision Record (Bitemporal ISS-243)"
                defaultExpanded={false}
                data={{
                  card: "pickup-window",
                  choice: store.a2uiDataModel.pickupWindow,
                  note: store.a2uiDataModel.dietaryNote,
                  by: "operator",
                  seq: 42,
                  supersedes: 39,
                  tableLayer: "user-layer (isolated from shipped defaults)",
                }}
              />
            </CardContent>
          </Card>

          {/* ISS-163 tui-sdk, unkernel, Adaptate v4 advanced boundaries */}
          <Card className="bg-card shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-xs">
                <TerminalIcon className="size-3.5 text-primary" aria-hidden="true" />
                <span>Adaptate v4 · unkernel · tui-sdk Boundaries (ISS-163)</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-xs">
              <div className="grid gap-1.5 sm:grid-cols-3">
                {[
                  { name: "Adaptate v4", role: "admitStream + partial AG-UI", badge: "Active · MIT" },
                  { name: "unkernel", role: "Optional Node micro-VM (~0.3s)", badge: "Node-only · dynamic" },
                  { name: "tui-sdk", role: "Optional terminal cockpit", badge: "visualizer tui" },
                ].map((item) => (
                  <div key={item.name} className="grid gap-1 rounded-xl border border-border/80 bg-background/60 p-2.5">
                    <span className="font-mono font-medium text-foreground">{item.name}</span>
                    <span className="text-[11px] text-muted-foreground">{item.role}</span>
                    <Badge variant="outline" className="w-fit font-mono text-[9px]">
                      {item.badge}
                    </Badge>
                  </div>
                ))}
              </div>
              <CodeBlock
                label="Optional TUI Cockpit & Node Sandbox Probe"
                code={`visualizer tui --attach loopback:4319 --ag-ui-stream\n# Node runner dynamic probe: admitStream(unkernel-alpine.img, sha256)`}
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
