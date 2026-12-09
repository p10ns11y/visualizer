import { useId, useState } from "react";
import { PromptInput } from "./ui/prompt-input.js";
import { StarterCards } from "./ui/starter-cards.js";
import type { AttachmentMeta, Start, WhatKind } from "@visualizer/core";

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
        <path
          d="M9.97 4.68 L10.31 2.14 L13.69 2.14 L14.03 4.68 L15.75 5.39 L17.77 3.83 L20.17 6.23 L18.61 8.25 L19.32 9.97 L21.86 10.31 L21.86 13.69 L19.32 14.03 L18.61 15.75 L20.17 17.77 L17.77 20.17 L15.75 18.61 L14.03 19.32 L13.69 21.86 L10.31 21.86 L9.97 19.32 L8.25 18.61 L6.23 20.17 L3.83 17.77 L5.39 15.75 L4.68 14.03 L2.14 13.69 L2.14 10.31 L4.68 9.97 L5.39 8.25 L3.83 6.23 L6.23 3.83 L8.25 5.39Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    </button>
  );
}

export function StartScreen({
  start,
  onAnswer,
  onText,
  onAttach,
  onDetach,
  settingsOpen,
  onOpenSettings,
}: {
  settingsOpen: boolean;
  start: Start;
  onAnswer: (value: WhatKind, from: DOMRect) => void;
  onText: (text: string) => void;
  onAttach: (meta: AttachmentMeta) => void;
  onDetach: (name: string) => void;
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
        <PromptInput
          start={start}
          describedBy={hintId}
          onText={onText}
          onAttach={onAttach}
          onDetach={onDetach}
          onNotice={setAnnounce}
          onSubmitBlocked={() => setAnnounce(blockedMessage)}
        />
        <StarterCards onChoose={onAnswer} />
        <p role="status" aria-live="polite" className="sr-only">
          {announce}
        </p>
      </div>
      <SettingsButton open={settingsOpen} onOpenSettings={onOpenSettings} />
    </div>
  );
}
