import { useId, useState } from "react";
import { PromptInput } from "./ui/prompt-input.js";
import { StarterCards } from "./ui/starter-cards.js";
import type { WhatKind } from "@visualizer/core";

const blockedMessage = "Pick a type or describe what you want";

export const startHeadingId = "start-heading";

function SettingsButton({ open, onOpenSettings }: { open: boolean; onOpenSettings: () => void }) {
  return (
    <button
      type="button"
      className="start-settings"
      data-slot="settings-button"
      data-action="settings"
      aria-label="Settings"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={onOpenSettings}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path
          d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}

export function StartScreen({
  text,
  onAnswer,
  onText,
  settingsOpen,
  onOpenSettings,
}: {
  settingsOpen: boolean;
  text: string;
  onAnswer: (value: WhatKind, from: DOMRect) => void;
  onText: (text: string) => void;
  onOpenSettings: () => void;
}) {
  const hintId = useId();
  const [announce, setAnnounce] = useState("");
  return (
    <div className="start" data-start="">
      <header className="start-head">
        <span className="start-mark">Visualizer</span>
      </header>
      <div className="start-region">
        <h1 id={startHeadingId} tabIndex={-1}>What do you want to make?</h1>
        <p id={hintId} className="start-hint">
          Describe it, or pick a type below.
        </p>
        <PromptInput text={text} describedBy={hintId} onText={onText} onSubmitBlocked={() => setAnnounce(blockedMessage)} />
        <StarterCards onChoose={onAnswer} />
        <p role="status" aria-live="polite" className="sr-only">
          {announce}
        </p>
      </div>
      <SettingsButton open={settingsOpen} onOpenSettings={onOpenSettings} />
    </div>
  );
}
