import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";
import { ownChoice } from "@visualizer/core";

export const ownLabel = "In my words";

export type Choice = { value: string; label: string };

/** The `data-choice` token of one card: the value, or `card:value` inside a decision card. */
export function choiceToken(scope: string | undefined, value: string): string {
  return scope === undefined ? value : `${scope}:${value}`;
}

/**
 * The SDK RadioGroup choice cards. A question adds "In my words" last; a
 * decision card sets `own={false}` and a `scope` (its card id).
 */
export function ChoiceCards({
  labelledBy,
  value,
  options,
  onChoose,
  scope,
  own = true,
}: {
  labelledBy: string;
  value: string | undefined;
  options: readonly Choice[];
  /** Return false to refuse the pick; the group then keeps its value. */
  onChoose: (value: string, event: Event | undefined) => void | boolean;
  scope?: string;
  own?: boolean;
}) {
  const all: readonly Choice[] = own ? [...options, { value: ownChoice, label: ownLabel }] : options;
  return (
    <RadioGroup
      data-slot="radio-group"
      data-card={scope}
      aria-labelledby={labelledBy}
      value={value ?? null}
      onValueChange={(next, details) => {
        if (next !== null && onChoose(next, details.event) === false) details.cancel();
      }}
    >
      {all.map((choice) => {
        const selected = value === choice.value;
        return (
          <label data-slot="card" data-selected={selected ? "true" : "false"} key={choice.value}>
            <Radio
              value={choice.value}
              data-choice={choiceToken(scope, choice.value)}
              data-selected={selected ? "true" : "false"}
            >
              <RadioIndicator />
            </Radio>
            <span>{choice.label}</span>
          </label>
        );
      })}
    </RadioGroup>
  );
}
