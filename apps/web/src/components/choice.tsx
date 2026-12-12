import { Radio, RadioGroup } from "@ui-sdk/react/radio";
import type * as React from "react";
import { cn } from "@/lib/utils";

export type By = "human" | "agent";

// A radio group whose change reports who made it: the person, or the page agent.
export function ChoiceGroup({
  value,
  onChoose,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof RadioGroup>, "onValueChange" | "value"> & {
  value: string | null;
  onChoose: (value: string, by: By) => void;
}) {
  return (
    <RadioGroup
      value={value}
      onValueChange={(next, details) => {
        if (typeof next === "string" && next) onChoose(next, details.source === "agent" ? "agent" : "human");
      }}
      className={cn("grid gap-1.5", className)}
      {...props}
    >
      {children}
    </RadioGroup>
  );
}

// One option as a full-width row: the whole row is the radio, so its text is its name.
export function ChoiceItem({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof Radio>, "children"> & { children?: React.ReactNode }) {
  return (
    <Radio
      className={cn(
        "group/choice flex h-auto min-h-9 w-full items-center justify-start gap-2.5 rounded-lg border border-border bg-card px-3 py-2 text-left text-sm text-foreground outline-none transition-colors",
        "hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
        "data-checked:border-primary data-checked:bg-accent",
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
}
