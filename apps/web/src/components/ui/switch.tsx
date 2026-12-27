"use client"

import type * as React from "react"
import * as SwitchPrimitive from "@ui-sdk/react/switch"
import { cn } from "cn"

function Switch({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof SwitchPrimitive.Switch>, "children"> & {
  children?: React.ReactNode
}) {
  return (
    <SwitchPrimitive.Switch
      className={cn(
        "group/switch relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border border-border bg-muted p-0.5 outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-checked:border-primary data-checked:bg-primary after:absolute after:-inset-y-2 after:inset-x-0",
        className
      )}
      {...props}
    >
      {children ?? <SwitchThumb />}
    </SwitchPrimitive.Switch>
  )
}

function SwitchThumb({
  className,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.SwitchThumb>) {
  return (
    <SwitchPrimitive.SwitchThumb
      className={cn(
        "pointer-events-none block size-5 translate-x-0 rounded-full bg-muted-foreground shadow-sm transition-transform motion-reduce:transition-none data-checked:translate-x-5.5 data-checked:bg-primary-foreground rtl:data-checked:-translate-x-5.5",
        className
      )}
      {...props}
    />
  )
}

export { Switch, SwitchThumb }
