export { shellScreen, shellScreenDocument, shellScreenSchema } from "./shell.js";
export type { ShellScreen } from "./shell.js";

export { flowMachine, flowStateIds } from "./flow/machine.js";
export {
  answerQuestion,
  answersOf,
  choicesOf,
  encodeAnswers,
  knownAnswer,
  nextSeq,
  ownChoice,
  questionIds,
  questions,
} from "./ask/questions.js";
export type {
  Answers,
  Choices,
  Decision,
  Hand,
  HoldKind,
  Question,
  QuestionId,
  ReachKind,
  WhatKind,
  WhoKind,
} from "./ask/questions.js";
export { canStart, hasAnswers, isAnswered, setWords, startReason, wordsOf } from "./ask/words.js";
export { defaultTemplate, TemplateChoiceSchema, templateFor, templateIds, templateUses } from "./ask/templates.js";
export type { FrameNode, TemplateChoice, TemplateId, WireframeTemplate } from "./ask/templates.js";
export {
  decisionIds,
  decisionLabel,
  emptyDesign,
  encodeGaps,
  gapReason,
  gapRules,
  listedGaps,
  openGaps,
  settleDecision,
} from "./ask/gaps.js";
export type { DecisionId, Design, DesignPage, Gap, ListedGap, Place } from "./ask/gaps.js";
export {
  closeReading,
  designAfterWhat,
  designForTemplate,
  encodeDesign,
  nudgeElement,
  openElementPage,
  placeElement,
  rememberPlaces,
  selectElement,
} from "./edit/design.js";
export { homePlace, homePlaces, placeStep, wireElements } from "./edit/elements.js";
export type { WireElement } from "./edit/elements.js";
export { choicesFrom, emptyTools, encodeTools, toggleTool, toolPresets } from "./tools/presets.js";
export type { ToolChoices, ToolId } from "./tools/presets.js";
export { buildPlate } from "./view/build-plate.js";
export type { BuildPart, BuildPlate } from "./view/build-plate.js";
export { flowGraphPairs, missingViewCoverage, viewFor, viewMap } from "./view/map.js";
export { burstTokens, cssTokenNames, cssTokens, gemGroups, gemIds, gems, themes, tokenCss } from "./view/tokens.js";
export type { Gem, GemId, GemTone, Theme } from "./view/tokens.js";
export type { ViewNode, ViewSpec } from "./view/map.js";
export {
  HandoffDecisionSchema,
  HandoffSchema,
  buildHandoff,
  exportWords,
  handoffFiles,
  handoffJson,
  hashedBodyFrom,
  normalizeText,
  trimInstruction,
  unsetModelTag,
  wrapEnvelope,
} from "./handoff/export.js";
export type { DecisionInput, Handoff, HandoffDecision, HandoffEnvelope, HandoffInput } from "./handoff/export.js";
export { boilerplate, BoilerplateSchema } from "./edit/boilerplate.js";
export type { Boilerplate, BoilerplatePart } from "./edit/boilerplate.js";
export { skeletonHtml } from "./handoff/skeleton.js";
export { cardSpec, gapCards, hasChoice } from "./decide/cards.js";
export type { CardChoice, CardSpec } from "./decide/cards.js";
export { openDecisionList, openDecisionWarning } from "./decide/open.js";
export type { OpenDecision } from "./decide/open.js";
export {
  confirmDecision,
  confirmedDecisions,
  decide,
  emptyDecisions,
  hasDecisions,
  isConfirmed,
  noteDecision,
} from "./decide/records.js";
export type { DecisionRecord, Decisions } from "./decide/records.js";
export { changedContext, emptyContext, handoffInputOf, isEmptyContext, liveDecisions, restoredFocus } from "./flow/context.js";
export type { Context } from "./flow/context.js";
export { applyFlowEvent, createFlow, flowAtStage, flowCan, flowValueKey, readFlowValue } from "./flow/apply.js";
export type { FlowConflict, FlowResult } from "./flow/apply.js";
export { applySession, contextEventTypes, createSession, sessionMachine } from "./flow/session.js";
export type { ContextEvent, SessionEvent, SessionState } from "./flow/session.js";
export { onStartScreen, startPhase } from "./start/phase.js";
export type { StartPhase } from "./start/phase.js";
export { attachAccept, attachmentLimit, emptyStart, refuseAttachment } from "./start/schema.js";
export type { AttachRefusal, Attachment, AttachmentMeta, Start } from "./start/schema.js";
export {
  FlowEventSchema,
  FlowLogEntrySchema,
  FlowModeSchema,
  FlowMotionSchema,
  FlowStageSchema,
  FlowStateSchema,
  flowEventTypes,
  flowModes,
  flowMotions,
  flowStages,
  eventLogLimit,
  eventLogWindow,
  logLine,
  recentLog,
  stageLabel,
  stageLine,
} from "./flow/schema.js";
export type {
  FlowActor,
  FlowEvent,
  FlowLogEntry,
  FlowMode,
  FlowMotion,
  FlowStage,
  FlowState,
} from "./flow/schema.js";
export { screenSnapshot, screenSnapshotKeys } from "./view/snapshot.js";
export type { ScreenLogLine, ScreenSnapshot } from "./view/snapshot.js";
export { stageGem, stageEdge, stageNodeId, modeNodeId, transitionFor, transitionForFlow } from "./view/transition-for.js";
export type { NamedTransition, TransitionDirection, TransitionName } from "./view/transition-for.js";

export {
  createVersionedSessionStorage,
  isFreshSession,
  readStoredSession,
  storedSessionKey,
  writeStoredSession,
} from "./persist/session.js";
export type { SessionStorage, StoredSession } from "./persist/session.js";
export { createStepStack, trailFor } from "./flow/stack.js";
export type { StepStack } from "./flow/stack.js";
export { createEditStack } from "./flow/edits.js";
export type { EditInputs, EditStack } from "./flow/edits.js";
