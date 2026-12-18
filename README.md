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

`visualizer start` also serves the local agent runner on loopback. From the start screen, Run a harness, or open the Agent panel after a type is picked. Pick one of the five harnesses, type a prompt, and Run. The canvas shows the workflow graph, the decision documents that changed, and the built page. The harness log stays in the side panel. Expand the agent canvas when you want the graph at full size.

Claude Agent is the first harness. When `claude` is on PATH it runs through `npx -y @agentclientprotocol/claude-agent-acp@0.114.0`. Grok TUI and Grok 4.7 run through `grok agent stdio` when `grok` is on PATH. Gemini 4 Neon runs through `npx -y @google/gemini-cli@0.74.0 --acp` when `gemini` is on PATH. All of them run in a scratch folder under the system temp directory, never in this checkout. Gemini needs a sign-in or an API key on that machine; without one, the panel shows Gemini's own message, such as `Authentication required`.

![Harness picker with Claude, Grok and Gemini cards](docs/screenshots/pr-115/picker-light-1280.png)

If `claude`, `grok` or `gemini` is missing, the card says `not installed on this machine`. Claude Code says `This machine is not mac-mini.` unless `VISUALIZER_MACHINE=mac-mini` and `claude` is installed. Replay is a separate button. It plays the recorded walkthrough and is labelled Replay. It is never the silent default.

On laptop-1:

```bash
VISUALIZER_MACHINE=laptop-1 pnpm dev
```

Open `http://127.0.0.1:4317`. Run a harness, pick a Claude, Grok or Gemini card, leave Supervised on, and Run. Allow the signature when it asks. After a build, `VISUALIZER_MACHINE=laptop-1 pnpm start` serves the same loopback page.

When a run reaches verification, the runner takes a screenshot of the built page at 1280×800, and of `map.html` in the scratch folder when that file exists. The pictures are stored in `.visualizer-runs/` (gitignored) and shown on the verification step and next to the decision diff. If the browser fails, the verification step says the screenshot was not captured and the run continues.

After a turn finishes, the ACP process and its session stay open. A follow-up is another `session/prompt` on that same sessionId, stacked under the earlier turn. New session closes it. An idle session closes after 10 minutes. If the process dies and the agent advertised `session/load`, the runner resumes that sessionId. Otherwise the page says `session ended, start new` and does not start a fresh one on its own. Replay can take a follow-up too: it plays the recorded walkthrough again with the new words and keeps the thread. It does not continue a live ACP session.

Routing does not go through workflow-liturgy. Liturgy has no routing row for flowingstack, so a trial guessed that route at about 1.05M tokens (about $0.72) ([ensembly#122](https://github.com/thecuriousts/ensembly/issues/122)). This prototype routes straight through the harness router. The router decides the canvas and which decisions to show. It is one interface, so a later SI can replace the rules. Role routing is fixed:

| Role        | Target        | Owns                                                                               |
| :---------- | :------------ | :--------------------------------------------------------------------------------- |
| Visual      | Gemini 4 Neon | Workflow graph, canvas rendering, and the affected-area diagram.                   |
| Engineering | Grok 4.7      | Compiler-facing logic, diff computation, and the decision document.                |
| Review      | Claude Agent  | Review of what the SI proposes, and only the items that need a person's signature. |

The same screen also offers Claude Code on mac-mini and the local Grok TUI.

Decisions and the built page take diffs from the agent's tool calls, including diffs that arrive in a later update, and text files the agent changed in the scratch folder without a diff (not `node_modules`, binaries or files over 200 KB).

```mermaid
flowchart LR
  prompt[Prompt] --> router[Rule router]
  router --> visual["Visual: Gemini 4 Neon"]
  router --> engineering["Engineering: Grok 4.7"]
  router --> review["Review: Claude Agent"]
  visual --> picture[Workflow graph and affected area]
  engineering --> diff[Plain diff and decision documents]
  review --> sign[Items that need a signature]
```

On the built page, Plain diff and Affected area are switches. The diff is a before-and-after of the decision documents, with added and removed lines marked and no language colouring. Affected area marks the region of the page that changed. Open pull requests leaves the code on GitHub. Open in a new tab opens the built page.

Open the Agent panel, pick Claude or Gemini (ACP) or Replay, and send the handoff when you want the earlier ACP path. The agent asks before it edits, unless you choose another mode.

```mermaid
flowchart LR
  B["Board (apps/web)"] -->|"handoff + board pictures"| S["visualizer start<br/>127.0.0.1 only"]
  S -->|"ACP over stdio"| A["Claude / Grok"]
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

| Path                                                        | What it holds                                                                                                                                                                                        |
| :---------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [docs/handoff/](docs/handoff/README.md)                     | The handoff pack: problem, outcomes, specs, mechanics, design system, build prompts, decisions and credits                                                                                           |
| [docs/decisions/](docs/decisions/005-dynamic-ui-catalog.md) | Accepted decisions [005](docs/decisions/005-dynamic-ui-catalog.md) (dynamic UI catalog) and [007](docs/decisions/007-local-library-refs.md) (local library refs)                                     |
| [docs/design/](docs/design/TOKENS.md)                       | [TOKENS.md](docs/design/TOKENS.md), [DESIGN-SYSTEM.md](docs/design/DESIGN-SYSTEM.md), [TOKEN-LAYER-PLAN.md](docs/design/TOKEN-LAYER-PLAN.md) and the [design references](docs/design/refs/README.md) |
| [docs/diagrams/](docs/diagrams/)                            | The token diagram and the gem palette images                                                                                                                                                         |
| [docs/REMIX.md](docs/REMIX.md)                              | How this build remixed the Grok Build board (#95) and the Gemini Hydrogen app (#94)                                                                                                                  |
| [docs/design/UI-STATES.md](docs/design/UI-STATES.md)        | Every UI state machine, and the bugs found by walking them                                                                                                                                           |
| [docs/behavior/](docs/behavior/README.md)                   | Cited behavior inventory, feature specs, and the three saved statecharts                                                                                                                             |
| [docs/GAPS.md](docs/GAPS.md)                                | Defaults chosen while building the board, and what is still open                                                                                                                                     |
| [docs/TECH-CHOICES.md](docs/TECH-CHOICES.md)                | Provenance of the tech choices                                                                                                                                                                       |
| [agent-patterns/adaptate.md](agent-patterns/adaptate.md)    | How adaptate validates boundary input                                                                                                                                                                |
| [CREDITS.md](CREDITS.md)                                    | Credits at the repo root                                                                                                                                                                             |

## Checks

`pnpm install && pnpm docs:mermaid` parses every mermaid diagram in this README and in `docs/`. `pnpm test` runs the SDK, the runner, the board, and the CLI. `pnpm check` adds typecheck and Biome lint.
