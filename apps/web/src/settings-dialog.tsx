import type { FlowMode } from "@visualizer/core";
import { SettingsSheet } from "./ui/settings-sheet.js";

export default function SettingsDialog({
  open,
  mode,
  onOpenChange,
  onToggleMode,
}: {
  open: boolean;
  mode: FlowMode;
  onOpenChange: (open: boolean) => void;
  onToggleMode: () => void;
}) {
  return (
    <SettingsSheet open={open} mode={mode} onOpenChange={onOpenChange} onToggleMode={onToggleMode} />
  );
}
