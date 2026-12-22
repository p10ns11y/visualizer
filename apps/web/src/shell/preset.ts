export type CanvasPreset =
  | "editorial"
  | "classic"
  | "signal-flow"
  | "blueprint"
  | "sketch"
  | "pastel"
  | "playbook"
  | "notebook";

export type CanvasPresetGroup = "engineering" | "illustrated";

export type CanvasPresetOption = {
  value: CanvasPreset;
  label: string;
  group: CanvasPresetGroup;
  description: string;
};

export const PRESET_KEY = "visualizer.preset.v1";
export const DEFAULT_PRESET: CanvasPreset = "editorial";

export const CANVAS_PRESETS: readonly CanvasPresetOption[] = [
  { value: "editorial", label: "Editorial", group: "engineering", description: "Warm paper & ruled ink" },
  { value: "classic", label: "Classic", group: "engineering", description: "Crisp neutral cards" },
  { value: "signal-flow", label: "Signal Flow", group: "engineering", description: "Motion-forward telemetry" },
  { value: "blueprint", label: "Blueprint", group: "engineering", description: "Technical drafting grid" },
  { value: "sketch", label: "Sketch", group: "illustrated", description: "Whiteboard & chalk" },
  { value: "pastel", label: "Pastel", group: "illustrated", description: "Soft modern sketch" },
  { value: "playbook", label: "Playbook", group: "illustrated", description: "Crisp illustrated cards" },
  { value: "notebook", label: "Notebook", group: "illustrated", description: "Graph paper & ink wash" },
] as const;

const PRESET_SET = new Set<string>(CANVAS_PRESETS.map((p) => p.value));

export function isCanvasPreset(value: unknown): value is CanvasPreset {
  return typeof value === "string" && PRESET_SET.has(value);
}

export function loadPreset(): CanvasPreset {
  try {
    const stored = localStorage.getItem(PRESET_KEY);
    return isCanvasPreset(stored) ? stored : DEFAULT_PRESET;
  } catch {
    return DEFAULT_PRESET;
  }
}

export function applyPreset(preset: CanvasPreset): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.preset = preset;
}

export function savePreset(preset: CanvasPreset): void {
  applyPreset(preset);
  try {
    localStorage.setItem(PRESET_KEY, preset);
  } catch {
    /* storage unavailable */
  }
}

export function applyStoredPreset(): CanvasPreset {
  const preset = loadPreset();
  applyPreset(preset);
  return preset;
}
