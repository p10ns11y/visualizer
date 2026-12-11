import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import { Button } from '@ui-sdk/react/button';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from '@ui-sdk/react/dialog';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { Input } from '@ui-sdk/react/input';
import { Radio, RadioGroup } from '@ui-sdk/react/radio';
import type { ThemePreference } from '../sdk/view/tokens';

interface SettingsDialogProps {
  open: boolean;
  canReset: boolean;
  themeOverride: ThemePreference;
  model: string;
  onThemeChange: (theme: ThemePreference) => void;
  onModelChange: (model: string) => void;
  onResetSession: () => void;
  onClose: () => void;
}

export const SettingsDialog: React.FC<SettingsDialogProps> = ({
  open,
  canReset,
  themeOverride,
  model,
  onThemeChange,
  onModelChange,
  onResetSession,
  onClose,
}) => {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogBackdrop className="fixed inset-0 z-50 bg-[var(--scrim)]" />
      <DialogContent
        aria-labelledby="settings-title"
        className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[calc(100%-2rem)] max-w-[480px] rounded-[20px] border border-[var(--line-ui)] bg-[var(--card)] p-5 shadow-[var(--shadow-soft)] space-y-5 text-[var(--ink)] focus:outline-none"
      >
        <div className="flex items-center justify-between border-b border-[var(--warm-line)] pb-3">
          <DialogTitle id="settings-title" className="font-display text-lg font-normal">
            Settings
          </DialogTitle>
          <DialogClose
            aria-label="Close settings"
            className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-full border border-[var(--warm-line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--line-ui)] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </DialogClose>
        </div>

        {/* Theme override (F10) */}
        <section className="space-y-2">
          <h3 className="text-xs font-medium text-[var(--muted)]">Appearance</h3>
          <RadioGroup
            aria-label="Theme preference"
            value={themeOverride}
            onValueChange={(next) => {
              if (next) onThemeChange(next as ThemePreference);
            }}
            className="grid grid-cols-3 gap-2"
          >
            {(['system', 'light', 'dark'] as const).map((opt) => {
              const selected = themeOverride === opt;
              return (
                <Radio
                  key={opt}
                  value={opt}
                  aria-label={opt}
                  render={(props) => (
                    <button
                      {...props}
                      type="button"
                      data-lcv={`theme-${opt}`}
                      className={`min-h-[40px] rounded-lg border text-sm font-medium capitalize cursor-pointer transition-colors ${
                        selected
                          ? 'border-2 border-[var(--teal)] bg-[var(--tint)] text-[var(--ink)]'
                          : 'border-[var(--warm-line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {opt}
                    </button>
                  )}
                />
              );
            })}
          </RadioGroup>
        </section>

        {/* Handoff target model */}
        <section className="space-y-1.5">
          <Field className="block space-y-1.5">
            <FieldLabel className="block text-xs font-medium text-[var(--muted)]">
              Handoff target model ID
            </FieldLabel>
            <Input
              id="settings-model-input"
              type="text"
              value={model === 'unset' ? '' : model}
              onValueChange={(next) => onModelChange(next || 'unset')}
              placeholder="unset (or e.g. claude-sonnet-4, gemini-2.5-pro)"
              className="w-full min-h-[40px] rounded-lg border border-[var(--line-ui)] bg-[var(--inset)] px-3 text-sm text-[var(--ink)] font-mono-code"
            />
          </Field>
          <p className="text-xs text-[var(--muted)]">
            Written to <code className="font-mono-code">handoff.model</code>. Defaults to{' '}
            <code className="font-mono-code">&quot;unset&quot;</code> until named.
          </p>
        </section>

        {/* Local runtime summary (no API keys) */}
        <section className="space-y-2 rounded-xl border border-[var(--warm-line)] bg-[var(--inset)] p-3 text-xs">
          <div className="font-medium text-[var(--ink)]">Local runtime (no API keys)</div>
          <div className="flex justify-between gap-2 text-[var(--muted)]">
            <span>SDK endpoint</span>
            <span className="font-mono-code text-[var(--ink)]">127.0.0.1:4317</span>
          </div>
          <div className="flex justify-between gap-2 text-[var(--muted)]">
            <span>MCP stdio</span>
            <span className="font-mono-code text-[var(--ink)]">visualizer start mcp</span>
          </div>
          <div className="flex justify-between gap-2 text-[var(--muted)]">
            <span>Status connector</span>
            <span className="font-mono-code text-[var(--ink)]">Vercel (read-only via ACP)</span>
          </div>
        </section>

        <div className="flex items-center justify-between gap-2 pt-1">
          {canReset ? (
            <Button
              type="button"
              data-lcv="settings-reset"
              onClick={() => {
                onClose();
                onResetSession();
              }}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg border border-[var(--gem-ruby)] bg-[var(--gem-ruby-light)] text-xs font-medium text-[var(--ink)] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset session
            </Button>
          ) : (
            <span />
          )}
          <Button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 rounded-lg border border-[var(--line-ui)] bg-[var(--card)] text-sm font-medium text-[var(--ink)] hover:bg-[var(--tint)] cursor-pointer"
          >
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
