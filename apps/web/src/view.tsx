import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import {
  defaultTemplate,
  emptyDesign,
  emptyTools,
  listedGaps,
  onStartScreen,
  openGaps,
  settleDecision,
  startPhase,
  toolPresets,
  viewFor,
  type Answers,
  type Design,
  type FlowState,
  type QuestionId,
  emptyStart,
  type AttachmentMeta,
  type Start,
  type TemplateChoice,
  type ToolChoices,
  type ViewNode,
} from "@visualizer/core";
import { lazy } from "react";
import { createPortal } from "react-dom";
import { AskView } from "./ask-view.js";
import { BuildView } from "./build-view.js";
import { StageBody } from "./motion/chrome.js";
import { HandoffView } from "./handoff-view.js";
import { StartScreen } from "./start-view.js";
import { StageMark } from "./stage-mark.js";
import { GemMark } from "./ui/gem-mark.js";
import { LazyBoundary } from "./error-boundary.js";
import { takeForceError } from "./force-error.js";

function loadEdit() {
  if (takeForceError("import")) return Promise.reject(new Error("forced"));
  return import("./edit-view.js");
}

function loadTools() {
  if (takeForceError("import")) return Promise.reject(new Error("forced"));
  return import("./tools-view.js");
}

const EditView = lazy(loadEdit);
const ToolsView = lazy(loadTools);

function laterCopy(tools: ToolChoices, modelId: string): { tools: string; model: string } {
  const picked = toolPresets.filter((tool) => tools.picked.includes(tool.id)).map((tool) => tool.label);
  return {
    tools: picked.length === 0 ? "No tools picked." : picked.join(", "),
    model: modelId === "" ? "Model unset." : modelId,
  };
}

function StageHold() {
  return (
    <div className="stage-hold" data-stage-hold="" role="status">
      <span className="micro">Loading</span>
    </div>
  );
}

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
  onWords,
  onDesign,
  onTools,
  onClearSession,
  modelId,
  onModel,
  template,
  onTemplate,
  pipSlot,
  chips,
  loading,
  moment,
  motion,
  start,
  onText,
  onAttach,
  onDetach,
  settingsOpen,
  onOpenSettings,
}: {
  start: Start;
  settingsOpen: boolean;
  onText: (text: string) => void;
  onAttach: (meta: AttachmentMeta) => void;
  onDetach: (name: string) => void;
  onOpenSettings: () => void;
  node: ViewNode;
  stage: FlowState["stage"];
  answers: Answers;
  chips: Answers;
  loading: boolean;
  moment: string;
  design: Design;
  tools: ToolChoices;
  modelId: string;
  onModel: (modelId: string) => void;
  template: TemplateChoice;
  onTemplate: (next: TemplateChoice) => void;
  onAnswer: (id: QuestionId, value: string, from?: DOMRect) => void;
  onWords: (id: QuestionId, text: string) => void;
  onDesign: (update: (current: Design) => Design) => void;
  onTools: (next: ToolChoices) => void;
  onClearSession?: () => void;
  pipSlot: HTMLElement | null;
  motion: FlowState["motion"];
}) {
  switch (node.kind) {
    case "stage-mark":
      return onStartScreen(startPhase({ answers, design, start })) ? null : <StagePip stage={stage} pipSlot={pipSlot} />;
    case "ask":
      if (onStartScreen(startPhase({ answers, design, start }))) {
        return (
          <StartScreen
            start={start}
            onAnswer={(value, from) => onAnswer("what", value, from)}
            onText={onText}
            onAttach={onAttach}
            onDetach={onDetach}
            settingsOpen={settingsOpen}
            onOpenSettings={onOpenSettings}
          />
        );
      }
      return (
        <AskView
          answers={answers}
          chips={chips}
          gaps={openGaps(answers, design)}
          cards={listedGaps(answers, design)}
          onAnswer={onAnswer}
          onWords={onWords}
          onSettle={(id) => onDesign((current) => settleDecision(current, id))}
          loading={loading}
          moment={moment}
        />
      );
    case "edit":
      return (
        <LazyBoundary
          load={loadEdit}
          view={EditView}
          fallback={<StageHold />}
          props={{
            answers,
            design,
            tools,
            onAnswer,
            onWords,
            onDesign,
            template,
            onTemplate,
            chips,
            moment,
          }}
        />
      );
    case "tools":
      return (
        <LazyBoundary
          load={loadTools}
          view={ToolsView}
          fallback={<StageHold />}
          props={{
            answers,
            design,
            tools,
            onAnswer,
            onWords,
            onDesign,
            onTools,
          }}
        />
      );
    case "handoff":
      return (
        <HandoffView
          answers={answers}
          design={design}
          tools={tools}
          modelId={modelId}
          onModel={onModel}
          template={template}
          onDesign={onDesign}
          onClearSession={onClearSession}
          moment={moment}
        />
      );
    case "build":
      return <BuildView answers={answers} design={design} tools={tools} motion={motion} onDesign={onDesign} />;
    case "collapsible": {
      const copy = laterCopy(tools, modelId);
      return (
        <Collapsible className="later">
          <CollapsibleTrigger className="later-toggle">{node.label}</CollapsibleTrigger>
          <CollapsiblePanel>
            <div className="later-body" data-later="">
              <p>{copy.tools}</p>
              <p>{copy.model}</p>
            </div>
          </CollapsiblePanel>
        </Collapsible>
      );
    }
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
  onWords = () => undefined,
  onDesign = () => undefined,
  onTools = () => undefined,
  onClearSession,
  modelId = "",
  onModel = () => undefined,
  template = defaultTemplate,
  onTemplate = () => undefined,
  pipSlot = null,
  chips = answers,
  loading = false,
  moment = "",
  start = emptyStart,
  onText = () => undefined,
  onAttach = () => undefined,
  onDetach = () => undefined,
  settingsOpen = false,
  onOpenSettings = () => undefined,
}: {
  settingsOpen?: boolean;
  start?: Start;
  onText?: (text: string) => void;
  onAttach?: (meta: AttachmentMeta) => void;
  onDetach?: (name: string) => void;
  onOpenSettings?: () => void;
  flow: FlowState;
  answers: Answers;
  chips?: Answers;
  loading?: boolean;
  moment?: string;
  design?: Design;
  tools?: ToolChoices;
  modelId?: string;
  onModel?: (modelId: string) => void;
  template?: TemplateChoice;
  onTemplate?: (next: TemplateChoice) => void;
  onAnswer: (id: QuestionId, value: string, from?: DOMRect) => void;
  onWords?: (id: QuestionId, text: string) => void;
  onDesign?: (update: (current: Design) => Design) => void;
  onTools?: (next: ToolChoices) => void;
  onClearSession?: () => void;
  pipSlot?: HTMLElement | null;
}) {
  const spec = viewFor(flow.mode, flow.stage);
  const later = spec.nodes.some((node) => node.kind === "collapsible");
  return (
    <StageBody stage={spec.stage}>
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
            chips={chips}
            loading={loading}
            moment={moment}
            design={design}
            tools={tools}
            onAnswer={onAnswer}
            onWords={onWords}
            onDesign={onDesign}
            onTools={onTools}
            onClearSession={onClearSession}
            modelId={modelId}
            onModel={onModel}
            template={template}
            onTemplate={onTemplate}
            pipSlot={pipSlot}
            motion={flow.motion}
            start={start}
            onText={onText}
            onAttach={onAttach}
            onDetach={onDetach}
            settingsOpen={settingsOpen}
            onOpenSettings={onOpenSettings}
          />
        ))}
      </section>
    </StageBody>
  );
}
