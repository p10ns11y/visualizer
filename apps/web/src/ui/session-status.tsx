import { useEffect, useRef, useState, type FocusEvent, type Ref } from "react";

export const undoWindowMs = 9000;

export function SessionStatus({
  cleared,
  unsaved,
  onUndo,
  onDismiss,
  undoRef,
}: {
  cleared: boolean;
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

  useEffect(() => {
    if (cleared) {
      left.current = undoWindowMs;
      return;
    }
    setHovered(false);
    setFocused(false);
  }, [cleared]);

  useEffect(() => {
    if (!cleared || held) return;
    const startedAt = Date.now();
    const id = window.setTimeout(onDismiss, left.current);
    return () => {
      window.clearTimeout(id);
      left.current = Math.max(0, left.current - (Date.now() - startedAt));
    };
  }, [cleared, held, onDismiss]);

  useEffect(() => {
    if (!cleared) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onDismiss();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [cleared, onDismiss]);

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
      {cleared ? (
        <p className="session-notice" data-session-cleared="true">
          <span>Session cleared.</span>
          <button type="button" ref={undoRef} data-action="undo-clear" onClick={onUndo}>
            Undo
          </button>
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
