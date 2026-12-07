import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Textarea } from "@ui-sdk/react/textarea";
import { normalizeText } from "@visualizer/core";
import { useEffect, useRef, useState } from "react";
import { reducedMotion } from "../motion/reduce.js";

export type NoteFieldProps = {
  label: string;
  value: string;
  onChange: (text: string) => void;
  placeholder?: string;
  focusOnMount?: boolean;
  onFocused?: () => void;
  note?: string;
  /** Collapsed behind a trigger until used. Open from the start when a note already exists. */
  optional?: boolean;
  openLabel?: string;
};

export function NoteField({
  label,
  value,
  onChange,
  placeholder,
  focusOnMount = false,
  onFocused,
  note,
  optional = false,
  openLabel = "Add a note",
}: NoteFieldProps) {
  const [draft, setDraft] = useState(value);
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (normalizeText(draft) !== value) setDraft(value);
  }, [value]);

  useEffect(() => {
    const node = host.current;
    if (node === null || optional) return;
    if (typeof node.scrollIntoView === "function") {
      node.scrollIntoView({
        block: "nearest",
        inline: "nearest",
        behavior: (reducedMotion() ? "instant" : "auto") as ScrollBehavior,
      });
    }
    if (!focusOnMount) return;
    node.querySelector("textarea")?.focus();
    onFocused?.();
  }, []);

  const field = (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Textarea
        autoResize
        rows={3}
        value={draft}
        placeholder={placeholder}
        onValueChange={(next) => {
          setDraft(next);
          onChange(next);
        }}
      />
    </Field>
  );

  return (
    <div data-slot="note-field" data-note={note} data-optional={optional ? "true" : undefined} ref={host}>
      {optional ? (
        <Collapsible
          defaultOpen={value !== ""}
          onOpenChange={(open) => {
            if (open) window.requestAnimationFrame(() => host.current?.querySelector("textarea")?.focus());
          }}
        >
          <CollapsibleTrigger className="note-toggle">{openLabel}</CollapsibleTrigger>
          <CollapsiblePanel>{field}</CollapsiblePanel>
        </Collapsible>
      ) : (
        field
      )}
    </div>
  );
}
