import React from 'react';
import { ArrowUpRight, Layers, SlidersHorizontal, FileJson2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { buildAppSheetForType } from '../sdk/sheets/templates';
import { APP_TYPE_CARDS, extractPromptSignals, QUESTION_TABLE } from '../sdk/start/extraction';
import type { AppType } from '../sdk/types';

interface OnboardingPreviewStripProps {
  previewType: AppType;
  promptText: string;
  onOpenPreview: (type: AppType) => void;
}

export const OnboardingPreviewStrip: React.FC<OnboardingPreviewStripProps> = ({
  previewType,
  promptText,
  onOpenPreview,
}) => {
  const [activeTab, setActiveTab] = React.useState<'sketch' | 'questions' | 'handoff'>('sketch');
  const signals = React.useMemo(() => extractPromptSignals(promptText), [promptText]);
  const cardMeta = APP_TYPE_CARDS.find((c) => c.id === previewType) ?? APP_TYPE_CARDS[1];
  const sampleSheet = React.useMemo(
    () => buildAppSheetForType(previewType, { promptText }),
    [previewType, promptText],
  );
  const questions = QUESTION_TABLE[previewType];
  const previewBoxes = sampleSheet.items.filter((i) => i.kind !== 'arrow').slice(0, 3);

  return (
    <section
      aria-label="Live Visualizer preview"
      className="relative z-10 w-full max-w-[980px] mx-auto mt-auto pt-4"
    >
      <div className="rounded-t-[24px] border-t border-x border-[var(--warm-line)] bg-[var(--card)]/95 backdrop-blur-sm shadow-[var(--shadow-soft)] px-4 pt-3.5 pb-4 sm:px-5">
        {/* Header bar of the bottom tray: interactive tabs + launch cue */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--warm-line)]">
          <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="How Visualizer works">
            {[
              { id: 'sketch' as const, label: '1. Live sketch', icon: Layers },
              { id: 'questions' as const, label: '2. Three questions', icon: SlidersHorizontal },
              { id: 'handoff' as const, label: '3. Handoff JSON', icon: FileJson2 },
            ].map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-2.5 sm:px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    selected
                      ? 'bg-[var(--tint)] text-[var(--ink)] border border-[var(--teal-line)]'
                      : 'text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--inset)] border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onOpenPreview(previewType)}
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[34px] text-xs font-medium text-[var(--ink)] hover:text-[var(--teal)] transition-colors cursor-pointer whitespace-nowrap px-2 py-1 rounded-md focus-visible:outline-2 focus-visible:outline-[var(--teal)]"
          >
            <span>Open {cardMeta.label} board</span>
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Animated live self-explaining stage */}
        <div className="pt-3 min-h-[96px]">
          <AnimatePresence mode="wait">
            {activeTab === 'sketch' && (
              <motion.div
                key={`sketch-${previewType}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
              >
                {previewBoxes.map((item) => {
                  const [titleLine, subLine] = item.label.split('\n');
                  const gemLight =
                    item.gem && item.gem !== 'citrine' ? `var(--gem-${item.gem}-light)` : 'var(--inset)';
                  const gemBorder =
                    item.gem && item.gem !== 'rose-quartz' && item.gem !== 'citrine'
                      ? `var(--gem-${item.gem})`
                      : 'var(--line-ui)';
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl px-3 py-2.5 border transition-colors"
                      style={{
                        backgroundColor: gemLight,
                        borderColor: gemBorder,
                      }}
                    >
                      <div className="text-xs font-semibold text-[var(--ink)] truncate">{titleLine}</div>
                      <div className="text-[11px] text-[var(--ink)] opacity-85 truncate mt-0.5">
                        {subLine ?? `${cardMeta.label} node · editable on canvas`}
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            )}

            {activeTab === 'questions' && (
              <motion.div
                key={`questions-${previewType}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
              >
                {questions.map((q, idx) => {
                  const hintVal = signals.hints[q.id];
                  const hintOpt = hintVal ? q.options.find((o) => o.value === hintVal) : undefined;
                  return (
                    <div
                      key={q.id}
                      className={`rounded-xl px-3 py-2.5 border ${
                        hintOpt
                          ? 'bg-[var(--tint)] border-[var(--teal-line)]'
                          : 'bg-[var(--inset)] border-[var(--warm-line)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono-code text-[var(--muted)]">
                        <span>
                          0{idx + 1}. {q.id}
                        </span>
                        {hintOpt && <span className="text-[var(--teal)] font-medium">Cue matched</span>}
                      </div>
                      <div className="text-xs font-medium text-[var(--ink)] truncate mt-1">{q.prompt}</div>
                      <div className="text-[11px] text-[var(--muted)] truncate mt-0.5">
                        {hintOpt ? `Suggested: ${hintOpt.label}` : q.options.map((o) => o.label).slice(0, 2).join(' · ')}
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            )}

            {activeTab === 'handoff' && (
              <motion.div
                key={`handoff-${previewType}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-stretch"
              >
                <div className="sm:col-span-2 rounded-xl border border-[var(--warm-line)] bg-[var(--inset)] px-3 py-2 font-mono-code text-[11px] text-[var(--ink)] leading-relaxed overflow-hidden">
                  {`{ "template": "${previewType}", "model": "unset", "tools": ${JSON.stringify(cardMeta.tools)}, "focus": ${JSON.stringify(signals.topics.slice(0, 3))} }`}
                </div>
                <div className="rounded-xl border border-[var(--warm-line)] bg-[var(--inset)] px-3 py-2 flex flex-col justify-center">
                  <div className="text-xs font-medium text-[var(--ink)]">Deterministic &amp; local</div>
                  <div className="text-[11px] text-[var(--muted)] mt-0.5">
                    Same SHA-256 across UI, WebMCP, and CLI with zero export API calls.
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
};
