# Visualizer

The Visualizer is the layer before the build. A person, or an SI agent, sketches an idea on a canvas instead of writing walls of text — diagrams, freehand strokes, system design, and UI layouts — and hands off a deterministic spec that any coding agent can build from.

![Design canvas — Kiln & Co. landing.elyx on the Elyx 2x Retina screen (Light) with Semantic Passport and the Saved cue](docs/screenshots/design-elyx-light-1280.png)

![Design canvas — Kiln & Co. landing.elyx on the Elyx 2x Retina screen (Dark) with Semantic Passport and the Saved cue](docs/screenshots/design-elyx-dark-1280.png)

![System canvas — Kiln & Co. system diagram (Light) with the Saved cue](docs/screenshots/system-diagram-light-1280.png)

![System canvas — Kiln & Co. system diagram (Dark) with the Saved cue](docs/screenshots/system-diagram-dark-1280.png)

![Zen mode — full-viewport Kiln & Co. canvas with Talk and Exit Zen](docs/screenshots/zen-mode-light-1280.png)

![Zen mode (Dark) — full-viewport Kiln & Co. canvas with Talk and Exit Zen](docs/screenshots/zen-mode-dark-1280.png)

![Start screen — prompt, Kiln & Co. and Monthbook chips, and How it works (Light)](docs/screenshots/start-screen-light-1280.png)

![Start screen — prompt, Kiln & Co. and Monthbook chips, and How it works (Dark)](docs/screenshots/start-screen-dark-1280.png)

![Mobile companion start (Light, 320 px)](docs/screenshots/start-screen-light-320.png)

![Mobile companion start (Dark, 320 px)](docs/screenshots/start-screen-dark-320.png)

![Agent connect sidebar (Light) — Grok, Claude Code, Claude Agent, and Gemini, spawn-command preview, and Connect](docs/screenshots/agent-connect-light-1280.png)

![Agent connect sidebar (Dark) — harness status, spawn-command preview, and Connect](docs/screenshots/agent-connect-dark-1280.png)

![Settings (Light, 1280 px) — Theme System / Light / Dark and Canvas preset](docs/screenshots/settings-light-1280.png)

![Settings (Dark, 1280 px) — Theme System / Light / Dark and Canvas preset](docs/screenshots/settings-dark-1280.png)

![Settings (Light, 320 px)](docs/screenshots/settings-light-320.png)

![Settings (Dark, 320 px)](docs/screenshots/settings-dark-320.png)

## Quick Start

```bash
npm install --global @elyx-design/cli@1.0.3   # required before pnpm install
pnpm install
pnpm dev          # dev server on http://127.0.0.1:4317
pnpm start        # built board + local loopback runner
```

Install `@elyx-design/cli@1.0.3` first. `pnpm install` runs the install-stage preflight and fails with `Elyx CLI was not found` when `elyx` is missing from `PATH` and `node_modules/.bin`. `pnpm build`, `pnpm start`, and `pnpm dev` run the same preflight. The six worked-example screens in `design/screens/` plus the six HTML previews in `design/examples/` must also be present. `pnpm start` and `pnpm dev` both resolve that workspace from the repository root, even when `pnpm --filter` changes the process folder. Pass `--cwd` to `visualizer start` to override the workspace folder. Connect binds that folder for the runner; the retired Agent folder picker cannot switch it afterward.

`pnpm start` writes the machine store under `~/.visualizer` and admits workspace files through Adaptate `parse`. Worked examples open a live `Preview` tab, the matching Design screen, and reuse the existing project for that `exampleKey`. Removing the open project detaches the board so a later edit cannot recreate it. A stale tab reload keeps the newer disk revision. The sheet-bar cue follows the project write: `Unsaved` on edit, `Saving` during the write, and `Saved` only after that project file lands. Across desktop and tablet viewports, `Questions`, `Agent`, and `Workspace` open as transform-based overlay drawers (closed by default) with safe insets so the canvas never shifts or resizes, including rapid tab switches. Blocking confirms center in the viewport. Freehand image insert returns the cursor to selection. System export downloads a styled standalone SVG and Mermaid, and the handoff package carries `systemMermaid`. The Agent panel is a connect sidebar: harness status from a PATH check (`Ready` or `Not installed`), Grok / Claude Code / Claude Agent / Gemini, the exact spawn command, and **Connect**. Listing never starts ACP. Connect freezes the session permission mode and starts the handshake. Human canvas and control edits stay queued until a connected agent receives them, including edits that arrive during a send, a failed post, or a reconnect.

