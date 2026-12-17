import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SPACE_CLASS, type SpaceToken } from "./types";

export interface StackProps {
  gap?: SpaceToken;
  children: ReactNode;
  className?: string;
}

export function Stack({ gap = 3, children, className }: StackProps) {
  return (
    <div data-slot="stack" className={cn("flex min-w-0 flex-col", SPACE_CLASS[gap], className)}>
      {children}
    </div>
  );
}
