# Design tokens: light, dark and the theme switch

> Code paths named in this file, such as `packages/core` and `apps/web`, are on the [`prototype` branch](https://github.com/p10ns11y/visualizer/tree/prototype). They are reference reading, not code to reuse: the build starts from a clean `main`.

The tables on this page record the token names and values. The prototype's [`packages/core/src/view/tokens.ts`](https://github.com/p10ns11y/visualizer/blob/prototype/packages/core/src/view/tokens.ts) is reference reading, not code to reuse; the build writes a new `tokens.ts` from these tables. Every colour token holds `{ light, dark }`. `pnpm tokens:write` generates `apps/web/src/tokens.css` from it, with `light-dark()` values and a hex fallback for browsers without it. Rules are in `DESIGN-SYSTEM.md`. [`TOKEN-LAYER-PLAN.md`](TOKEN-LAYER-PLAN.md) is the plan for the token PRs; where it differs from `tokens.css` on main, main is right. Planned names are marked as planned below.

![Design token overview](../diagrams/design-tokens.svg)

The image is rendered from `docs/diagrams/design-tokens.mmd`. Dashed boxes are planned.

## On main today

```mermaid
flowchart LR
  SRC["packages/core/src/view/tokens.ts"] -->|"pnpm tokens:write"| CSS["apps/web/src/tokens.css"]
  CSS --> N["--paper --card --surface-raised --inset --tint --tint-strong --ink --muted --disabled --scrim"]
  CSS --> E["--teal --teal-hover --on-teal --line-ui --teal-line --warm-line"]
  CSS --> G["--gem-id, --gem-id-light, --gem-id-glow"]
  G --> R["--stage-* --actor-agent-* --moment-*"]
```

## Light and dark values on main

```mermaid
flowchart TB
  subgraph LIGHT["Light (color-scheme: light)"]
    L1["paper #F3EDE4 · card #FFF9F0 · ink #1F1B16"]
    L2["teal #0F5C50, primary action"]
    L3["line-ui #5E8782"]
  end
  subgraph DARK["Dark (color-scheme: dark)"]
    D1["paper #16120D · card #221D18 · surface-raised #29241F · ink #F1ECE4"]
    D2["teal #55AA9A, on-teal #081613"]
    D3["line-ui #658E89"]
  end
  RULES["Both themes: gem mid never as text fill · citrine mid never behind type"]
  LIGHT --- RULES --- DARK
```

## Planned (token PRs 2–6)

None of these names is in `tokens.css` yet.

```mermaid
flowchart LR
  P["Primitive: --p-*"] --> S["Semantic: --bg --surface --fg --primary --ring --edge-control"]
  S --> C["Component: --button-* --input-edge --log-pip-*"]
  S --> U["ui-sdk --ui-* mapping"]
```

Today `--line-ui` is the control edge, `--teal` is the primary action and the focus outline, and `--card` is the surface.

## Theme switch

```mermaid
stateDiagram-v2
  [*] --> LightOnly: on main
  LightOnly: root color-scheme light, dark only via data-theme="dark"
  LightOnly --> System: token PR 4 (planned)
  System: root color-scheme "light dark", follows prefers-color-scheme
  System --> ForcedLight: switch sets data-theme="light"
  System --> ForcedDark: switch sets data-theme="dark"
  ForcedLight --> System: switch to system
  ForcedDark --> System: switch to system
  note right of System
    On main the hex fallback sits in an @supports not (light-dark()) block:
    hex on :root, dark hex under :root[data-theme="dark"].
    Print stays light (planned). The Excalidraw canvas always runs
    theme="light" and gets exact colours from themes.light or themes.dark (planned).
  end note
```

## Starting screen (issue #79) and the six app types

```mermaid
flowchart LR
  T["Tokens on main"] --> SC["Starting screen (#79, S1 to S10)"]
  SC --> CARDS["Six app-type cards: website, web app, SaaS, game, Three.js, mobile"]
  CARDS --> REST["Rest: --card, --line-ui"]
  CARDS --> SEL["Selected: --tint fill, 2px --teal edge, check"]
  CARDS --> FOC["Focus: teal outline (planned --ring)"]
  SC --> INPUT["Prompt input: --card, --line-ui, tokens in --tint"]
  SC --> PROG["Progress on canvas: gem light wash and glow (gem per the build's mapping)"]
  PR4["Token PR 4 (planned)"] -. "dark appears with no screen change" .-> SC
```

The app types share one set of tokens; no type has its own colour. Slice 1 (removing the routing cards) restyles nothing and does not depend on the token PRs.

## Gems

Twelve jewel tones, used as a palette only; each build maps them to its own features, transitions, states and phases. Each has a mid, a light wash and a glow, in light and dark, except garnet (no light wash) and rose quartz (no mid) on main. Mid is for sprites, pips, borders and glows, never text or control fills. The values are those of `tokens.ts` and `tokens.css`.

The original reference sheet below shows the intended gem palette; where its values differ, the light-and-dark sheet and tokens.ts are what ships.

![Visualizer gems reference sheet](../diagrams/gems-reference.png)

The values as they ship in light and dark:

![Visualizer gems, light and dark](../diagrams/gems.png)