Pull requests run scoped `check`, `docs`, and `liturgy-guard`, plus the `pr-hygiene` check, which is not required. `main-release-ci` runs on `main`, tags, and published releases.

## Architecture

[![Interactive Architecture Map](docs/screenshots/architecture-map-light-1280.png)](https://p10ns11y.github.io/visualizer/architecture.html)

- **Interactive Docs Hub (GitHub Pages):** Open [p10ns11y.github.io/visualizer](https://p10ns11y.github.io/visualizer/) for all interactive views: [Architecture Map](https://p10ns11y.github.io/visualizer/architecture.html), [Handoff Dataflow](https://p10ns11y.github.io/visualizer/handoff-dataflow.html), [Runner & AG-UI Sequence](https://p10ns11y.github.io/visualizer/runner-sequence.html), [Statechart Lifecycles](https://p10ns11y.github.io/visualizer/statecharts-lifecycle.html), [One-Page Explainer](https://p10ns11y.github.io/visualizer/explainer.html), and the [Guided Story Player](https://p10ns11y.github.io/visualizer/visualizer-story.stage.html). Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the prose summary.
- **EEaaS thesis parallel architecture:** two renders of the 2015 EEaaS theory layer mapped to the 2026 Visualizer and Ensembly layout.
  - **Cloud overview render:** [PNG](docs/architecture/visualizer-thesis-parallel-architecture-cloud.png)
  - **pele flowchart render:** [SVG](docs/architecture/visualizer-thesis-parallel-architecture.svg), [PNG](docs/architecture/visualizer-thesis-parallel-architecture.png), and [Mermaid source](docs/architecture/visualizer-thesis-parallel-architecture.mmd)

![Cloud overview of the EEaaS theory layer and the Visualizer parallel architecture](docs/architecture/visualizer-thesis-parallel-architecture-cloud.png)

![pele flowchart of the EEaaS theory layer and the Visualizer parallel architecture](docs/architecture/visualizer-thesis-parallel-architecture.png)

- **Packages:**
  - `apps/web` — Thin surfaces (`desktop` / `tablet` / `mobile`), headless flows, `@/ui` design boundary, three dedicated canvases (**Design** via Elyx 2x Retina + Semantic Passport, **System** via Archify-Lite, and **Freehand** via Excalidraw), and `src/archive/`. The start screen keeps Excalidraw, Mermaid, and the workspace canvases off the first load; those chunks arrive after a board opens.
  - `packages/sdk` — `boardMachine`, `archify-lite` IR, Adaptate v4 Elyx contracts, `SurfaceCapabilities`, Snapshot v1 with persisted `diagramSpecs` and live `dataModels`, and deterministic handoff SHA-256.
  - `packages/runner` — Local ACP harness coordinator, read-only `@elyx-design/cli` loopback adapter, rule router, and AG-UI SSE stream.
  - `packages/cli` — `visualizer` CLI, loopback server, and stdio MCP server.

## Documentation

| Path                                                                                                                                       | What it covers                                                                                                                                                                                                                        |
| :----------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)                                                                                               | Surface capability matrix, `workspaceUiMachine` statechart, archive-first rule                                                                                                                                                        |
| [docs/architecture/visualizer-thesis-parallel-architecture-cloud.png](docs/architecture/visualizer-thesis-parallel-architecture-cloud.png) | Cloud overview render of the EEaaS thesis layer and Visualizer parallel architecture                                                                                                                                                  |
| [docs/architecture/visualizer-thesis-parallel-architecture.svg](docs/architecture/visualizer-thesis-parallel-architecture.svg)             | pele flowchart render of the EEaaS thesis layer and Visualizer parallel architecture ([PNG](docs/architecture/visualizer-thesis-parallel-architecture.png), [Mermaid](docs/architecture/visualizer-thesis-parallel-architecture.mmd)) |
| [docs/index.html](https://p10ns11y.github.io/visualizer/)                                                                                  | Interactive GitHub Pages hub: Architecture, Dataflow, Sequence, Statecharts, Explainer & Story                                                                                                                                        |
| [docs/RUNNER.md](docs/RUNNER.md)                                                                                                           | Local harnesses (Claude, Grok, Gemini), Agent connect sidebar, MCP, WebMCP, AG-UI SSE                                                                                                                                                 |
| [DESIGN.md](DESIGN.md)                                                                                                                     | Tokens, codified typography voices, `@/ui` swap boundary, viewport invariants                                                                                                                                                         |
| [AGENTS.md](AGENTS.md)                                                                                                                     | Contributor & coding-agent rules, statechart & PR enforcement                                                                                                                                                                         |
| [docs/handoff/README.md](docs/handoff/README.md)                                                                                           | Handoff pack: specs, mechanics, build prompts, decisions                                                                                                                                                                              |
| [docs/GAPS.md](docs/GAPS.md)                                                                                                               | Open defaults and tracked product gaps                                                                                                                                                                                                |

## Voice & Layer Routing

- **Docked `VoiceDock` (`apps/web/src/features/voice/`):** Sits on the board composer with 4 selectable local voice engines (`Browser` Web Speech, `Local SI` Web Worker with Moonshine STT + Kokoro-82M TTS, `Server` OpenAI-compatible audio endpoint, and `Runner` in-process Node endpoints `/runner/voice/*`). Mute, close, engine switch, consent, and Zen mode tear down every live `MediaStreamTrack` and `SpeechRecognition` session, including captures that finish after `getUserMedia` or engine warmup.
- **App-wide 3-layer routing:** Route voice or prompts directly to the **Deterministic** (`Rule`), **Decision Model** (`Decide` via `/runner/decide` with A2UI `SurfaceView` rendering), or **Local ACP LLM** (`LLM`) layers, also exposed read-only via WebMCP (`board_route_decision`) and MCP (`route_decision`).

## Elyx Design & SI Integration

Visualizer pairs with [`@elyx-design/cli`](https://elyx.design) for Git-native `.elyx` screens, Code Components, and agent workflows:

```bash
npm install --global @elyx-design/cli@1.0.3   # required before pnpm install
pnpm check:elyx                        # run whole-project `elyx diagnostics`
pnpm test:parity                       # confirm `pnpm start` and `pnpm dev` serve the same screens and previews
```

- **Live Design canvas (`ElyxCanvas`):** Renders 2x Retina PNGs with automatic `appearance` (`light`/`dark`) and multi-axis `@context(...)` switching (e.g., `lang=fr`), interactive SVG layer hitboxes, Semantic Passport (`doc`, copyable `meta.code`, `instanceOf`, bound tokens, and on-demand **Inspect CSS**), and **Markup in Freehand** handoff.
- **Code Components (`elyx.root`):** Root `elyx.json` and `apps/web/package.json` (`ElyxRenderRoot`) let `.elyx` screens instantiate live `@/ui` React components and run `elyx code preview` without a dev server or Storybook.
- **SI Workflows & WebMCP:** Committed project recipes live in `.agents/elyx/workflows/` (`design-to-code`, `sync-from-code`, `audit-tokens-and-a11y`, `check-contexts`), and in-app/browser agents can call `board_elyx_render`, `board_elyx_inspect` (`tree` / `tokens` / `find`), and `board_elyx_diagnostics`.

## Verification

```bash
pnpm check        # Oxfmt, Oxlint, typecheck, Vitest, MBT, and formal machine checks
pnpm build        # production web + CLI builds
pnpm preflight    # Elyx CLI, worked-example screens, and preview assets
pnpm test:parity  # `pnpm start` and `pnpm dev` serve the same six examples
pnpm check:elyx   # whole-project Elyx diagnostics
pnpm check:ui     # Playwright geometry, overflow, focus, and WCAG AA suite
pnpm docs:mermaid # parse every Mermaid diagram in README.md and docs/
```

## Credits

- Diagram preset palettes (`Classic`, `Signal Flow`, `Blueprint`, `Editorial`, `Sketch`, `Pastel`, `Playbook`, `Notebook`), semantic role color system, live-flow motion treatment, and interactive docs hub inspired by and adapted from [Archify](https://github.com/tt-a1i/archify).
- Interactive `.elyx` screen rendering (`appearance` + multi-axis `@context` switching), semantic layer trees, on-demand resolved CSS/token inspection, Code Component previews (`elyx.root` → `ElyxRenderRoot`), WebMCP tools (`board_elyx_render`, `board_elyx_inspect`, `board_elyx_diagnostics`), and shareable `.agents/elyx/workflows/` recipes powered by the local [`@elyx-design/cli`](https://elyx.design) integration (`pnpm check:elyx`).
