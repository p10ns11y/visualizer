# Visualizer

The Visualizer is the layer before the build. A person, or an SI agent, sketches an idea on a canvas instead of writing walls of text — diagrams, freehand strokes, system design, and UI layouts — and hands off a deterministic spec that any coding agent can build from.

![Design canvas — Kiln & Co. landing.elyx on the Elyx 2x Retina screen (Light) with Semantic Passport and the Saved cue](docs/screenshots/design-elyx-light-1280.png)

Desktop gallery: [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md). Already have a project? **Open folder** on the start screen connects a local folder: its `.elyx` designs, an opt-in dev-server Preview, and an inferred System Design ([docs/RUNNER.md](docs/RUNNER.md#open-folder)). Once handed off, **Export handoff** downloads one bundle for any harness, and **Start in agent** sends it to the Local agent with no copy-paste, then **Update handoff** sends only what changed ([two-flow handoff](docs/RUNNER.md#two-flow-handoff)).

## Quick Start

```bash
npm install --global @elyx-design/cli@1.0.3
pnpm install
pnpm dev
pnpm start
```

Install, preflight, and runtime notes: [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md).

## Documentation

| Path                                                           | What it covers                                                                                                            |
| :------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------ |
| [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md)             | Install, preflight, machine store, drawers, and Agent connect                                                             |
| [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md)                     | Desktop gallery at 1280 px, System export menu, Open folder, and Local agent at 5 widths                                  |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)                   | Packages, surfaces, Preview chrome & Sources, statecharts, and thesis diagrams                                            |
| [docs/RUNNER.md](docs/RUNNER.md)                               | Harnesses, sandbox & preview hardening, Open folder, Agent connect, MCP, WebMCP, AG-UI                                    |
| [docs/VOICE-AND-ROUTING.md](docs/VOICE-AND-ROUTING.md)         | VoiceDock engines and Deterministic / Decide / LLM routing                                                                |
| [docs/ELYX.md](docs/ELYX.md)                                   | Elyx Design canvas, Code Components, and SI workflows                                                                     |
| [docs/VERIFICATION.md](docs/VERIFICATION.md)                   | UI architecture guard, check, build, preflight, Elyx, UI, and Mermaid commands                                            |
| [DESIGN.md](DESIGN.md)                                         | Layered CSS cascade, tokens, typography voices, `@/ui` swap boundary, viewport checks, geometry-kernel RoleContract locks |
| [AGENTS.md](AGENTS.md)                                         | Contributor and coding-agent rules, statechart and PR enforcement                                                         |
| [docs/handoff/README.md](docs/handoff/README.md)               | Handoff pack: specs, mechanics, build prompts, decisions                                                                  |
| [docs/GAPS.md](docs/GAPS.md)                                   | Open defaults and tracked product gaps                                                                                    |
| [docs/CREDITS.md](docs/CREDITS.md)                             | Archify and Elyx attribution                                                                                              |
| [Interactive Docs Hub](https://p10ns11y.github.io/visualizer/) | Architecture, dataflow, sequence, statecharts, explainer, and story                                                       |

## Credits

Attribution: [docs/CREDITS.md](docs/CREDITS.md).
