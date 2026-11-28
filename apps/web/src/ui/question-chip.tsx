import { createChange, createRovingFocus, createSelection, definePrimitive } from "@ui-sdk/core";
import { createParts } from "@ui-sdk/react/primitive";
import type { ReactNode } from "react";

type ChipState = {
  value: string[];
  focused: string | null;
};

type ChipOptions = {
  value?: string[];
  onValueChange?: (value: string[]) => void;
};

const questionChip = definePrimitive({
  name: "question-chip",
  options: { value: "value", onValueChange: "callback" },
  state: (options: ChipOptions): ChipState => ({
    value: options.value ?? [],
    focused: null,
  }),
  controlled: ["value"],
  sync: (options: ChipOptions) => ({ value: options.value ?? [] }),
  api: (context) => {
    const change = createChange(context);
    const roving = createRovingFocus<ChipState, { value: string }>(context, {
      slot: "item",
      key: "focused",
      orientation: () => "both",
      loop: () => true,
      remember: false,
      preferred: (item) => context.store.get().value.includes(item.key),
      claims: (state, item) => state.value.length === 0 || state.value.includes(item.key),
    });
    const selection = createSelection(context, {
      key: "value",
      set: (value, details) => change("value", value, details),
      order: () => roving.items().map((item) => item.key),
    });
    return {
      roving,
      choose(key: string, event?: Event) {
        selection.choose(key, { reason: "item-press", event });
      },
      select(value: string) {
        if (value === "") return;
        selection.choose(value, { reason: "item-press" });
      },
    };
  },
  agent: { actions: ["select"] },
  slots: (slot) => ({
    root: slot({
      attrs: () => ({ role: "radiogroup" }),
    }),
    item: slot<{ value: string }>({
      props: { value: "string" },
      attrs: (state, part) => ({
        type: "button",
        role: "radio",
        "aria-checked": state.value.includes(part.key) ? "true" : "false",
        "data-selected": state.value.includes(part.key) ? "true" : "false",
        "data-highlighted": state.focused === part.key ? "true" : "false",
        "data-choice": part.key,
        tabindex: part.api.roving.tabIndex(state, part),
      }),
      on: {
        keydown: (event, part) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            part.api.choose(part.key, event);
            return;
          }
          if (!part.el) return;
          const moved = part.api.roving.keydown(event, part.el);
          if (!moved || moved.key === moved.from) return;
          part.api.choose(moved.key, event);
        },
        click: (event, part) => {
          part.api.choose(part.key, event);
        },
      },
      bind: (el, part) => part.api.roving.bind(el, part),
    }),
  }),
});

const questionChipParts = createParts(questionChip, { root: "div", item: "label" });

export const QuestionChipGroup = questionChipParts.Root;

export function QuestionChip({ value, children }: { value: string; children: ReactNode }) {
  return (
    <questionChipParts.Item value={value}>
      <button type="button" tabIndex={-1} aria-hidden="true" />
      {children}
    </questionChipParts.Item>
  );
}
