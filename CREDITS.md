# Credits

Patterns learned from the pinned `@ui-sdk/react@0.1.0-beta.24` examples (commit `8285d3442736d1a6d26a31c2f34d5672a5e254be`). Nothing here is a copy of another product's UI.

- Choice cards: [`choice-card.tsx`](https://github.com/vercel-labs/ui/blob/8285d3442736d1a6d26a31c2f34d5672a5e254be/examples/components/radio/react/choice-card.tsx) and [Radio, Choice Card](https://ui-sdk.dev/docs/react/components/radio#choice-card). Each option is a `label[data-slot=card]` around an SDK `Radio` and `RadioIndicator`. Selected state uses a thicker border, an inset ring, and the indicator, not colour alone.
- Held Start: [`focusable-when-disabled.tsx`](https://github.com/vercel-labs/ui/blob/8285d3442736d1a6d26a31c2f34d5672a5e254be/examples/components/button/react/focusable-when-disabled.tsx). Start stays reachable with `aria-disabled` and `aria-describedby` while What is unanswered.

- Command pills and the `/` menu in the board box: the highlight input in [kostyniuk/ui-sdk-demos](https://github.com/kostyniuk/ui-sdk-demos), built on ui-sdk `TokenInput` and `TriggerMenu`. Idea only; the code is ours.
- The start screen layout: Google's Gemini studio (<https://aistudio.google.com>). Prompt first, examples under it, and past projects in a side list grouped by state. Layout idea only; no code, asset or wording was taken.
- The remix of the Grok Build board (#95) and the Gemini Hydrogen app (#94) is described in [docs/REMIX.md](docs/REMIX.md).

## Text Measurement

- **`@chenglou/pretext` (MIT License):** Used in `apps/web/src/lib/pretextLayout.ts` for reflow-free multiline text and height estimation (prefilled question cards, streaming agent logs, and diagram labels) without DOM layout reads.

The credits for the single-shot handoff pack are in [docs/handoff/00-credits.md](docs/handoff/00-credits.md).

No idea, wording, flow, code or asset was taken from Kody, T3 Code or Orca, so they have no entry.
