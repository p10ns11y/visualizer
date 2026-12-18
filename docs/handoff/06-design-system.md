# 6. Design system

The Visualizer is also the testing ground for the shared UI foundation: shadcn plus ui-sdk, the A2UI and AG-UI integration, and adaptate validation. Plans kept here, and the prototype as reference reading (not code to reuse): [`packages/surface-registry/docs/DESIGN.md` (prototype)](https://github.com/p10ns11y/visualizer/blob/prototype/packages/surface-registry/docs/DESIGN.md) (target shape: two packages, `core` and `registry`, only `registry` shipped; A2UI Basic Catalog v0.9.1 props; theme as custom properties; agent and human-only marks; an adaptate findings table), [`packages/surface-registry/README.md` (prototype)](https://github.com/p10ns11y/visualizer/blob/prototype/packages/surface-registry/README.md), [`docs/decisions/005-dynamic-ui-catalog.md`](../decisions/005-dynamic-ui-catalog.md), [`docs/TECH-CHOICES.md`](../TECH-CHOICES.md), [`agent-patterns/adaptate.md`](../../agent-patterns/adaptate.md), [`apps/web/src/lint/token-lint.ts` (prototype)](https://github.com/p10ns11y/visualizer/blob/prototype/apps/web/src/lint/token-lint.ts), [`docs/design/TOKEN-LAYER-PLAN.md`](../design/TOKEN-LAYER-PLAN.md) and [`docs/design/DESIGN-SYSTEM.md`](../design/DESIGN-SYSTEM.md).

Order: tokens, then components, then screens. No screen is styled on its own. The token names and values are recorded in [docs/design/TOKENS.md](../design/TOKENS.md). The build writes a new `tokens.ts` from those tables, and `pnpm tokens:write` generates `tokens.css` with `light-dark()` values and a hex fallback. The prototype's [`packages/core/src/view/tokens.ts`](https://github.com/p10ns11y/visualizer/blob/prototype/packages/core/src/view/tokens.ts) is reference reading, not code to reuse.

```mermaid
flowchart LR
  T["tokens.ts: every colour is light and dark"] -->|"tokens:write"| CSS["tokens.css custom properties"]
  CSS --> TW["Tailwind theme and shadcn variables map to the same names"]
  TW --> C["Components: ui-sdk and shadcn"]
  C --> S["Screens"]
  T --> JS["Motion helpers and tests read the same numbers"]
  LINT["Token lint and contrast tests"] --> T
```

## Colour

| Token         | Light     | Dark      | Role                                                |
| :------------ | :-------- | :-------- | :-------------------------------------------------- |
| `--paper`     | `#F3EDE4` | `#16120D` | Page                                                |
| `--card`      | `#FFF9F0` | `#221D18` | Cards, frame, bars                                  |
| `--inset`     | `#F6F0E5` | `#1C1712` | Inset panels, log strip                             |
| `--tint`      | `#E2EEE7` | `#172F2A` | Selected fill, quiet chips                          |
| `--teal`      | `#0F5C50` | `#55AA9A` | The only primary and selected accent; focus outline |
| `--on-teal`   | `#FFF9F0` | `#081613` | Text on teal                                        |
| `--line-ui`   | `#5E8782` | `#658E89` | Edge of interactive controls (3:1)                  |
| `--warm-line` | `#E3D9C9` | `#322D26` | Decorative 1 px border                              |
| `--ink`       | `#1F1B16` | `#F1ECE4` | Text                                                |
| `--muted`     | `#5E574C` | `#BBB3A6` | Secondary text                                      |

## Gems

Gems theme inspiration: "Ullam Urugudhaiya" from _Etharkkum Thunindhavan_ (music: D. Imman; Sun Pictures), [video](https://www.youtube.com/watch?v=MKc6VIlTlMI).

Twelve jewel tones, used as a palette only. Mid paints sprites, pips, borders and glows; light is a wash that can hold ink; glow is the halo. Names, hex values and token identifiers are exactly as in `tokens.ts`.

| Gem         | Token identifiers                     | Light mid / light     | Dark mid / light      |
| :---------- | :------------------------------------ | :-------------------- | :-------------------- |
| Sapphire    | `--gem-sapphire`, `-light`, `-glow`   | `#3A5680` / `#CAD4E2` | `#7094C8` / `#223043` |
| Emerald     | `--gem-emerald`, `-light`, `-glow`    | `#2A6840` / `#C9E3D3` | `#65AA7B` / `#1C3624` |
| Amethyst    | `--gem-amethyst`, `-light`, `-glow`   | `#6A4A78` / `#DACDDF` | `#A985B9` / `#37293E` |
| Topaz       | `--gem-topaz`, `-light`, `-glow`      | `#8F5A22` / `#E7D7C6` | `#C78E56` / `#3F2A16` |
| Pearl       | `--gem-pearl`, `-light`, `-glow`      | `#7E756A` / `#E4DCCF` | `#A79D90` / `#342E26` |
| Garnet      | `--gem-garnet`, `-glow`               | `#6E3336` / `#E2CBCC` | `#BC7173` / `#412727` |
| Aquamarine  | `--gem-aquamarine`, `-light`, `-glow` | `#1E6A72` / `#C6E3E6` | `#56A7B0` / `#103539` |
| Peridot     | `--gem-peridot`, `-light`, `-glow`    | `#5F702C` / `#DDE3C9` | `#94A860` / `#2B3318` |
| Citrine     | `--gem-citrine`, `-light`, `-glow`    | `#8F7A18` / `#E9E2C4` | `#BCA753` / `#362F10` |
| Ruby        | `--gem-ruby`, `-light`, `-glow`       | `#9A3A48` / `#E4C9CD` | `#D06D78` / `#432528` |
| Onyx        | `--gem-onyx`, `-light`, `-glow`       | `#3A3530` / `#D6D3CE` | `#7F7973` / `#332E2A` |
| Rose quartz | `--gem-rose-quartz-light`, `-glow`    | `#9A606C` / `#DFCDD1` | `#C78693` / `#40272C` |

Mapping rule: each build maps gems to its own features, transitions, machine states and phases (`startPhase` etc.), and records the mapping as a table in its hand-back ([7b](07b-harness-design-briefs.md)).

Legacy identifiers: `tokens.ts` and the generated `tokens.css` also carry role aliases from the old app, such as `--stage-asking-*`, `--stage-editing-*`, `--stage-choosing-tools-*`, `--stage-building-*` and `--stage-done-*`, and the motion token `--dur-stage`. These are legacy identifiers, not flow steps. Keep the identifiers and values; do not read them as a required flow.

The original reference sheet shows the intended palette; where it differs, `tokens.ts` is what ships.

![Gems reference sheet](../diagrams/gems-reference.png)

![Gems as shipped, light and dark](../diagrams/gems.png)

### Rules

- Teal fills one control per screen.
- Gem mid is never text or a control fill. Citrine is never behind type.
- Selected is never colour alone: a thicker edge, an inset ring or a check goes with it.
- Ink and muted on every surface and gem light wash: 4.5:1 or more, both themes. Control edges: 3:1.

## Type

| Token            | Family         | Use                     |
| :--------------- | :------------- | :---------------------- |
| `--font-display` | Newsreader     | Product name, questions |
| `--font-ui`      | Inter          | The UI                  |
| `--font-mono`    | JetBrains Mono | Ids, counts, keys, log  |

Self-hosted through `@fontsource`, Latin subset, `font-display: swap`. Sizes: display 1.5 rem (1.375 rem narrow), question 1 rem, UI 0.9375 rem. No text below 12 px. Fonts stay Newsreader, Inter and JetBrains Mono; the Instrument Sans question is closed (10 Dec).

## Space, radius, elevation

| Token                                 | Value                                   |
| :------------------------------------ | :-------------------------------------- |
| `--space-1` … `--space-7`             | 4, 8, 12, 16, 20, 24, 32 px (4 px grid) |
| Screen padding                        | 24 px wide, 12 px narrow                |
| `--r-chip` / `--r-card` / `--r-frame` | 999 / 16 / 20 px                        |
| Targets                               | 44 px or more at 720 px and below       |
| `--shadow-soft`                       | Frame, rail and sheet only              |

### Layout proportions (D29, D28)

| Token              | Value                                                                           |
| :----------------- | :------------------------------------------------------------------------------ |
| `--layout-canvas`  | about 62% of the width on desktop (golden ratio)                                |
| `--layout-sidebar` | about 38% of the width on desktop                                               |
| `--sidebar-min`    | about 320 px                                                                    |
| `--sidebar-max`    | a maximum width on wide screens, set by the build and recorded in its hand-back |
| Narrow breakpoint  | 720 px: at and below it the sidebar is a bottom sheet                           |

Both panes can be resized. The golden ratio is a design rule of thumb, not a proven usability gain; the minimum widths matter more than the exact ratio. On a phone (D28) the user can answer the questions, review the canvas and the handoff, approve, and make small tweaks; building on the full canvas, multi-select and fine edits are desktop-only in v1.

## Motion

| Token                                                        | Value                                                  |
| :----------------------------------------------------------- | :----------------------------------------------------- |
| `--ease-out`                                                 | `cubic-bezier(0.16, 1, 0.3, 1)`                        |
| `--ease-settle`                                              | `linear(0, 0.42 12%, 0.86 28%, 1.04 44%, 0.99 60%, 1)` |
| `--dur-press` / `--dur-move` / `--dur-morph` / `--dur-stage` | 120 / 220 / 280 / 240 ms                               |
| `--dur-reduce`                                               | 80 ms, opacity or colour only                          |
| Bursts                                                       | 600 ms (agent 500 ms), 40 ms stagger                   |

`--dur-stage` is a legacy identifier, not a flow step (see Gems above). Keep the identifier.

## Components

ui-sdk (`@ui-sdk/react`) for behaviour and agent actions; shadcn for the look, with the Tailwind ban lifted so shadcn's ui-sdk components can be used as they are. Every component reads tokens, never raw colours (token lint, written new; the prototype's [`apps/web/src/lint/token-lint.ts`](https://github.com/p10ns11y/visualizer/blob/prototype/apps/web/src/lint/token-lint.ts) is reference reading). shadcn is not installed yet; it is planned in the docs. Dark mode follows the system, with a light or dark override in Settings.

Next: [7. Build prompts](07-build-prompts.md).
