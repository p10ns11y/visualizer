import type * as React from "react";
import { Radio, RadioGroup, RadioIndicator } from "@/components/ui/radio-group";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export type By = "human" | "agent" | "predicted";
export { Radio };

export const ChoiceGroup = ({
  value,
  onChoose,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof RadioGroup>, "onValueChange" | "value"> & {
  value: string | null;
  onChoose: (value: string, by: By) => void;
}) => (
  <RadioGroup
    value={value}
    onValueChange={(next, d) =>
      typeof next === "string" && next && onChoose(next, d.source === "agent" ? "agent" : "human")
    }
    className={cn("grid gap-1.5", className)}
    {...props}
  >
    {children}
  </RadioGroup>
);

export const ChoiceItem = ({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof Radio>, "children"> & { children?: React.ReactNode }) => (
  <Radio
    className={cn(
      "group/choice flex h-auto min-h-11 w-full items-center justify-start gap-2.5 rounded-lg border border-border bg-card px-3 py-2 text-left text-sm text-foreground transition-colors hover:bg-muted data-checked:border-primary data-checked:bg-accent md:min-h-9",
      className,
    )}
    {...props}
  >
    <span
      aria-hidden="true"
      className="grid size-4 shrink-0 place-items-center rounded-full border border-input group-data-checked/choice:border-primary group-data-checked/choice:bg-primary"
    >
      <RadioIndicator />
    </span>
    {children}
  </Radio>
);

export function Segmented<T extends string>(p: {
  label: string;
  value: T;
  options: readonly { value: T; label: string; disabled?: boolean }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <SegmentedControl
      aria-label={p.label}
      value={p.value}
      onValueChange={(next) => next && p.onChange(next as T)}
      className={p.className}
    >
      <SegmentedControlIndicator />
      {p.options.map((o) => (
        <SegmentedControlItem key={o.value} value={o.value} disabled={o.disabled}>
          {o.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}

export const SwitchField = (p: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  /** Extra classes for the visible label, e.g. `sr-only` where a compact row has no room for it. */
  labelClassName?: string;
  onCheckedChange: (checked: boolean) => void;
}) => (
  <div className="flex min-h-11 items-center gap-3 text-sm font-medium">
    <span className={p.labelClassName}>{p.label}</span>
    <Switch aria-label={p.label} checked={p.checked} disabled={p.disabled} onCheckedChange={p.onCheckedChange} />
  </div>
);

export const FileInput = (p: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  accept: string;
  multiple?: boolean;
  capture?: "environment" | "user";
  onFiles: (files: FileList) => void;
}) => (
  <input
    ref={p.inputRef}
    type="file"
    hidden
    multiple={p.multiple}
    accept={p.accept}
    capture={p.capture}
    onChange={(e) => {
      if (e.target.files) p.onFiles(e.target.files);
      e.target.value = "";
    }}
  />
);
