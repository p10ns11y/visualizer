import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { cn } from "@/lib/utils";

type Option<T extends string> = { value: T; label: string };

/**
 * One choice from a few. ui-sdk owns the behaviour (radio group, one tab stop,
 * arrow keys, sliding indicator); the classes are the shadcn tabs-list look.
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <SegmentedControl
      aria-label={label}
      value={value}
      onValueChange={(next) => {
        if (next) onChange(next as T);
      }}
      className={cn(
        "relative isolate inline-grid h-8 auto-cols-fr grid-flow-col items-center rounded-lg bg-muted p-0.5",
        className,
      )}
    >
      <SegmentedControlIndicator
        className={cn(
          "absolute -z-10 rounded-md bg-background shadow-sm dark:bg-input/30",
          "top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left)",
          "h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width)",
          "transition-[left,width] duration-200 data-[activation-direction=none]:transition-none",
          "not-data-visible:hidden motion-reduce:transition-none",
        )}
      />
      {options.map((option) => (
        <SegmentedControlItem
          key={option.value}
          value={option.value}
          className={cn(
            "h-7 rounded-md px-2.5 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors",
            "hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:text-foreground",
          )}
        >
          {option.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}
