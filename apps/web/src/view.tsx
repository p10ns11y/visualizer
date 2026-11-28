import { Button } from "@ui-sdk/react/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import {
  emptyDesign,
  emptyTools,
  openGaps,
  settleDecision,
  viewFor,
  type Answers,
  type Design,
  type FlowState,
  type QuestionId,
  type ToolChoices,
  type ViewNode,
} from "@visualizer/core";
import { lazy, Suspense } from "react";
import { createPortal } from "react-dom";
import { AskView } from "./ask-view.js";
import { HandoffView } from "./handoff-view.js";
import { StageMark } from "./stage-mark.js";
import { GemMark } from "./ui/gem-mark.js";

const EditView = lazy(() => import("./edit-view.js"));
const ToolsView = lazy(() => import("./tools-view.js"));

function StagePip({ stage, pipSlot }: { stage: FlowState["stage"]; pipSlot: HTMLElement | null }) {
  const mark = <StageMark stage={stage}><GemMark size={10} /></StageMark>;
  if (pipSlot === null) return mark;
  return createPortal(mark, pipSlot);
}

function ViewNodeView({
  node,
  stage,
  answers,
  design,
  tools,
  onAnswer,
  onDesign,
  onTools,
  modelId,
  onModel,
  pipSlot,
}: {
  node: ViewNode;
  stage: FlowState["stage"];
  answers: Answers;
  design: Design;
  tools: ToolChoices;
  modelId: string;
  onModel: (modelId: string) => void;
  onAnswer: (id: QuestionId, value: string) => void;
  onDesign: (update: (current: Design) => Design) => void;
  onTools: (next: ToolChoices) => void;
  pipSlot: HTMLElement | null;
}) {
  switch (node.kind) {
    case "stage-mark":
      return <StagePip stage={stage} pipSlot={pipSlot} />;
    case "ask":
      return (
        <AskView
          answers={answers}
          gaps={openGaps(answers, design)}
          onAnswer={onAnswer}
          onSettle={(id) => onDesign((current) => settleDecision(current, id))}
        />
      );
    case "edit":
      return (
        <Suspense fallback={null}>
          <EditView
            answers={answers}
            design={design}
            tools={tools}
            onAnswer={onAnswer}
            onDesign={onDesign}
          />
        </Suspense>
      );
    case "tools":
      return (
        <Suspense fallback={null}>
          <ToolsView
            answers={answers}
            design={design}
            tools={tools}
            onAnswer={onAnswer}
            onDesign={onDesign}
            onTools={onTools}
          />
        </Suspense>
      );
    case "handoff":
      return (
        <HandoffView
          answers={answers}
          design={design}
          tools={tools}
          modelId={modelId}
          onModel={onModel}
        />
      );
    case "button":
      return <Button onClick={() => undefined}>{node.label}</Button>;
    case "collapsible":
      return (
        <Collapsible className="later" defaultOpen>
          <CollapsibleTrigger aria-label={node.label} className="later-toggle" />
          <CollapsiblePanel>{node.label}</CollapsiblePanel>
        </Collapsible>
      );
    default: {
      const unreachable: never = node;
      return unreachable;
    }
  }
}

export function StageView({
  flow,
  answers,
  design = emptyDesign,
  tools = emptyTools,
  onAnswer,
  onDesign = () => undefined,
  onTools = () => undefined,
  modelId = "",
  onModel = () => undefined,
  pipSlot = null,
}: {
  flow: FlowState;
  answers: Answers;
  design?: Design;
  tools?: ToolChoices;
  modelId?: string;
  onModel?: (modelId: string) => void;
  onAnswer: (id: QuestionId, value: string) => void;
  onDesign?: (update: (current: Design) => Design) => void;
  onTools?: (next: ToolChoices) => void;
  pipSlot?: HTMLElement | null;
}) {
  const spec = viewFor(flow.mode, flow.stage);
  const later = spec.nodes.some((node) => node.kind === "collapsible");
  return (
    <section
      className="view"
      data-view={spec.stage}
      data-mode={spec.mode}
      data-panel={later ? "later" : undefined}
    >
      {spec.nodes.map((node) => (
        <ViewNodeView
          key={node.kind}
          node={node}
          stage={spec.stage}
          answers={answers}
          design={design}
          tools={tools}
          onAnswer={onAnswer}
          onDesign={onDesign}
          onTools={onTools}
          modelId={modelId}
          onModel={onModel}
          pipSlot={pipSlot}
        />
      ))}
    </section>
  );
}
