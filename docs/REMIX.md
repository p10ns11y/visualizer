# How this build was remixed

Two builders worked from the same [handoff pack](handoff/README.md). Claude read both, kept the stronger base, and wrote the missing pieces from the patterns that held up.

| PR                                                                       | Builder                                  | What it is                                                                                                                                                                   |
| :----------------------------------------------------------------------- | :--------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [p10ns11y/visualizer#95](https://github.com/p10ns11y/visualizer/pull/95) | Grok Build, through cursor-agent         | A pnpm workspace: `packages/sdk`, `apps/web`, `packages/cli`. Pure `apply*` reducers that return `{ state, error }`.                                                         |
| [p10ns11y/visualizer#94](https://github.com/p10ns11y/visualizer/pull/94) | Gemini Hydrogen, with follow-ups by Neon | One Vite app under `gemini-hydrogen/`: an A2UI surface registry, an AG-UI bridge checked with adaptate, a sturdy MCP over stdio, and one tool list for WebMCP, MCP and HTTP. |

```mermaid
flowchart LR
  P95["#95 Grok Build<br/>workspace, pure reducers,<br/>same-site write guard"] -->|"base, kept as is"| R["This remix"]
  P94["#94 Gemini Hydrogen + Neon<br/>catalog checks, MCP errors,<br/>one tool list, transition oracle"] -->|"patterns, rewritten"| R
  R --> RUN["packages/runner<br/>ACP adapters, SSE<br/>(issue 93)"]
  R --> ROLE["Device roles, voice, 44 px floor<br/>(issue 96)"]
  R --> UI["shadcn classes on ui-sdk behaviour,<br/>gem theme"]
```

## Taken from each

**From #95, the base.** The workspace layout, the reducers, the handoff, the examples and the server's same-site write check. Nothing from #94 replaced them.

**From #94, ideas, not files.** No file was copied. Each idea was written again inside the #95 layout:

- A zod schema per catalog component, checked with adaptate `parse`, with typed error codes. This is now `packages/sdk/src/surfaces.ts`.
- MCP that answers bad JSON with `-32700` and keeps running, and builds each tool's `inputSchema` from zod.
- One ops table that feeds MCP, the CLI, voice and WebMCP, so there is no second tool list.
- A hand-written list of allowed transitions, checked against the machine (`transitions.test.ts`).

**Left behind from #94.** The separate app and bun lockfile, the unused `@google/genai`, `express` and `dotenv`, a `/sdk/act` route with no origin check, a dev server on `0.0.0.0`, and the 883-line machine that held every concern.

## Added on top

- `packages/runner`: ACP adapters for Gemini, Grok, and Claude, served over loopback SSE with Supervised, Auto-accept edits and Full access modes. A replay adapter shipped in the first remix and was later removed from production; tests still play recorded ACP scripts through a test-only stub. Session rules are property-tested, formally proved with Aristotle, model-checked with Stately, and covered by a fast-check model-based test.
- Device roles, voice commands with a spoken yes for risky ops, and a 44 px touch floor.
- The board box: commands become pills, and `/` lists them (pattern from [ui-sdk-demos](https://github.com/kostyniuk/ui-sdk-demos)).
- A start screen after Google's Gemini studio: a hideable projects list, a product-flow animation, and floating cards for easy-to-miss features. Screen, Image, Diagram and Laser canvas tools.

## Roles

Per the house rules, a different model family reviews before merge. Claude built this remix, so the merge review should come from Grok or Gemini.
