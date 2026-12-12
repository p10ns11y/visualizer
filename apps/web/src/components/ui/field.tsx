import {
  Field as FieldPrimitive,
  FieldDescription as FieldDescriptionPrimitive,
  FieldError as FieldErrorPrimitive,
  FieldLabel as FieldLabelPrimitive,
} from "@ui-sdk/react/field"
import { cn } from "cn"
import type * as React from "react"

function Field({ className, ...props }: React.ComponentProps<typeof FieldPrimitive>) {
  return <FieldPrimitive className={cn("grid gap-2", className)} {...props} />
}

function FieldLabel({ className, ...props }: React.ComponentProps<typeof FieldLabelPrimitive>) {
  return (
    <FieldLabelPrimitive
      className={cn("text-sm leading-none font-medium select-none data-disabled:opacity-50", className)}
      {...props}
    />
  )
}

function FieldDescription({ className, ...props }: React.ComponentProps<typeof FieldDescriptionPrimitive>) {
  return <FieldDescriptionPrimitive className={cn("text-sm text-muted-foreground", className)} {...props} />
}

function FieldError({ className, ...props }: React.ComponentProps<typeof FieldErrorPrimitive>) {
  return <FieldErrorPrimitive className={cn("text-sm text-destructive", className)} {...props} />
}

export { Field, FieldDescription, FieldError, FieldLabel }
