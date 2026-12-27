import { SpikeShell } from "@/features/spike/SpikeShell";
import { ErrorBoundary } from "@/shell/ErrorBoundary";
import { OverlayHost } from "@/ui";

export function App() {
  return (
    <ErrorBoundary>
      <SpikeShell />
      <OverlayHost />
    </ErrorBoundary>
  );
}
