"use client"

import type * as React from "react"
import * as AlertDialogPrimitive from "@ui-sdk/react/alert-dialog"
import { cn } from "cn"

function AlertDialog({
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.AlertDialog>) {
  return <AlertDialogPrimitive.AlertDialog {...props} />
}

function AlertDialogTrigger({
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.AlertDialogTrigger>) {
  return <AlertDialogPrimitive.AlertDialogTrigger {...props} />
}

function AlertDialogClose({
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.AlertDialogClose>) {
  return <AlertDialogPrimitive.AlertDialogClose {...props} />
}

function AlertDialogBackdrop({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.AlertDialogBackdrop>) {
  return (
    <AlertDialogPrimitive.AlertDialogBackdrop
      className={cn("overlay-confirm-backdrop fixed inset-0 bg-foreground/20", className)}
      {...props}
    />
  )
}

function AlertDialogContent({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.AlertDialogContent>) {
  return (
    <AlertDialogPrimitive.AlertDialogContent
      className={cn(
        "overlay-confirm-layer fixed inset-0 m-auto grid h-fit max-h-[calc(100dvh-2rem)] w-[min(24rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] gap-4 overflow-y-auto rounded-xl border-0 bg-popover p-4 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/10 outline-none",
        className
      )}
      {...props}
    />
  )
}

function AlertDialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.AlertDialogTitle>) {
  return (
    <AlertDialogPrimitive.AlertDialogTitle
      className={cn("font-heading text-base font-medium", className)}
      {...props}
    />
  )
}

function AlertDialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.AlertDialogDescription>) {
  return (
    <AlertDialogPrimitive.AlertDialogDescription
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

function AlertDialogShortcut({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.AlertDialogShortcut>) {
  return (
    <AlertDialogPrimitive.AlertDialogShortcut
      className={cn("ml-auto font-mono text-xs text-muted-foreground", className)}
      {...props}
    />
  )
}

const confirm = AlertDialogPrimitive.confirm
const createAlertDialogController = AlertDialogPrimitive.createAlertDialogController
const createConfirm = AlertDialogPrimitive.createConfirm

export {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogShortcut,
  AlertDialogTitle,
  AlertDialogTrigger,
  confirm,
  createAlertDialogController,
  createConfirm,
}
export type {
  AlertDialogController,
  AlertDialogProps,
  ConfirmEntry,
  ConfirmOptions,
} from "@ui-sdk/react/alert-dialog"
