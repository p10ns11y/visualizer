"use client"

import type * as React from "react"
import {
  PopoverClose as PopoverClosePrimitive,
  PopoverContent as PopoverContentPrimitive,
  PopoverDescription as PopoverDescriptionPrimitive,
  Popover as PopoverPrimitive,
  PopoverTitle as PopoverTitlePrimitive,
  PopoverTrigger as PopoverTriggerPrimitive,
} from "@ui-sdk/react/popover"
import { cn } from "cn"

function Popover({
  presentation = "auto",
  ...props
}: React.ComponentProps<typeof PopoverPrimitive>) {
  return <PopoverPrimitive presentation={presentation} {...props} />
}

function PopoverTrigger({
  ...props
}: React.ComponentProps<typeof PopoverTriggerPrimitive>) {
  return <PopoverTriggerPrimitive {...props} />
}

function PopoverClose({
  ...props
}: React.ComponentProps<typeof PopoverClosePrimitive>) {
  return <PopoverClosePrimitive {...props} />
}

function PopoverContent({
  className,
  align = "center",
  alignOffset = 0,
  side = "bottom",
  sideOffset = 4,
  ...props
}: React.ComponentProps<typeof PopoverContentPrimitive>) {
  return (
    <PopoverContentPrimitive
      align={align}
      alignOffset={alignOffset}
      side={side}
      sideOffset={sideOffset}
      className={cn(
        "m-0 flex origin-(--transform-origin) flex-col gap-2.5 rounded-lg border-0 bg-popover p-2.5 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden duration-100 not-data-[presentation=sheet]:w-72 data-[presentation=sheet]:max-h-(--available-height) data-[presentation=sheet]:w-full data-[presentation=sheet]:max-w-none data-[presentation=sheet]:rounded-b-none data-starting-style:opacity-0 not-data-[presentation=sheet]:data-[side=bottom]:slide-in-from-top-2 not-data-[presentation=sheet]:data-[side=left]:slide-in-from-right-2 not-data-[presentation=sheet]:data-[side=right]:slide-in-from-left-2 not-data-[presentation=sheet]:data-[side=top]:slide-in-from-bottom-2 not-data-[presentation=sheet]:data-open:animate-in not-data-[presentation=sheet]:data-open:fade-in-0 not-data-[presentation=sheet]:data-open:zoom-in-95 not-data-[presentation=sheet]:data-closed:animate-out not-data-[presentation=sheet]:data-closed:fade-out-0 not-data-[presentation=sheet]:data-closed:fill-mode-forwards not-data-[presentation=sheet]:data-closed:zoom-out-95",
        className
      )}
      {...props}
    />
  )
}

function PopoverHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="popover-header"
      className={cn("flex flex-col gap-0.5 text-sm", className)}
      {...props}
    />
  )
}

function PopoverTitle({
  className,
  ...props
}: React.ComponentProps<typeof PopoverTitlePrimitive>) {
  return (
    <PopoverTitlePrimitive
      className={cn("font-medium", className)}
      {...props}
    />
  )
}

function PopoverDescription({
  className,
  ...props
}: React.ComponentProps<typeof PopoverDescriptionPrimitive>) {
  return (
    <PopoverDescriptionPrimitive
      className={cn("text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
}
