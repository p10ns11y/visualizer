import { useState } from "react";
import {
  ActivityFeed,
  AgentGraph,
  AgentLanes,
  AgentPlan,
  ApprovalPrompt,
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Stepper,
  toast,
} from "@/ui";
import {
  ENSEMBLY_ACTIVITY,
  FLOW_GRAPH_EDGES,
  FLOW_GRAPH_NODES,
  MODEL_OPTIONS,
  SDLC_PLAN_STEPS,
} from "./spikeFixtures";
import { updateSpike, useSpikeStore } from "./spikeStore";

export function SpikeFlowGraphCanvas() {
  const store = useSpikeStore();
  const [selectedNodeId, setSelectedNodeId] = useState<string>("graph");
  const [approvalStatus, setApprovalStatus] = useState<"pending" | "approved" | "rejected">("pending");

  const selectedNode = FLOW_GRAPH_NODES.find((n) => n.id === selectedNodeId) ?? FLOW_GRAPH_NODES[0]!;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="type-eyebrow text-muted-foreground">SDLC Layers &amp; Loop Constraints (ISS-109 · ISS-118 · ISS-242)</span>
          <h2 className="type-display text-lg text-foreground">
            Explicit Interconnected Graph &amp; Model-per-Role Assignment
          </h2>
        </div>
        <Stepper
          steps={[
            { id: "intent", label: "Intent", status: store.stageStep === "intent" ? "current" : "done" },
            {
              id: "shape",
              label: "Shape & Spec",
              status: store.stageStep === "shape" ? "current" : store.stageStep === "intent" ? "upcoming" : "done",
            },
            {
              id: "review",
              label: "Verify & Eyes",
              status: store.stageStep === "review" ? "current" : store.stageStep === "handoff" ? "done" : "upcoming",
            },
            { id: "handoff", label: "Approve & Handoff", status: store.stageStep === "handoff" ? "current" : "upcoming" },
          ]}
          onSelect={(id) =>
            updateSpike((cur) => ({
              ...cur,
              stageStep: id as typeof cur.stageStep,
            }))
          }
        />
      </div>

      {/* Interconnected Graph rendered with @chenglou/pretext multiline SVG label layout */}
      <AgentGraph
        nodes={FLOW_GRAPH_NODES}
        edges={FLOW_GRAPH_EDGES}
        selectedId={selectedNodeId}
        onSelect={(node) => setSelectedNodeId(node.id)}
      />

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.25fr)_minmax(290px,0.9fr)]">
        <div className="grid gap-3">
          <Card className="bg-card shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center justify-between text-xs">
                <span>Model per SDLC Role with Linked ACP Stream (ISS-118)</span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  Full provenance
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <AgentLanes
                lanes={store.sdlcLanes}
                selectedRoleId={store.activeRoleLogId}
                modelOptions={MODEL_OPTIONS}
                onChangeModel={(roleId, nextModel) => {
                  updateSpike((cur) => ({
                    ...cur,
                    sdlcLanes: cur.sdlcLanes.map((l) => (l.id === roleId ? { ...l, model: nextModel } : l)),
                  }));
                  toast.success(`Assigned ${nextModel} to role.`);
                }}
                onSelectRole={(roleId) => {
                  updateSpike((cur) => ({
                    ...cur,
                    activeRoleLogId: roleId,
                    activeDrawer: "agent",
                    agentTab: "fleet",
                  }));
                }}
              />
            </CardContent>
          </Card>

          <AgentPlan
            title="Three-Layer SDLC Lifecycle (ISS-109)"
            steps={SDLC_PLAN_STEPS}
            onSelectStep={(step) => toast.info(`${step.layer}: ${step.title}`)}
          />
        </div>

        <div className="grid content-start gap-3">
          <Card className="bg-card shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center justify-between text-xs">
                <span>Selected Graph Node</span>
                <Badge variant="secondary" className="font-mono text-[10px]">
                  {selectedNode.layer}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-1.5 text-xs">
              <p className="font-medium text-foreground">{selectedNode.title}</p>
              <p className="text-muted-foreground">{selectedNode.subtitle}</p>
              <p className="font-mono text-[11px] text-muted-foreground">
                Flat XState transition · zero hidden prompt-loop middleware.
              </p>
            </CardContent>
          </Card>

          <ApprovalPrompt
            heading="Single Approval Boundary (ISS-109 · ISS-242)"
            detail="Deterministic checks passed; Decision Model requests operator approval before committing bakery order schema handoff."
            risk="irreversible"
            status={approvalStatus}
            onApprove={() => {
              setApprovalStatus("approved");
              updateSpike((cur) => ({ ...cur, stageStep: "handoff" }));
              toast.success("Boundary approved. Ready for deterministic handoff.");
            }}
            onReject={() => {
              setApprovalStatus("rejected");
              toast.info("Boundary held — returning to Shape stage.");
            }}
          />

          <Card className="bg-card shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-xs">Recent Loop Transitions</CardTitle>
            </CardHeader>
            <CardContent>
              <ActivityFeed items={ENSEMBLY_ACTIVITY.slice(0, 3)} />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
