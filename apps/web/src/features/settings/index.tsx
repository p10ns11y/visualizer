import { SettingsIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { setRoleOverride, useRoleOverride, type RoleOverride } from "@/lib/media";
import { THEME_KEY, applyTheme, loadTheme, resolvedAppearance, type ThemeChoice } from "@/lib/storage";
import {
  CANVAS_PRESETS,
  applyPreset,
  applyStoredPreset,
  isCanvasPreset,
  savePreset,
  type CanvasPreset,
} from "@/shell/preset";
import type { FeatureDef } from "@/shell/registry";
import * as UI from "@/ui";

const THEMES = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

const SURFACE_ROLES = [
  { value: "auto", label: "Auto" },
  { value: "desktop", label: "Desktop" },
  { value: "tablet", label: "Tablet" },
  { value: "mobile", label: "Mobile" },
] as const;

const PRESET_GROUPS = [
  { id: "engineering", label: "Engineering", items: CANVAS_PRESETS.filter((p) => p.group === "engineering") },
  { id: "illustrated", label: "Illustrated", items: CANVAS_PRESETS.filter((p) => p.group === "illustrated") },
] as const;

type SettingsProps = {
  theme: ThemeChoice;
  onTheme: (t: ThemeChoice) => void;
  roleOverride: RoleOverride;
  onRoleOverride: (r: RoleOverride) => void;
  preset: CanvasPreset;
  onPreset: (p: CanvasPreset) => void;
};

export const Settings = (p: SettingsProps) => (
  <UI.Dialog>
    <UI.DialogTrigger render={<UI.Button variant="ghost" size="icon-sm" aria-label="Settings" />}>
      <SettingsIcon />
    </UI.DialogTrigger>
    <UI.DialogContent>
      <UI.DialogHeader>
        <UI.DialogTitle>Settings</UI.DialogTitle>
        <UI.DialogDescription>Saved in this browser.</UI.DialogDescription>
      </UI.DialogHeader>
      <UI.Stack gap={4}>
        <div className="grid gap-2">
          <span className="type-ui-label text-sm">Theme</span>
          <UI.Segmented label="Theme" value={p.theme} options={THEMES} onChange={p.onTheme} className="w-full" />
        </div>
        <div className="grid gap-2">
          <span className="type-ui-label text-sm">Surface role</span>
          <UI.Segmented
            label="Surface role"
            value={p.roleOverride}
            options={SURFACE_ROLES}
            onChange={p.onRoleOverride}
            className="w-full"
          />
        </div>
        <div className="grid gap-2">
          <span className="type-ui-label text-sm">Canvas preset</span>
          <UI.ChoiceGroup
            aria-label="Canvas preset"
            value={p.preset}
            onChoose={(next) => {
              if (isCanvasPreset(next)) p.onPreset(next);
            }}
            className="grid gap-3"
          >
            {PRESET_GROUPS.map((group) => (
              <div key={group.id} className="grid gap-1.5">
                <UI.MonoLabel>{group.label}</UI.MonoLabel>
                <div className="grid grid-cols-2 gap-1.5">
                  {group.items.map((opt) => (
                    <UI.ChoiceItem key={opt.value} value={opt.value} className="min-w-0 px-2.5 py-2">
                      <span className="min-w-0 truncate">{opt.label}</span>
                    </UI.ChoiceItem>
                  ))}
                </div>
              </div>
            ))}
          </UI.ChoiceGroup>
        </div>
      </UI.Stack>
    </UI.DialogContent>
  </UI.Dialog>
);

export function useSettingsSlice() {
  const [theme, setTheme] = useState<ThemeChoice>(() => {
    const t = loadTheme();
    applyTheme(t);
    return t;
  });
  const [preset, setPreset] = useState<CanvasPreset>(() => applyStoredPreset());
  const roleOverride = useRoleOverride();
  const [appearance, setAppearance] = useState<"light" | "dark">(resolvedAppearance);
  useEffect(() => {
    applyTheme(theme);
    localStorage.setItem(THEME_KEY, theme);
    setAppearance(resolvedAppearance());
  }, [theme]);
  useEffect(() => {
    applyPreset(preset);
  }, [preset]);
  useEffect(() => {
    if (theme !== "system" || typeof window.matchMedia !== "function") return undefined;
    const m = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      applyTheme("system");
      setAppearance(resolvedAppearance());
    };
    m.addEventListener("change", sync);
    return () => m.removeEventListener("change", sync);
  }, [theme]);
  const choose = (next: ThemeChoice) => {
    applyTheme(next);
    setTheme(next);
    setAppearance(resolvedAppearance());
  };
  const choosePreset = (next: CanvasPreset) => {
    savePreset(next);
    setPreset(next);
  };
  const feature: FeatureDef = {
    id: "settings",
    order: 90,
    headerEnd: () => (
      <Settings
        theme={theme}
        onTheme={choose}
        roleOverride={roleOverride}
        onRoleOverride={setRoleOverride}
        preset={preset}
        onPreset={choosePreset}
      />
    ),
  };
  return { appearance, preset, feature };
}
