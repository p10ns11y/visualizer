import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SPACE_CLASS, type SpaceToken } from "./types";

export interface InlineProps {
  gap?: SpaceToken;
  align?: "center" | "baseline" | "start";
  nowrap?: boolean;
  children: ReactNode;
  className?: string;
}

const ALIGN_CLASS = {
  center: "items-center",
  baseline: "items-baseline",
  start: "items-start",
} as const;

export function Inline({ gap = 2, align = "center", nowrap = false, children, className }: InlineProps) {
  return (
    <div data-slot="inline" className={cn("flex min-w-0", ALIGN_CLASS[align], SPACE_CLASS[gap], nowrap && "flex-nowrap", className)}>
      {children}
    </div>
  );
}
