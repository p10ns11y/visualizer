"use client"

import type * as React from "react"
import * as ToastPrimitive from "@ui-sdk/react/toast"
import { cn } from "cn"

function ToastRegion({
  className,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.ToastRegion>) {
  return (
    <ToastPrimitive.ToastRegion
      className={cn(
        "fixed z-50 m-0 overflow-visible border-0 bg-transparent p-0 [&_[data-slot=toast-list]]:m-0 [&_[data-slot=toast-list]]:flex [&_[data-slot=toast-list]]:list-none [&_[data-slot=toast-list]]:flex-col [&_[data-slot=toast-list]]:gap-2 [&_[data-slot=toast-list]]:p-0",
        className
      )}
      {...props}
    />
  )
}

function Toast({
  className,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.Toast>) {
  return (
    <ToastPrimitive.Toast
      className={cn(
        "relative grid w-full grid-cols-[1fr_auto] items-start gap-2 rounded-xl border border-border bg-card p-3 text-card-foreground shadow-soft",
        className
      )}
      {...props}
    />
  )
}

function ToastTitle({
  className,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.ToastTitle>) {
  return (
    <ToastPrimitive.ToastTitle
      className={cn("type-ui-label text-sm", className)}
      {...props}
    />
  )
}

function ToastDescription({
  className,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.ToastDescription>) {
  return (
    <ToastPrimitive.ToastDescription
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

function ToastAction({
  className,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.ToastAction>) {
  return (
    <ToastPrimitive.ToastAction
      className={cn(
        "inline-flex h-7 items-center justify-center rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted",
        className
      )}
      {...props}
    />
  )
}

function ToastClose({
  ...props
}: React.ComponentProps<typeof ToastPrimitive.ToastClose>) {
  return <ToastPrimitive.ToastClose {...props} />
}

function ToastProgress({
  className,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.ToastProgress>) {
  return (
    <ToastPrimitive.ToastProgress
      className={cn("absolute inset-x-0 bottom-0 h-0.5 bg-muted-foreground", className)}
      {...props}
    />
  )
}

const createToaster = ToastPrimitive.createToaster
const toast = ToastPrimitive.toast

export {
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastProgress,
  ToastRegion,
  ToastTitle,
  createToaster,
  toast,
}
export type {
  ToastData,
  ToastItem,
  ToastOptions,
  ToastRegionProps,
  ToastType,
  Toaster,
} from "@ui-sdk/react/toast"
