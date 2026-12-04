# Visualizer

One screen. The flow graph owns the stage and the mode. Done hands the answers, the design, and the tool choices over to copy or download.

![Fallback tiers](docs/diagrams/fallback-tiers.svg)

![Gone](https://github.com/p10ns11y/visualizer/raw/main/docs/diagrams/does-not-exist.svg)

![Missing](docs/diagrams/missing.svg)

Tier 1 is the [liturgy crate](packages/liturgy).

![Flow from asking to the handoff](docs/diagrams/asking-handoff.svg)

![One shared state](docs/diagrams/shared-state.svg)

```mermaid
flowchart LR
  asking -->|Start| editing
  editing -->|Start| choosingTools[choosing tools]
  choosingTools -->|Start| building
  building -->|Start| doneStage[done]
  doneStage -->|Reset| asking
  asking -->|Pause| paused[Paused]
  paused -->|Start| asking
  asking -->|Stop| doneStage
  simpleMode[Simple] -->|Toggle| advancedMode[Advanced]
  advancedMode -->|Toggle| simpleMode
```

The main script is 637 kB. Six Latin font files, 139 kB, load beside it.

#### Skipped level

## Run

```sh
pnpm install
pnpm dev
```

The dev server listens on `127.0.0.1:5173`.

## Docs

- [Architecture layers](docs/ARCHITECTURE-LAYERS.md)
- [Critical flows](docs/CRITICAL-FLOWS.md)
- [Test suite](docs/TEST-SUITE.md)
- [Tech choices](docs/TECH-CHOICES.md)
- [Liturgy](packages/liturgy/README.md)

## References

- [`adaptate`](https://github.com/p10ns11y/adaptate) — `@adaptate/core` and `@adaptate/utils`. Local reading copy: `scripts/fetch-ref.sh adaptate`.
- [UI SDK](https://ui-sdk.dev) — `@ui-sdk/react` and `@ui-sdk/core` `0.1.0-beta.19`, the components on the screen.
- [XState](https://xstate.js.org) 6 (`xstate@6.0.0-beta.5`) — the flow graph. Local reading copy: `scripts/fetch-ref.sh xstate`.
