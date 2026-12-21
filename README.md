# Visualizer

The Visualizer is the layer before the build. A person, or an SI agent, sketches an idea on a canvas instead of writing walls of text — diagrams, freehand strokes, system design, and UI layouts — and hands off a deterministic spec that any coding agent can build from.

![Start Screen — sidebar-free landing view with prompt box, two examples, and How it works](docs/screenshots/start-screen-light-1280.png)

![Zen mode — full-viewport canvas with floating Talk and Exit Zen controls](docs/screenshots/zen-mode-light-1280.png)

## Quick Start

```bash
pnpm install
pnpm dev          # dev server on http://127.0.0.1:4317
pnpm start        # built board + local loopback runner
```

## Architecture

[![Interactive Architecture Map](docs/screenshots/architecture-map-light-1280.png)](https://p10ns11y.github.io/visualizer/architecture.html)

- **Interactive Map:** Open [docs/architecture.html](https://p10ns11y.github.io/visualizer/architecture.html) (standalone Archify-style SVG+HTML viewer, inspired by [tt-a1i/archify](https://github.com/tt-a1i/archify)) or read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **Packages:**
  - `apps/web` — Thin surfaces (`desktop` / `tablet` / `mobile`), headless flows, `@/ui` design boundary, Excalidraw full-viewport canvas, and `src/archive/`.
  - `packages/sdk` — `boardMachine`, `SurfaceCapabilities`, Snapshot v1, and deterministic handoff SHA-256.
  - `packages/runner` — Local ACP harness coordinator, rule router, and AG-UI SSE stream.
  - `packages/cli` — `visualizer` CLI, loopback server, and stdio MCP server.

## Documentation

| Path                                             | What it covers                                                                     |
| :----------------------------------------------- | :--------------------------------------------------------------------------------- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)     | Surface capability matrix, `workspaceUiMachine` statechart, archive-first rule     |
| [docs/architecture.html](docs/architecture.html) | Interactive standalone SVG architecture diagram (light/dark, search, edge tracing) |
| [docs/RUNNER.md](docs/RUNNER.md)                 | Local harnesses (Claude, Grok, Gemini), MCP, WebMCP, role routing, AG-UI SSE       |
| [DESIGN.md](DESIGN.md)                           | Tokens, codified typography voices, `@/ui` swap boundary, viewport invariants      |
| [AGENTS.md](AGENTS.md)                           | Contributor & coding-agent rules, statechart & PR enforcement                      |
| [docs/handoff/README.md](docs/handoff/README.md) | Handoff pack: specs, mechanics, build prompts, decisions                           |
| [docs/GAPS.md](docs/GAPS.md)                     | Open defaults and tracked product gaps                                             |

## Verification

```bash
pnpm check        # Oxfmt, Oxlint, typecheck, Vitest, MBT, and formal machine checks
pnpm build        # production web + CLI builds
pnpm check:ui     # Playwright geometry, overflow, focus, and WCAG AA suite
pnpm docs:mermaid # parse every Mermaid diagram in README.md and docs/
```
