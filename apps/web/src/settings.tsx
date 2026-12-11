import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@ui-sdk/react/dialog";
import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";

export type ThemeChoice = "system" | "light" | "dark";

type Props = {
  theme: ThemeChoice;
  model: string;
  onTheme: (theme: ThemeChoice) => void;
  onModel: (model: string) => void;
};

export function Settings(props: Props) {
  return (
    <Dialog>
      <DialogTrigger className="icon-button" aria-label="Settings">
        <Gear />
      </DialogTrigger>
      <DialogContent className="dialog">
        <DialogTitle>Settings</DialogTitle>
        <RadioGroup
          value={props.theme}
          onValueChange={(value) => {
            if (value === "system" || value === "light" || value === "dark") props.onTheme(value);
          }}
          aria-label="Theme"
        >
          <div className="theme-row">
            {(["system", "light", "dark"] as const).map((choice) => (
              <Radio key={choice} value={choice} className="choice">
                <RadioIndicator className="mark" />
                {choice}
              </Radio>
            ))}
          </div>
        </RadioGroup>
        <label className="model-label">
          Model id
          <input
            className="model-field"
            value={props.model === "unset" ? "" : props.model}
            placeholder="unset"
            onChange={(event) => props.onModel(event.target.value)}
          />
        </label>
        </DialogContent>
    </Dialog>
  );
}

function Gear() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M12 3.5v2.2M12 18.3v2.2M4.8 6.2l1.6 1.6M17.6 16.2l1.6 1.6M3.5 12h2.2M18.3 12h2.2M4.8 17.8l1.6-1.6M17.6 7.8l1.6-1.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
