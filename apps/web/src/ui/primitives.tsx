import { Radio, RadioGroup } from "@ui-sdk/react/radio";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import type * as React from "react";
import { cn } from "@/lib/utils";

export type By = "human" | "agent";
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
      "group/choice flex h-auto min-h-9 w-full items-center justify-start gap-2.5 rounded-lg border border-border bg-card px-3 py-2 text-left text-sm text-foreground outline-none transition-colors hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:border-primary data-checked:bg-accent",
      className,
    )}
    {...props}
  >
    <span
      aria-hidden="true"
      className="grid size-4 shrink-0 place-items-center rounded-full border border-input group-data-checked/choice:border-primary group-data-checked/choice:bg-primary"
    >
      <span className="size-1.5 rounded-full bg-primary-foreground opacity-0 group-data-checked/choice:opacity-100" />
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
      className={cn(
        "relative isolate inline-grid h-8 auto-cols-fr grid-flow-col items-center gap-0 rounded-lg border border-border bg-muted p-0.5",
        p.className,
      )}
    >
      <SegmentedControlIndicator className="segmented-indicator absolute top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) -z-10 h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width) rounded-md border border-border/80 bg-card shadow-sm not-data-visible:hidden motion-reduce:transition-none" />
      {p.options.map((o) => (
        <SegmentedControlItem
          key={o.value}
          value={o.value}
          disabled={o.disabled}
          className="h-7 rounded-md px-2.5 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:text-foreground data-disabled:pointer-events-none data-disabled:opacity-50"
        >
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
    <Switch
      aria-label={p.label}
      checked={p.checked}
      disabled={p.disabled}
      onCheckedChange={p.onCheckedChange}
      className="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border border-border bg-muted p-0.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-checked:bg-primary"
    >
      <SwitchThumb className="pointer-events-none block size-6 rounded-full bg-card shadow-sm transition-transform data-checked:translate-x-5 rtl:data-checked:-translate-x-5" />
    </Switch>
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
