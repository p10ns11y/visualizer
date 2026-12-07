import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Textarea } from "@ui-sdk/react/textarea";
import { normalizeText } from "@visualizer/core";
import { useEffect, useRef, useState } from "react";

export type NoteFieldProps = {
  label: string;
  value: string;
  onChange: (text: string) => void;
  placeholder?: string;
  focusOnMount?: boolean;
  onFocused?: () => void;
  note?: string;
};

export function NoteField({ label, value, onChange, placeholder, focusOnMount = false, onFocused, note }: NoteFieldProps) {
  const [draft, setDraft] = useState(value);
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (normalizeText(draft) !== value) setDraft(value);
  }, [value]);

  useEffect(() => {
    const node = host.current;
    if (node === null) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollIntoView({ block: "nearest", inline: "nearest", behavior: (reduce ? "instant" : "auto") as ScrollBehavior });
    if (!focusOnMount) return;
    node.querySelector("textarea")?.focus();
    onFocused?.();
  }, []);

  return (
    <div data-slot="note-field" data-note={note} ref={host}>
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
    </div>
  );
}
