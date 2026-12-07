import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";
import { ownChoice } from "@visualizer/core";

export const ownLabel = "In my words";

export type Choice = { value: string; label: string };

export function QuestionChoices({
  labelledBy,
  value,
  options,
  onChoose,
}: {
  labelledBy: string;
  value: string | undefined;
  options: readonly Choice[];
  onChoose: (value: string, event: Event | undefined) => void;
}) {
  const all: readonly Choice[] = [...options, { value: ownChoice, label: ownLabel }];
  return (
    <RadioGroup
      data-slot="radio-group"
      aria-labelledby={labelledBy}
      value={value ?? null}
      onValueChange={(next, details) => {
        if (next !== null) onChoose(next, details.event);
      }}
    >
      {all.map((choice) => {
        const selected = value === choice.value;
        return (
          <label data-slot="card" data-selected={selected ? "true" : "false"} key={choice.value}>
            <Radio value={choice.value} data-choice={choice.value} data-selected={selected ? "true" : "false"}>
              <RadioIndicator />
            </Radio>
            <span>{choice.label}</span>
          </label>
        );
      })}
    </RadioGroup>
  );
}
