import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import "../index.css";

export type ElyxRenderRootProps = {
  children: ReactNode;
  colorScheme?: "light" | "dark";
};

export function ElyxRenderRoot({ children, colorScheme = "light" }: ElyxRenderRootProps) {
  return (
    <div
      data-elyx-root="true"
      data-color-scheme={colorScheme}
      className={cn(colorScheme === "dark" && "dark", "bg-background font-sans text-foreground antialiased")}
    >
      {children}
    </div>
  );
}
