"use client"

import type * as React from "react"
import * as SegmentedPrimitive from "@ui-sdk/react/segmented-control"
import { cn } from "cn"

function SegmentedControl({
  className,
  ...props
}: React.ComponentProps<typeof SegmentedPrimitive.SegmentedControl>) {
  return (
    <SegmentedPrimitive.SegmentedControl
      className={cn(
        "relative isolate inline-grid h-8 auto-cols-fr grid-flow-col items-center gap-0 rounded-lg border border-border bg-muted p-0.5",
        className
      )}
      {...props}
    />
  )
}

function SegmentedControlIndicator({
  className,
  ...props
}: React.ComponentProps<typeof SegmentedPrimitive.SegmentedControlIndicator>) {
  return (
    <SegmentedPrimitive.SegmentedControlIndicator
      className={cn(
        "segmented-indicator pointer-events-none absolute top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) -z-10 h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width) rounded-md border border-border/80 bg-card shadow-sm not-data-visible:hidden motion-reduce:transition-none",
        className
      )}
      {...props}
    />
  )
}

function SegmentedControlItem({
  className,
  ...props
}: React.ComponentProps<typeof SegmentedPrimitive.SegmentedControlItem>) {
  return (
    <SegmentedPrimitive.SegmentedControlItem
      className={cn(
        "inline-flex h-7 cursor-pointer items-center justify-center rounded-md px-2.5 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors select-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:text-foreground data-disabled:pointer-events-none data-disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

export { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem }
