"use client"

import type * as React from "react"
import * as TriggerMenuPrimitive from "@ui-sdk/react/trigger-menu"
import { cn } from "cn"

function TriggerMenu({
  ...props
}: React.ComponentProps<typeof TriggerMenuPrimitive.TriggerMenu>) {
  return <TriggerMenuPrimitive.TriggerMenu {...props} />
}

function TriggerMenuContent({
  className,
  ...props
}: React.ComponentProps<typeof TriggerMenuPrimitive.TriggerMenuContent>) {
  return (
    <TriggerMenuPrimitive.TriggerMenuContent
      className={cn(
        "z-50 m-0 max-h-(--available-height) min-w-40 overflow-y-auto overscroll-contain rounded-lg border border-border bg-popover p-1 text-sm text-popover-foreground shadow-md outline-none",
        className
      )}
      {...props}
    />
  )
}

function TriggerMenuEmpty({
  className,
  ...props
}: React.ComponentProps<typeof TriggerMenuPrimitive.TriggerMenuEmpty>) {
  return (
    <TriggerMenuPrimitive.TriggerMenuEmpty
      className={cn("px-2 py-1.5 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

function TriggerMenuGroup({
  className,
  ...props
}: React.ComponentProps<typeof TriggerMenuPrimitive.TriggerMenuGroup>) {
  return <TriggerMenuPrimitive.TriggerMenuGroup className={cn("grid", className)} {...props} />
}

function TriggerMenuGroupLabel({
  className,
  ...props
}: React.ComponentProps<typeof TriggerMenuPrimitive.TriggerMenuGroupLabel>) {
  return (
    <TriggerMenuPrimitive.TriggerMenuGroupLabel
      className={cn("px-2 py-1 text-xs font-medium text-muted-foreground", className)}
      {...props}
    />
  )
}

function TriggerMenuHint({
  className,
  ...props
}: React.ComponentProps<typeof TriggerMenuPrimitive.TriggerMenuHint>) {
  return (
    <TriggerMenuPrimitive.TriggerMenuHint
      className={cn("text-xs text-muted-foreground", className)}
      {...props}
    />
  )
}

function TriggerMenuInput({
  className,
  ...props
}: React.ComponentProps<typeof TriggerMenuPrimitive.TriggerMenuInput>) {
  return (
    <TriggerMenuPrimitive.TriggerMenuInput
      className={cn("w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none", className)}
      {...props}
    />
  )
}

function TriggerMenuItem({
  className,
  ...props
}: React.ComponentProps<typeof TriggerMenuPrimitive.TriggerMenuItem>) {
  return (
    <TriggerMenuPrimitive.TriggerMenuItem
      className={cn(
        "flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm outline-none select-none data-disabled:cursor-not-allowed data-disabled:opacity-50 data-highlighted:bg-accent data-highlighted:text-accent-foreground",
        className
      )}
      {...props}
    />
  )
}

function TriggerMenuItemIcon({
  className,
  ...props
}: React.ComponentProps<typeof TriggerMenuPrimitive.TriggerMenuItemIcon>) {
  return (
    <TriggerMenuPrimitive.TriggerMenuItemIcon
      className={cn("inline-flex shrink-0 items-center text-muted-foreground", className)}
      {...props}
    />
  )
}

function TriggerMenuList({
  ...props
}: React.ComponentProps<typeof TriggerMenuPrimitive.TriggerMenuList>) {
  return <TriggerMenuPrimitive.TriggerMenuList {...props} />
}

function TriggerMenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof TriggerMenuPrimitive.TriggerMenuSeparator>) {
  return (
    <TriggerMenuPrimitive.TriggerMenuSeparator
      className={cn("my-1 h-px bg-border", className)}
      {...props}
    />
  )
}

function TriggerMenuStatus({
  ...props
}: React.ComponentProps<typeof TriggerMenuPrimitive.TriggerMenuStatus>) {
  return <TriggerMenuPrimitive.TriggerMenuStatus {...props} />
}

const createTriggerMenuController = TriggerMenuPrimitive.createTriggerMenuController

export {
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuEmpty,
  TriggerMenuGroup,
  TriggerMenuGroupLabel,
  TriggerMenuHint,
  TriggerMenuInput,
  TriggerMenuItem,
  TriggerMenuItemIcon,
  TriggerMenuList,
  TriggerMenuSeparator,
  TriggerMenuStatus,
  createTriggerMenuController,
}
