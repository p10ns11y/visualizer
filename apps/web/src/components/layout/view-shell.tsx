import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface ViewShellProps extends Omit<ComponentProps<"main">, "children"> {
  header?: ReactNode;
  toolbar?: ReactNode;
  filters?: ReactNode;
  children: ReactNode;
}

export function ViewShell({ header, toolbar, filters, children, className, ...props }: ViewShellProps) {
  return (
    <main data-slot="view-shell" {...props} className={cn("flex h-dvh min-w-0 flex-col gap-3 overflow-hidden bg-background p-3 text-foreground", className)}>
      {header}
      {toolbar}
      {filters}
      <div data-slot="view-shell-content" className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
        {children}
      </div>
    </main>
  );
}
