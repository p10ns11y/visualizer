/**
 * Glossary hints (#122): one definition per term, shown on hover, focus or tap.
 * Escape closes the hint. The hint is linked to its term for screen readers.
 */
import { useEffect, useId, useState } from "react";

export const GLOSSARY: Record<string, string> = {
  handoff: "A handoff is the pack of files and notes you give to an agent so it can continue the work.",
  sheet: "A sheet is one screen or page in the project, kept as a file in the folder.",
  harness: "A harness is the agent program that reads the project and does the work.",
  board: "A board is the workspace where screens, notes and the plan sit together.",
  template: "A template is a ready starting point you can reuse instead of beginning from a blank screen.",
  folder: "A folder is the place on disk where the screen files live. The browser only shows them.",
};

export function GlossaryHint({ term }: { term: keyof typeof GLOSSARY | string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const def = GLOSSARY[term] ?? "No glossary entry yet.";

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <span className="relative inline-flex items-baseline">
      <button
        type="button"
        className="underline decoration-dotted underline-offset-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
      >
        {term}
      </button>
      {open ? (
        <span id={id} role="tooltip" className="absolute top-full left-0 z-30 mt-1 w-56 rounded-md border border-border bg-popover px-2 py-1.5 text-xs text-popover-foreground shadow-md">
          {def}
        </span>
      ) : null}
    </span>
  );
}
