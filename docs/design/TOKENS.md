# Design tokens: light, dark and the theme switch

Source of truth: `apps/web/src/tokens.ts`. Every colour token holds `{ light, dark }`. The generator writes `tokens.css` in `light-dark()` form, plus a hex fallback for browsers without it. Rules are in `DESIGN-SYSTEM.md`. The full light and dark spec, with every contrast ratio, is in [`TOKEN-LAYER-PLAN.md`](TOKEN-LAYER-PLAN.md), and the scripts that check it are in `docs/evidence/token-layer/`.

![Design token overview](../diagrams/design-tokens.svg)

The image is rendered from `docs/diagrams/design-tokens.mmd`.

## Tiers

```mermaid
flowchart LR
  subgraph SRC["tokens.ts (one source)"]
    PAIR["{ light, dark } per colour"]
  end
  subgraph PRIM["Primitive tier: --p-*"]
    PP["--p-paper, --p-teal, --p-ink"]
    PG["--p-gem-&lt;id&gt;-mid, light wash, glow (12 gems)"]
  end
  subgraph SEM["Semantic tier: --role"]
    S1["--bg, --surface, --fg, --muted"]
    S2["--primary, --ring, --edge-control, --tint"]
    S3["--gem-&lt;id&gt;-*, --stage-*, --moment-*"]
  end
  subgraph COMP["Component tier"]
    C1["--button-*, --input-edge, --log-pip-*"]
  end
  UI["ui-sdk --ui-* (mapped at semantic tier)"]
  PAIR --> PRIM --> SEM --> COMP
  SEM --> UI
```

## Light and dark values

```mermaid
flowchart TB
  subgraph LIGHT["Light (color-scheme: light)"]
    L1["paper #F3EDE4 · card #FFF9F0 · ink #1F1B16"]
    L2["teal #0F5C50, primary action"]
    L3["edge-control #5E8782"]
  end
  subgraph DARK["Dark (color-scheme: dark)"]
    D1["paper #16120D · card #221D18 · raised #29241F · ink #F1ECE4"]
    D2["teal #55AA9A, text #081613"]
    D3["edge-control #658E89"]
  end
  RULES["Both themes: gem mid never as text fill · citrine mid never behind type · selection = tint + 2px primary edge + label"]
  LIGHT --- RULES --- DARK
```

## Theme switch (token PR 4)

```mermaid
stateDiagram-v2
  [*] --> LightOnly: PRs 1 to 3
  LightOnly: root color-scheme light, dark only via data-theme="dark" in tests and the state sheet
  LightOnly --> System: PR 4 merges
  System: root color-scheme "light dark", follows prefers-color-scheme
  System --> ForcedLight: switch sets data-theme="light"
  System --> ForcedDark: switch sets data-theme="dark"
  ForcedLight --> System: switch to system
  ForcedDark --> System: switch to system
  note right of System
    Fallback without light-dark(): hex on :root,
    dark hex under prefers-color-scheme and [data-theme="dark"].
    Print stays light. The Excalidraw canvas always runs theme="light"
    and gets exact colours from themes.light or themes.dark.
  end note
```

## Starting screen (issue #79) and the six app types

```mermaid
flowchart LR
  T["Semantic tokens"] --> SC["Starting screen (#79, S1 to S10)"]
  SC --> CARDS["Six app-type cards: website, web app, SaaS, game, Three.js, mobile"]
  CARDS --> REST["Rest: --surface, --edge-control"]
  CARDS --> SEL["Selected: --tint fill, 2px --primary edge, check"]
  CARDS --> FOC["Focus: --ring"]
  SC --> INPUT["Prompt input: --surface, --edge-control, tokens in --tint"]
  SC --> PROG["Progress on canvas: stage gem light wash and glow"]
  PR4["Token PR 4"] -. "dark appears with no screen change" .-> SC
```

The app types share one set of tokens; no type has its own colour. Slice 1 (removing the routing cards) restyles nothing and does not depend on the token PRs.

## Gems

Twelve jewel tones for stages, actors and moments, each with mid, light and glow values. Mid is for sprites, pips, borders and glows, never text or control fills.

![Visualizer gems](../diagrams/gems.png)
