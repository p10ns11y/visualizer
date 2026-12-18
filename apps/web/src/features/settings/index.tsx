import { applyModel } from "@p10ns11y/sdk";
import { SettingsIcon } from "lucide-react";
import type { ThemeChoice } from "@/lib/storage";
import type { FeatureDef } from "@/shell/registry";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Field,
  FieldDescription,
  FieldLabel,
  Input,
  Segmented,
} from "@/ui";

export type { ThemeChoice };

const THEMES = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

export function Settings(props: {
  theme: ThemeChoice;
  model: string;
  onTheme: (theme: ThemeChoice) => void;
  onModel: (model: string) => void;
}) {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Settings" />}>
        <SettingsIcon />
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Saved in this browser.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <span className="text-sm font-medium">Theme</span>
          <Segmented label="Theme" value={props.theme} options={THEMES} onChange={props.onTheme} className="w-full" />
        </div>
        <Field>
          <FieldLabel>Model id</FieldLabel>
          <Input
            value={props.model === "unset" ? "" : props.model}
            placeholder="unset"
            onChange={(e) => props.onModel(e.target.value)}
          />
          <FieldDescription>Written into the handoff.</FieldDescription>
        </Field>
      </DialogContent>
    </Dialog>
  );
}

export const settingsFeature: FeatureDef = {
  id: "settings",
  order: 90,
  headerEnd: (ctx) => (
    <Settings
      theme={ctx.theme}
      model={ctx.state.model}
      onTheme={ctx.chooseTheme}
      onModel={(model) => ctx.commit(applyModel(ctx.state, model))}
    />
  ),
};
