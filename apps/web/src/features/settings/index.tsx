import { applyModel } from "@p10ns11y/sdk";
import { SettingsIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { THEME_KEY, applyTheme, loadTheme, resolvedAppearance, type ThemeChoice } from "@/lib/storage";
import type { FeatureDef } from "@/shell/registry";
import * as UI from "@/ui";

const THEMES = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

type SettingsProps = {
  theme: ThemeChoice;
  model: string;
  onTheme: (t: ThemeChoice) => void;
  onModel: (m: string) => void;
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
      <div className="grid gap-2">
        <span className="text-sm font-medium">Theme</span>
        <UI.Segmented label="Theme" value={p.theme} options={THEMES} onChange={p.onTheme} className="w-full" />
      </div>
      <UI.Field>
        <UI.FieldLabel>Model id</UI.FieldLabel>
        <UI.Input
          value={p.model === "unset" ? "" : p.model}
          placeholder="unset"
          onChange={(e) => p.onModel(e.target.value)}
        />
        <UI.FieldDescription>Written into the handoff.</UI.FieldDescription>
      </UI.Field>
    </UI.DialogContent>
  </UI.Dialog>
);

export function useSettingsSlice() {
  const [theme, setTheme] = useState<ThemeChoice>(() => {
    const t = loadTheme();
    applyTheme(t);
    return t;
  });
  const [appearance, setAppearance] = useState<"light" | "dark">(resolvedAppearance);
  useEffect(() => {
    applyTheme(theme);
    localStorage.setItem(THEME_KEY, theme);
    setAppearance(resolvedAppearance());
  }, [theme]);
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
  const feature: FeatureDef = {
    id: "settings",
    order: 90,
    headerEnd: (ctx) => (
      <Settings
        theme={theme}
        model={ctx.state.model}
        onTheme={choose}
        onModel={(m) => ctx.commit(applyModel(ctx.state, m))}
      />
    ),
  };
  return { appearance, feature };
}
