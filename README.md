# Visualizer

The Visualizer is the layer before the build. A person, or an SI agent, shows an idea instead of describing it: diagrams, freehand strokes, system design and UI mockups on a canvas. The Visualizer finds the gaps, asks only the questions those gaps need, and hands over a deterministic, gap-filled spec that any implementer can build from.

**Start here:** [docs/handoff/README.md](docs/handoff/README.md). The board that follows that pack is in this repo.

The old prototype (the earlier app, packages, scripts, and tests) stays on the [`prototype` branch](https://github.com/p10ns11y/visualizer/tree/prototype). It is reference material to read, not code to reuse.

## Run the board

```bash
pnpm install
pnpm dev
```

The dev server listens on `127.0.0.1:4317`.

The first screen is the board: two runnable templates, two system designs, a place to describe the idea, and Settings. Nothing else is on the page until a type is picked. A prompt that matches one of the six examples opens that example. Otherwise Enter, or the arrow, keeps the words and moves to the type cards: words alone never select a type.

```bash
pnpm test
pnpm build
pnpm docs:mermaid
pnpm exec visualizer -p "a bakery order web app" --pick webApp --answer who=users --answer hold=files --answer reach=page
pnpm exec visualizer start
```

`visualizer start mcp` speaks MCP on standard input and output. There is no port and no API key. The browser session and the MCP session do not share state.

In a browser with WebMCP (`document.modelContext`), the board registers the same commands as MCP for the browser's own agent: `board_handoff`, `board_sheet_add`, `board_review`, `board_hand_off` and the rest. Hand off, reset and delete wait for your Yes in the page.

`visualizer start` also serves the local agent runner on loopback. Open the Agent panel, pick Claude or Gemini (ACP) or Replay, and send the handoff. The agent asks before it edits, unless you choose another mode.

```mermaid
flowchart LR
  B["Board (apps/web)"] -->|"handoff + board pictures"| S["visualizer start<br/>127.0.0.1 only"]
  S -->|"ACP over stdio"| A["Claude / Gemini"]
  S -->|"AG-UI events over SSE"| B
  B -->|"Allow / Decline"| S
```

`GET /runner/events` is an AG-UI stream, so any AG-UI client can attach. It sends the core events (`RUN_STARTED`, `TEXT_MESSAGE_*`, `TOOL_CALL_START`/`END`, `RUN_FINISHED`, `RUN_ERROR`) with a `threadId`. A `STATE_SNAPSHOT` with the whole session comes first and after each event. Approvals and A2UI surfaces have no core event, so they come as `CUSTOM` named `approval_request`, `approval_resolved` and `a2ui_surface`. `tool_call_status` says whether a tool call ended done or failed.

## Layout

- `packages/sdk` holds the state, the questions, the gap rules, and the handoff.
- `apps/web` is the board.
- `packages/runner` starts an agent over ACP (or replays one), and streams its events to the board.
- `packages/cli` is the `visualizer` command, the MCP server and the runner server.
- Choices the handoff left open are written in [docs/GAPS.md](docs/GAPS.md).

## Docs

| Path | What it holds |
| :--- | :--- |
| [docs/handoff/](docs/handoff/README.md) | The handoff pack: problem, outcomes, specs, mechanics, design system, build prompts, decisions and credits |
| [docs/decisions/](docs/decisions/005-dynamic-ui-catalog.md) | Accepted decisions [005](docs/decisions/005-dynamic-ui-catalog.md) (dynamic UI catalog) and [007](docs/decisions/007-local-library-refs.md) (local library refs) |
| [docs/design/](docs/design/TOKENS.md) | [TOKENS.md](docs/design/TOKENS.md), [DESIGN-SYSTEM.md](docs/design/DESIGN-SYSTEM.md), [TOKEN-LAYER-PLAN.md](docs/design/TOKEN-LAYER-PLAN.md) and the [design references](docs/design/refs/README.md) |
| [docs/diagrams/](docs/diagrams/) | The token diagram and the gem palette images |
| [docs/REMIX.md](docs/REMIX.md) | How this build remixed the Grok Build board (#95) and the Gemini Hydrogen app (#94) |
| [docs/design/UI-STATES.md](docs/design/UI-STATES.md) | Every UI state machine, and the bugs found by walking them |
| [docs/GAPS.md](docs/GAPS.md) | Defaults chosen while building the board, and what is still open |
| [docs/TECH-CHOICES.md](docs/TECH-CHOICES.md) | Provenance of the tech choices |
| [agent-patterns/adaptate.md](agent-patterns/adaptate.md) | How adaptate validates boundary input |
| [CREDITS.md](CREDITS.md) | Credits at the repo root |

## Checks

`pnpm install && pnpm docs:mermaid` parses every mermaid diagram in this README and in `docs/`. `pnpm test` runs the SDK, the runner, the board, and the CLI. `pnpm check` adds typecheck and Biome lint.
