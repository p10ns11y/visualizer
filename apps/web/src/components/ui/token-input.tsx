"use client"

import type * as React from "react"
import * as TokenInputPrimitive from "@ui-sdk/react/token-input"
import { cn } from "cn"

function TokenInput({
  ...props
}: React.ComponentProps<typeof TokenInputPrimitive.TokenInput>) {
  return <TokenInputPrimitive.TokenInput {...props} />
}

function TokenInputEditor({
  className,
  ...props
}: React.ComponentProps<typeof TokenInputPrimitive.TokenInputEditor>) {
  return (
    <TokenInputPrimitive.TokenInputEditor
      className={cn(
        "relative block w-full outline-none data-disabled:cursor-not-allowed data-disabled:opacity-50 [&_[data-slot=token-input-host]]:whitespace-normal",
        className
      )}
      {...props}
    />
  )
}

function TokenInputToken({
  className,
  ...props
}: React.ComponentProps<typeof TokenInputPrimitive.TokenInputToken>) {
  return (
    <TokenInputPrimitive.TokenInputToken
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-input bg-muted px-1.5 text-xs leading-none whitespace-nowrap",
        className
      )}
      {...props}
    />
  )
}

function TokenInputTokenRemove({
  className,
  ...props
}: React.ComponentProps<typeof TokenInputPrimitive.TokenInputTokenRemove>) {
  return (
    <TokenInputPrimitive.TokenInputTokenRemove
      className={cn(
        "inline-flex size-4 cursor-pointer items-center justify-center text-muted-foreground hover:text-foreground data-disabled:hidden data-readonly:hidden",
        className
      )}
      {...props}
    />
  )
}

const createTokenInputController = TokenInputPrimitive.createTokenInputController

export {
  TokenInput,
  TokenInputEditor,
  TokenInputToken,
  TokenInputTokenRemove,
  createTokenInputController,
}
export type {
  Token,
  TokenInputController,
  TokenInputValue,
} from "@ui-sdk/react/token-input"
