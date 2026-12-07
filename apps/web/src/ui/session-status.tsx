import { useEffect, useRef, useState, type FocusEvent, type Ref } from "react";

export const undoWindowMs = 9000;
export const undoneWindowMs = 3000;

export type Notice = "cleared" | "edit" | "undone";

const editable = "input, textarea, select, [contenteditable='true']";

function isUndoKey(event: KeyboardEvent): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.shiftKey &&
    !event.altKey &&
    event.code === "KeyZ"
  );
}

function windowMs(notice: Notice | null): number {
  return notice === "undone" ? undoneWindowMs : undoWindowMs;
}

export function SessionStatus({
  notice,
  stamp,
  unsaved,
  onUndo,
  onDismiss,
  undoRef,
}: {
  notice: Notice | null;
  stamp: number;
  unsaved: boolean;
  onUndo: () => void;
  onDismiss: () => void;
  undoRef: Ref<HTMLButtonElement>;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const left = useRef(undoWindowMs);
  const held = hovered || focused;
  const open = notice !== null;

  useEffect(() => {
    if (open) {
      left.current = windowMs(notice);
      return;
    }
    setHovered(false);
    setFocused(false);
  }, [open, stamp, notice]);

  useEffect(() => {
    if (!open || held) return;
    const startedAt = Date.now();
    const id = window.setTimeout(onDismiss, left.current);
    return () => {
      window.clearTimeout(id);
      left.current = Math.max(0, left.current - (Date.now() - startedAt));
    };
  }, [open, stamp, held, onDismiss]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === "Escape") onDismiss();
      if (!isUndoKey(event)) return;
      const target = event.target;
      if (target instanceof Element && target.closest(editable) !== null)
        return;
      event.preventDefault();
      onUndo();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onDismiss, onUndo]);

  function onFocus(event: FocusEvent<HTMLDivElement>) {
    if (event.target.matches(":focus-visible")) setFocused(true);
  }

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    const next = event.relatedTarget;
    if (next instanceof Node && rootRef.current?.contains(next)) return;
    setFocused(false);
  }

  return (
    <div
      ref={rootRef}
      className="session-status"
      data-slot="session-status"
      role="status"
      aria-live="polite"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      {notice === "cleared" ? (
        <p className="session-notice" data-session-cleared="true">
          <span>Session cleared.</span>
          <button
            type="button"
            ref={undoRef}
            data-action="undo-clear"
            aria-keyshortcuts="Control+Z Meta+Z"
            onClick={onUndo}
          >
            Undo
          </button>
        </p>
      ) : null}
      {notice === "edit" ? (
        <p className="session-notice" data-session-edit="true">
          <span>Changed.</span>
          <button
            type="button"
            data-action="undo-edit"
            aria-keyshortcuts="Control+Z Meta+Z"
            onClick={onUndo}
          >
            Undo
          </button>
        </p>
      ) : null}
      {notice === "undone" ? (
        <p className="session-notice" data-session-undone="true">
          Undone.
        </p>
      ) : null}
      {unsaved ? (
        <p className="session-notice" data-session-unsaved="true">
          Not saved in this browser
        </p>
      ) : null}
    </div>
  );
}
