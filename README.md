# Visualizer

The Visualizer is the layer before the build. A person, or an SI agent, shows an idea instead of describing it: diagrams, freehand strokes, system design and UI mockups on a canvas. The Visualizer finds the gaps, asks only the questions those gaps need, and hands over a deterministic, gap-filled spec that any implementer can build from.

**Start here:** [docs/handoff/README.md](docs/handoff/README.md).

`main` now holds the handoff pack and the current docs it cites, and nothing else. The old prototype code (the app, the packages, the scripts and the tests) lives on the [`prototype` branch](https://github.com/p10ns11y/visualizer/tree/prototype). It is reference material to read, not code to reuse. The build starts from this clean `main`.

## Docs

| Path | What it holds |
| :--- | :--- |
| [docs/handoff/](docs/handoff/README.md) | The handoff pack: problem, outcomes, specs, mechanics, design system, build prompts, decisions and credits |
| [docs/decisions/](docs/decisions/005-dynamic-ui-catalog.md) | Accepted decisions [005](docs/decisions/005-dynamic-ui-catalog.md) (dynamic UI catalog) and [007](docs/decisions/007-local-library-refs.md) (local library refs) |
| [docs/design/](docs/design/TOKENS.md) | [TOKENS.md](docs/design/TOKENS.md), [DESIGN-SYSTEM.md](docs/design/DESIGN-SYSTEM.md), [TOKEN-LAYER-PLAN.md](docs/design/TOKEN-LAYER-PLAN.md) and the [design references](docs/design/refs/README.md) |
| [docs/diagrams/](docs/diagrams/) | The token diagram and the gem palette images |
| [docs/TECH-CHOICES.md](docs/TECH-CHOICES.md) | Provenance of the tech choices |
| [agent-patterns/adaptate.md](agent-patterns/adaptate.md) | How adaptate validates boundary input |
| [CREDITS.md](CREDITS.md) | Credits at the repo root |

## Checks

The only check is the mermaid check: `pnpm install && pnpm docs:mermaid`. It parses every mermaid diagram in this README and in `docs/`.
