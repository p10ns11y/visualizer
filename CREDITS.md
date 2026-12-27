# Credits

Patterns learned from the pinned `@ui-sdk/react@0.1.0-beta.24` examples (commit `8285d3442736d1a6d26a31c2f34d5672a5e254be`). Nothing here is a copy of another product's UI.

- Choice cards: [`choice-card.tsx`](https://github.com/vercel-labs/ui/blob/8285d3442736d1a6d26a31c2f34d5672a5e254be/examples/components/radio/react/choice-card.tsx) and [Radio, Choice Card](https://ui-sdk.dev/docs/react/components/radio#choice-card). Each option is a `label[data-slot=card]` around an SDK `Radio` and `RadioIndicator`. Selected state uses a thicker border, an inset ring, and the indicator, not colour alone.
- Held Start: [`focusable-when-disabled.tsx`](https://github.com/vercel-labs/ui/blob/8285d3442736d1a6d26a31c2f34d5672a5e254be/examples/components/button/react/focusable-when-disabled.tsx). Start stays reachable with `aria-disabled` and `aria-describedby` while What is unanswered.

- Command pills and the `/` menu in the board box: the highlight input in [kostyniuk/ui-sdk-demos](https://github.com/kostyniuk/ui-sdk-demos), built on ui-sdk `TokenInput` and `TriggerMenu`. Idea only; the code is ours.
- The start screen layout: Google's Gemini studio (<https://aistudio.google.com>). Prompt first, examples under it, and past projects in a side list grouped by state. Layout idea only; no code, asset or wording was taken.
- The remix of the Grok Build board (#95) and the Gemini Hydrogen app (#94) is described in [docs/REMIX.md](docs/REMIX.md).

## Free MIT Knowns UI Components Adapted (`apps/web/src/components/ui/knowns-*.tsx`)

Adapted strictly from the Free MIT registry at [knowns-ui.com](https://knowns-ui.com) (MIT License) onto Visualizer's semantic token system and `@/ui` swap boundary. Zero Knowns Pro source was copied.

- **Input & Safety (`knowns-input.tsx`):** `ghost-prompt-input`, `ai-autofill-field` (named `SiAutofillField`), `magnet-chips`, `chat-composer`, `hold-button`, `locked-action`.
- **Agent & Approval (`knowns-agent.tsx`):** `status-dot`, `save-state`, `live-activity`, `thinking-state`, `agent-loader`, `tool-call-card`, `permission-request`, `approval-prompt` (and the `approve-a-tool-call` flow pattern), `clarify-choice`, `question-card`, `agent-plan`, `agent-handoff`, `file-result`.
- **Observability & Runtime (`knowns-observability.tsx`):** `code-block`, `agent-cli` / `agent-cli-grok-session` / `agent-cli-claude-session` / `agent-cli-codex-session` / `run`, `trace-waterfall`, `json-inspector`, `context-window`, `activity-feed`, `stepper`.
- **Surfaces, Canvas & Review (`knowns-surfaces.tsx`):** `command-menu`, `device-frame`, `comment`, `call-overlay`, `agent-cursors`, `file-drop`, `setup-wizard`, `onboarding-checklist`, `resizable`, `agent-lanes`, `agent-fleet`, `agent-monitor`, `agent-graph`.

## Text Measurement

- **`@chenglou/pretext` (MIT License):** Used in `apps/web/src/lib/pretextLayout.ts` for reflow-free multiline SVG label wrapping in `AgentGraph` and virtualized height estimation of streaming ACP log entries in `AgentCli`.

The credits for the single-shot handoff pack are in [docs/handoff/00-credits.md](docs/handoff/00-credits.md).

No idea, wording, flow, code or asset was taken from Kody, T3 Code or Orca, so they have no entry.
