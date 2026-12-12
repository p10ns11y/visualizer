import { SettingsIcon } from "lucide-react";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export type ThemeChoice = "system" | "light" | "dark";

const THEMES = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

type Props = {
  theme: ThemeChoice;
  model: string;
  onTheme: (theme: ThemeChoice) => void;
  onModel: (model: string) => void;
};

export function Settings(props: Props) {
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
            onChange={(event) => props.onModel(event.target.value)}
          />
          <FieldDescription>Written into the handoff.</FieldDescription>
        </Field>
      </DialogContent>
    </Dialog>
  );
}
