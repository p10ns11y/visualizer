# Visualizer

One screen. The flow graph owns the stage and the mode. Done hands the answers, the design, and the tool choices over to copy or download.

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

The 626 kB main chunk is accepted for v0 and needs no further split.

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

## References

- [`adaptate`](https://github.com/p10ns11y/adaptate) — `@adaptate/core` and `@adaptate/utils`. Local reading copy: `scripts/fetch-ref.sh adaptate`.
- [UI SDK](https://ui-sdk.dev) — `@ui-sdk/react` and `@ui-sdk/core` `0.1.0-beta.19`, the components on the screen.
- [XState](https://xstate.js.org) 6 (`xstate@6.0.0-beta.5`) — the flow graph. Local reading copy: `scripts/fetch-ref.sh xstate`.
