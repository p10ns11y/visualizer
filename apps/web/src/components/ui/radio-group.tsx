"use client"

import type * as React from "react"
import * as RadioPrimitive from "@ui-sdk/react/radio"
import { cn } from "cn"

function RadioGroup({
  className,
  ...props
}: React.ComponentProps<typeof RadioPrimitive.RadioGroup>) {
  return (
    <RadioPrimitive.RadioGroup
      className={cn("grid gap-2", className)}
      {...props}
    />
  )
}

function Radio({
  className,
  ...props
}: React.ComponentProps<typeof RadioPrimitive.Radio>) {
  return (
    <RadioPrimitive.Radio
      className={cn(
        "outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

function RadioIndicator({
  className,
  ...props
}: React.ComponentProps<typeof RadioPrimitive.RadioIndicator>) {
  return (
    <RadioPrimitive.RadioIndicator
      className={cn(
        "pointer-events-none block size-1.5 rounded-full bg-primary-foreground",
        className
      )}
      {...props}
    />
  )
}

function RadioGroupItem({
  className,
  ...props
}: Omit<React.ComponentProps<typeof RadioPrimitive.Radio>, "children">) {
  return (
    <RadioPrimitive.Radio
      className={cn(
        "group/radio-item relative inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-full border border-input bg-card outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-checked:border-primary data-checked:bg-primary",
        className
      )}
      {...props}
    >
      <RadioIndicator />
    </RadioPrimitive.Radio>
  )
}

export { Radio, RadioGroup, RadioGroupItem, RadioIndicator }
