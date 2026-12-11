import React from 'react';
import { Check, ChevronDown, ChevronUp, Sparkles, X } from 'lucide-react';
import { Button } from '@ui-sdk/react/button';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { Input } from '@ui-sdk/react/input';
import { Radio, RadioGroup } from '@ui-sdk/react/radio';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';
import { Textarea } from '@ui-sdk/react/textarea';
import { extractHintForQuestion, extractPromptSignals, QUESTION_TABLE } from '../sdk/start/extraction';
import type {
  A2uiSurfacePayload,
  AcpStateValue,
  ActorSource,
  AppType,
  AssistStateValue,
  DecisionRecord,
  FlowStateValue,
  GapCard,
  HandoffPayload,
  QuestionId,
} from '../sdk/types';
import { A2uiSurfaceRenderer } from '../surface-registry/A2uiSurfaceRenderer';
import { HandoffPanel } from './HandoffPanel';

interface FoldingSidebarProps {
  open: boolean;
  isNarrow: boolean;
  flow: FlowStateValue;
  assist: AssistStateValue;
  acp: AcpStateValue;
  acpHarness: string;
  acpError: string | null;
  pickedType: AppType;
  promptText: string;
  focusedQuestionId: QuestionId;
  answers: Partial<Record<QuestionId, string>>;
  words: Partial<Record<QuestionId, string>>;
  decisions: Record<string, DecisionRecord>;
  gaps: GapCard[];
  answeredCount: number;
  totalQuestions: number;
  assistSurface: A2uiSurfacePayload | null;
  assistError: string | null;
  handoffData: { handoff: HandoffPayload; open: string[] };
  onClose: () => void;
  onPromptChange: (text: string, by?: ActorSource) => void;
  onFocusQuestion: (id: QuestionId) => void;
  onAnswer: (questionId: QuestionId, value: string, by?: ActorSource) => void;
  onSetWords: (questionId: QuestionId, words: string, by?: ActorSource) => void;
  onConfirmDecision: (cardId: string) => void;
  onAskHelp: (cardId: string, by?: ActorSource) => void;
  onA2uiAction: (actionName: string, context?: Record<string, unknown>, by?: ActorSource) => void;
  onReview: () => void;
  onBackToEdit: () => void;
  onResetFlow: () => void;
  onMarkHandedOff: () => void;
  onSendAcp: (harness: string) => void;
  onRetryAcp: () => void;
  onClearSession: () => void;
}

export const FoldingSidebar: React.FC<FoldingSidebarProps> = ({
  open,
  isNarrow,
  flow,
  assist,
  acp,
  acpHarness,
  acpError,
  pickedType,
  promptText,
  focusedQuestionId,
  answers,
  words,
  decisions,
  gaps,
  answeredCount,
  totalQuestions,
  assistSurface,
  assistError,
  handoffData,
  onClose,
  onPromptChange,
  onFocusQuestion,
  onAnswer,
  onSetWords,
  onConfirmDecision,
  onAskHelp,
  onA2uiAction,
  onReview,
  onBackToEdit,
  onResetFlow,
  onMarkHandedOff,
  onSendAcp,
  onRetryAcp,
  onClearSession,
}) => {
  const [mobileExpanded, setMobileExpanded] = React.useState(true);
  const [copiedCmd, setCopiedCmd] = React.useState<string | null>(null);

  if (!open) return null;

  const questions = QUESTION_TABLE[pickedType];
  const activeQ = questions.find((q) => q.id === focusedQuestionId) ?? questions[0];
  const promptSignals = extractPromptSignals(promptText);

  const copyCommand = (id: string, cmd: string) => {
    navigator.clipboard?.writeText(cmd).catch(() => {});
    setCopiedCmd(id);
    window.setTimeout(() => setCopiedCmd(null), 1600);
  };

  const innerContent =
    flow === 'reviewing' || flow === 'handedOff' ? (
      <HandoffPanel
        flow={flow}
        acp={acp}
        acpHarness={acpHarness}
        acpError={acpError}
        gaps={gaps}
        handoff={handoffData.handoff}
        openGapIds={handoffData.open}
        onBackToEdit={onBackToEdit}
        onResetFlow={onResetFlow}
        onJumpToGap={(gap) => {
          onBackToEdit();
          if (gap.questionId) onFocusQuestion(gap.questionId);
        }}
        onCopyDone={() => {}}
        onMarkHandedOff={onMarkHandedOff}
        onSendAcp={onSendAcp}
        onRetryAcp={onRetryAcp}
        onClearSession={onClearSession}
      />
    ) : (
      <div className="flex flex-col gap-4 h-full">
        {/* Top status row: count only, never percent (AC-03) */}
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--warm-line)]">
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono-code text-[var(--muted)]" data-testid="question-progress">
              {answeredCount} of {totalQuestions} answered
            </span>
          </div>
          {!isNarrow && (
            <Button
              type="button"
              aria-label="Close sidebar"
              onClick={onClose}
              className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-full border border-[var(--warm-line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--line-ui)] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </Button>
          )}
        </div>

        {/* Editable Project Prompt inside Workspace so prompts can be entered or refined anytime */}
        <Field className="rounded-xl border border-[var(--warm-line)] bg-[var(--inset)] p-2.5 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <FieldLabel className="text-xs font-medium text-[var(--muted)]">
              Project prompt
            </FieldLabel>
            {promptSignals.topics.length > 0 && (
              <span className="text-[11px] font-mono-code text-[var(--teal)] truncate max-w-[190px]">
                {promptSignals.topics.slice(0, 3).join(' · ')}
              </span>
            )}
          </div>
          <Textarea
            id="workspace-prompt-input"
            data-lcv="workspace-prompt"
            rows={2}
            autoResize
            value={promptText}
            onValueChange={(next, details) =>
              onPromptChange(next, details.source === 'agent' ? 'agent' : 'human')
            }
            placeholder="Describe or refine what you're building..."
            className="w-full resize-none rounded-lg border border-[var(--warm-line)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none leading-relaxed min-h-[44px] max-h-[120px]"
          />
        </Field>

        {/* Question Stepper Tabs + Focused Question Panel (@ui-sdk/react Tabs) */}
        <Tabs
          value={activeQ.id}
          onValueChange={(next) => {
            if (typeof next === 'string' && next) {
              onFocusQuestion(next as QuestionId);
            }
          }}
          className="space-y-3"
        >
          <TabsList aria-label="Questions" className="flex items-center gap-1.5">
            {questions.map((q, idx) => {
              const isFocused = q.id === activeQ.id;
              const isAnswered = Boolean(answers[q.id]);
              return (
                <TabsTab
                  key={q.id}
                  value={q.id}
                  className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                    isFocused
                      ? 'border-2 border-[var(--teal)] bg-[var(--tint)] text-[var(--ink)]'
                      : isAnswered
                        ? 'border-[var(--gem-emerald)] bg-[var(--gem-emerald-light)] text-[var(--ink)]'
                        : 'border-[var(--warm-line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {idx + 1}. {q.id}
                </TabsTab>
              );
            })}
          </TabsList>

          {questions.map((q) => {
            const currentAnswer = answers[q.id];
            const currentWords = words[q.id] ?? '';
            const hintChoice = extractHintForQuestion(promptText, q.id);
            const activeDecision = decisions[`q:${q.id}`];

            return (
              <TabsPanel
                key={q.id}
                value={q.id}
                className="rounded-[16px] border border-[var(--line-ui)] bg-[var(--card)] p-4 space-y-3"
              >
                <div>
                  <h2 className="font-display text-[1rem] font-normal text-[var(--ink)] leading-snug">
                    {q.prompt}
                  </h2>
                  <p className="text-xs text-[var(--muted)] mt-1">{q.hint}</p>
                  {promptSignals.topics.length > 0 && !currentAnswer && (
                    <p className="text-[11px] font-mono-code text-[var(--muted)] mt-1.5">
                      {hintChoice
                        ? `Narrowing from prompt (${promptSignals.topics.join(' · ')}) — cue highlighted`
                        : `Prompt focus: ${promptSignals.topics.join(' · ')} — pick below or write in your words`}
                    </p>
                  )}
                </div>

                {activeDecision?.by === 'agent' && !activeDecision.confirmed && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--gem-aquamarine)] bg-[var(--gem-aquamarine-light)] px-3 py-2 text-xs text-[var(--ink)]">
                    <span>Agent suggested this.</span>
                    <Button
                      type="button"
                      data-lcv="confirm-agent-pick"
                      data-agent-confirm="Human confirmation required"
                      onClick={() => onConfirmDecision(activeDecision.card)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--line-ui)] bg-[var(--card)] font-medium cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      Confirm
                    </Button>
                  </div>
                )}

                <RadioGroup
                  aria-label={q.prompt}
                  value={currentAnswer && currentAnswer !== '__words__' ? currentAnswer : null}
                  onValueChange={(next, details) => {
                    if (next) {
                      onAnswer(q.id, next, details.source === 'agent' ? 'agent' : 'human');
                    }
                  }}
                  className="space-y-2"
                >
                  {q.options.map((opt) => {
                    const selected = currentAnswer === opt.value;
                    const hinted = hintChoice === opt.value && !currentAnswer;
                    return (
                      <Radio
                        key={opt.value}
                        value={opt.value}
                        aria-label={`${opt.label} — ${opt.hint}`}
                        render={(props) => (
                          <button
                            {...props}
                            type="button"
                            data-lcv={`answer-${q.id}-${opt.value}`}
                            className={`w-full text-left min-h-[44px] rounded-xl px-3 py-2 border transition-colors cursor-pointer ${
                              selected
                                ? 'border-2 border-[var(--teal)] bg-[var(--tint)] text-[var(--ink)]'
                                : 'border-[var(--warm-line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--line-ui)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[14px] font-medium">{opt.label}</span>
                              {selected && (
                                <Check className="w-4 h-4 text-[var(--teal)] shrink-0" aria-hidden="true" />
                              )}
                              {hinted && (
                                <span className="text-[11px] font-medium text-[var(--teal)]">Hint</span>
                              )}
                            </div>
                            <div className="text-xs text-[var(--muted)]">{opt.hint}</div>
                          </button>
                        )}
                      />
                    );
                  })}
                </RadioGroup>

                {/* In my words (F5) */}
                <Field
                  className={`block rounded-xl p-2.5 border ${
                    currentAnswer === '__words__'
                      ? 'border-2 border-[var(--teal)] bg-[var(--tint)]'
                      : 'border-[var(--warm-line)] bg-[var(--inset)]'
                  }`}
                >
                  <FieldLabel className="block text-xs font-medium text-[var(--ink)] mb-1">
                    In my words
                  </FieldLabel>
                  <Input
                    id={`words-${q.id}`}
                    type="text"
                    value={currentWords}
                    onValueChange={(next, details) =>
                      onSetWords(q.id, next, details.source === 'agent' ? 'agent' : 'human')
                    }
                    placeholder="Write a custom answer..."
                    className="w-full min-h-[38px] rounded-lg border border-[var(--warm-line)] bg-[var(--card)] px-2.5 text-sm text-[var(--ink)]"
                  />
                </Field>

                <div className="flex items-center justify-between pt-1">
                  <Button
                    type="button"
                    data-lcv="ask-harness"
                    onClick={(_e, details) =>
                      onAskHelp(`q:${q.id}`, details.source === 'agent' ? 'agent' : 'human')
                    }
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-[var(--line-ui)] bg-[var(--inset)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--tint)] cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    {assist === 'asking' ? 'Asking harness...' : 'Ask harness for options'}
                  </Button>
                </div>
              </TabsPanel>
            );
          })}
        </Tabs>

        {/* Validated A2UI surface rendered from AG-UI bridge (AC-20) */}
        {assist === 'options' && assistSurface && (
          <section aria-label="Agent surface options" className="space-y-2">
            <A2uiSurfaceRenderer
              surface={assistSurface}
              initialDataModel={{
                '/prompt': promptText,
                '/pickedType': pickedType,
                '/topics': promptSignals.topics.join(', '),
              }}
              onAction={onA2uiAction}
            />
          </section>
        )}
        {assistError && (
          <p role="alert" className="text-xs rounded-lg border border-[var(--gem-ruby)] bg-[var(--gem-ruby-light)] p-2.5">
            {assistError}
          </p>
        )}

        {/* Gap & Decision Cards (F5, AC-04) */}
        <section aria-label="Decision cards" className="space-y-2">
          <h3 className="text-xs font-medium text-[var(--muted)]">Decision cards</h3>
          <div className="space-y-2">
            {gaps.map((gap) => {
              const dec = decisions[gap.id];
              const isAgentUnconfirmed = dec?.by === 'agent' && !dec.confirmed;
              return (
                <div
                  key={gap.id}
                  data-gap-status={gap.status}
                  className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                    isAgentUnconfirmed
                      ? 'border-[var(--gem-aquamarine)] bg-[var(--gem-aquamarine-light)]'
                      : gap.status === 'settled'
                        ? 'border-[var(--gem-emerald)] bg-[var(--gem-emerald-light)]'
                        : 'border-[var(--gem-peridot)] bg-[var(--gem-peridot-light)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--ink)]">{gap.title}</span>
                    <span className="font-mono-code text-[11px] text-[var(--ink)]">
                      {isAgentUnconfirmed ? 'Agent pick' : gap.status === 'settled' ? 'Settled' : 'Open'}
                    </span>
                  </div>
                  <p className="text-[var(--ink)] opacity-90">{gap.description}</p>
                  {isAgentUnconfirmed && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px]">Agent suggested: {dec.choice}</span>
                      <Button
                        type="button"
                        data-lcv={`confirm-${gap.id}`}
                        data-agent-confirm="Human confirmation required"
                        onClick={() => onConfirmDecision(gap.id)}
                        className="px-2.5 py-1 rounded border border-[var(--line-ui)] bg-[var(--card)] font-medium text-[var(--ink)] cursor-pointer"
                      >
                        Confirm
                      </Button>
                    </div>
                  )}
                  {gap.status === 'open' && !isAgentUnconfirmed && (
                    <div className="flex items-center gap-2 pt-1">
                      {gap.questionId ? (
                        <Button
                          type="button"
                          onClick={() => onFocusQuestion(gap.questionId!)}
                          className="px-2 py-1 rounded border border-[var(--line-ui)] bg-[var(--card)] text-[var(--ink)] cursor-pointer"
                        >
                          Answer
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          onClick={(_e, details) =>
                            onAskHelp(gap.id, details.source === 'agent' ? 'agent' : 'human')
                          }
                          className="px-2 py-1 rounded border border-[var(--line-ui)] bg-[var(--card)] text-[var(--ink)] cursor-pointer"
                        >
                          Ask harness
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Folded SDK / MCP / ACP entries at bottom (F4) */}
        <section aria-label="Local integrations" className="space-y-1.5 pt-2 border-t border-[var(--warm-line)]">
          {[
            { id: 'sdk', title: 'SDK', cmd: 'npx @p10ns11y/visualizer start sdk', addr: '127.0.0.1:4317' },
            { id: 'mcp', title: 'MCP', cmd: 'npx @p10ns11y/visualizer mcp init --client cursor', addr: 'stdio' },
            { id: 'acp', title: 'ACP', cmd: 'npx @p10ns11y/visualizer start', addr: 'local config' },
          ].map((entry) => (
            <details
              key={entry.id}
              className="rounded-lg border border-[var(--warm-line)] bg-[var(--inset)] px-2.5 py-1.5 text-xs"
            >
              <summary className="cursor-pointer font-medium text-[var(--ink)] flex items-center justify-between">
                <span>{entry.title}</span>
                <span className="font-mono-code text-[11px] text-[var(--muted)]">{entry.addr}</span>
              </summary>
              <div className="mt-2 flex items-center justify-between gap-2">
                <code className="font-mono-code text-[11px] text-[var(--ink)] truncate">{entry.cmd}</code>
                <Button
                  type="button"
                  onClick={() => copyCommand(entry.id, entry.cmd)}
                  className="px-2 py-1 rounded border border-[var(--line-ui)] bg-[var(--card)] text-[11px] font-medium cursor-pointer shrink-0"
                >
                  {copiedCmd === entry.id ? 'Copied' : 'Start / Copy'}
                </Button>
              </div>
            </details>
          ))}
        </section>

        {/* Single primary Teal CTA on this screen: Review & Handoff (AC-13) */}
        <div className="mt-auto pt-2">
          <Button
            type="button"
            data-lcv="review-handoff"
            onClick={onReview}
            className="w-full min-h-[44px] rounded-xl bg-[var(--teal)] hover:bg-[var(--teal-hover)] text-[var(--on-teal)] text-sm font-medium transition-colors cursor-pointer"
          >
            Review &amp; Handoff
          </Button>
        </div>
      </div>
    );

  // Mobile bottom sheet (<=720px, D28, AC-21)
  if (isNarrow) {
    return (
      <aside
        data-testid="folding-sidebar"
        aria-label="Questions and handoff"
        className={`w-full shrink-0 z-30 rounded-t-[20px] border-t border-[var(--line-ui)] bg-[var(--card)] shadow-[var(--shadow-soft)] flex flex-col transition-all ${
          mobileExpanded ? 'h-[56vh]' : 'h-[56px]'
        }`}
      >
        <Button
          type="button"
          data-lcv="mobile-sheet-toggle"
          onClick={() => setMobileExpanded((prev) => !prev)}
          aria-expanded={mobileExpanded}
          className="w-full min-h-[54px] px-4 flex items-center justify-between border-b border-[var(--warm-line)] text-sm font-medium text-[var(--ink)] cursor-pointer shrink-0"
        >
          <span>
            {flow === 'composing'
              ? `Questions · ${answeredCount} of ${totalQuestions} answered`
              : 'Handoff & Export'}
          </span>
          {mobileExpanded ? (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          )}
        </Button>
        {mobileExpanded && <div className="flex-1 overflow-y-auto p-3">{innerContent}</div>}
      </aside>
    );
  }

  return (
    <aside
      data-testid="folding-sidebar"
      aria-label="Questions and handoff"
      className="h-full overflow-y-auto bg-[var(--card)] border-l border-[var(--warm-line)] p-4 chrome-enter"
    >
      {innerContent}
    </aside>
  );
};
