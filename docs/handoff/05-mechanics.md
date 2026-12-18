# 5. Mechanics

Canvas first: a prompt lands on a near-empty canvas, extraction turns it into hinted questions, people and agents fill the gaps on the same surface, and the handoff leaves through Copy, Download, `-p` or ACP. **RB** marks a reversible best guess.

## Flow

```mermaid
flowchart LR
  IN["Input: text, paste, dictate, files (metadata)"] --> PR["SDK prompt()"]
  PR --> CV["Near-empty canvas: App sheet seeded"]
  PR --> EX["Extraction: local, deterministic, no model"]
  EX --> HQ["Hinted questions + ranked type cards"]
  HQ --> SB["Folding sidebar: questioner"]
  SB <-->|"focus links"| CV
  AG["Agents: WebMCP, A2UI surfaces, ACP help"] --> OPS["SDK operations"]
  OPS --> SB
  OPS --> CV
  SB --> GP["Gaps settled"]
  CV --> GP
  GP --> HO["Handoff: Copy · Download · -p · ACP"]
```

## State (XState v6)

Why XState: the product lock already required XState as the flow engine; no other state-machine library was compared (`docs/TECH-CHOICES.md`, "XState v6 upgrade"). Why model-based tests: a finite machine lets `getSimplePaths` and `getAdjacencyMap` cover every transition from the machine itself, and `verify:formal` checks reachability and no deadlock on the functions the app calls (`docs/TECH-CHOICES.md`, "Flow graph", "Formal verification", "Model-based testing and adaptate").

```mermaid
stateDiagram-v2
  [*] --> composing
  composing --> reviewing: REVIEW, type picked
  reviewing --> composing: EDIT
  reviewing --> handedOff: HANDOFF
  handedOff --> composing: EDIT
  handedOff --> composing: RESET, keeps answers
```

| Piece                      | Kind                                          | Rule                                                                                                                                         |
| :------------------------- | :-------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| `boardMachine`             | XState v6 machine, `setup({ types, actors })` | Parallel regions: `flow` (above), `assist` and `acp` (below). No stages, no mode region.                                                     |
| `startPhase(context)`      | Pure function                                 | `empty`, `drafting`, `picked`, `refining` from answers, settled cards and input. Drives what the canvas and sidebar show inside `composing`. |
| `assist` region            | Machine region                                | `idle → asking → options → idle` on `ASK_HELP`, `OPTIONS`, `DECIDE` or `ADD_TO_CANVAS`, `DISMISS`.                                           |
| `acp` region               | Machine region with a `fromPromise` actor     | `idle → connecting → sending → sent` or `failed`; `RETRY` from `failed`.                                                                     |
| Sidebar                    | UI state                                      | `closed` or `open`, not persisted, closed on load and when the phase is `empty`.                                                             |
| Sheets, answers, decisions | Data in `Context`                             | Changed only through SDK operations; never flow events.                                                                                      |

`reviewing` lists open gaps by name and still allows Copy and Download. A log line is written only when the machine takes an event.

## Extraction and the questioner

```mermaid
flowchart LR
  T["Prompt text"] --> A["Alias table: types, audience, data, reach"]
  A --> R["Ranked type cards; free text never picks"]
  A --> G["Gap rules over answers + App sheet"]
  G --> Q["Hinted questions: preset choices + In my words"]
  Q --> S["Sidebar questioner, one at a time"]
  S -->|"FOCUS_ITEM"| C["Linked canvas item highlighted"]
  C -->|"select item"| S
```

Extraction is local and deterministic, so the same prompt gives the same questions. A harness over ACP may add hints; they arrive as agent suggestions.

## Layers

```mermaid
flowchart TB
  CORE["SDK core: machine, schemas, extraction, gap rules, sheets, handoff (no DOM, no network)"]
  CAT["Component catalog: A2UI catalog.json, seeded by surface-registry, mapped to our shadcn components"]
  UISDK["UI SDK: React over the core"]
  A2["A2UI renderer: agent-described surfaces as shadcn components with our tokens"]
  BR["AG-UI bridge: events to adaptate-validated A2UI surface JSON"]
  APP["Web app"]
  WEB["WebMCP: snapshot, act, query + SDK tools"]
  MCP["MCP server, stdio"]
  ACP["ACP client"]
  P["-p prompt mode"]
  CORE --> UISDK --> APP --> WEB
  CAT --> UISDK
  CORE --> BR --> A2
  CAT --> A2 --> APP
  CORE --> MCP
  CORE --> ACP
  CORE --> P
```

The SDK core is the only path to state; every surface, the A2UI renderer included, is a thin adapter. JavaScript ships first, Python follows.

## Validation: adaptate

```mermaid
flowchart LR
  A["A2UI and AG-UI messages"] --> V["adaptate parse over Standard Schema"]
  P["Catalog props"] --> V
  S["SDK inputs"] --> V
  T["MCP and WebMCP tool arguments"] --> V
  V -->|"Result ok"| OPS["SDK operations"]
  V -->|"Result error"| REJ["Reject with the issue list"]
  ST["Streamed agent output"] --> SV["createStreamValidator, isSettled, verifyStream"]
  SV --> V
```

`@adaptate/core` and `@adaptate/utils` 3.0.0 are kept tech: the prototype called `parse` from `@adaptate/core/result` in [`packages/core/src/shell.ts`](https://github.com/p10ns11y/visualizer/blob/prototype/packages/core/src/shell.ts) and in [`packages/surface-registry`](https://github.com/p10ns11y/visualizer/tree/prototype/packages/surface-registry) (`registry.ts`), and [agent-patterns/adaptate.md](../../agent-patterns/adaptate.md) documents the stream validators. The prototype files are reference reading, not code to reuse. Every boundary input passes through `parse` and gets a Result; nothing reaches state unparsed.

## Agents drive the UI from the first prompt

| WebMCP tool                                                       | Input                     | Effect                                                                                                                                                    |
| :---------------------------------------------------------------- | :------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `snapshot`                                                        | none                      | Phase, flow state, active sheet, focused item, questions, open gaps, handoff readiness, control refs                                                      |
| `act`                                                             | `{ ref, action, value? }` | One UI SDK component action: `press`, `select`, `setValue`, `toggle`, `setOpen`, `open`, `close`, `clear`, `add`, `remove` and the rest of the allow list |
| `query`                                                           | `{ mark }`                | Read-only marks: `start`, `ask`, `board`, `handoff`                                                                                                       |
| `prompt` · `pick` · `answer` · `sheet_add` · `decide` · `handoff` | as in the SDK             | The same operations the MCP server exposes (RB)                                                                                                           |

`act` refuses read-only marks. Agent picks stay `by: agent` until a person presses Confirm. A UI SDK agent marks the change source for 760 ms, so the log names the actor.

## A2UI and AG-UI

The Visualizer is the testing ground for the shared UI foundation (see [6. Design system](06-design-system.md)). Findings from each build go back to the shared library.

```mermaid
flowchart LR
  AGT["Agent: harness over ACP or browser agent"] -->|"AG-UI events"| BR["AG-UI bridge (packages/sdk bridge/)"]
  BR -->|"A2UI surface JSON (catalog version per D27, default v0.9.1)"| VAL["Validate against catalog.json"]
  VAL -->|"known components"| RN["Renderer: catalog to our shadcn components with our tokens"]
  RN --> R["Sidebar surface or canvas item"]
  VAL -->|"unknown or invalid"| X["Reject, log it"]
  R -->|"person acts"| OPS["SDK operations"]
  REG["surface-registry: lookup, assertRegistry"] --> CAT["catalog.json from our components"]
  CAT --> VAL
  CAT --> SK["SkillGenerator (@a2ui/agent): agent skill listing our components"]
  SK -.-> AGT
```

Seed: the prototype's [`packages/surface-registry`](https://github.com/p10ns11y/visualizer/tree/prototype/packages/surface-registry) holds five components (Text, Button, Card, TextField, Column) with props following the A2UI Basic Catalog v0.9.1, `lookup` (component and parsed props, or `UNKNOWN_NAME` / `INVALID_PROPS`), `assertRegistry`, its own `tokens.css` and `feel.css`, and agent-only and human-only event marks. It is reference reading, not code to reuse: the build recreates it as `packages/surface-registry` from that reference and A2UI v0.9.1. It grows into the catalog layer: each shadcn + ui-sdk component gains an entry, and `catalog.json` is exported from it.

Renderer options to evaluate, not decisions: `a2ui-shadcn` (A2UI v0.9, community), `@anycms/a2ui-react-shadcn` (A2UI v1.0, community), `@a2ui-sdk/react` (community, built on shadcn), or a thin renderer of our own over `lookup`. Whichever wins renders shadcn components styled by our tokens. shadcn is not installed in the repo yet (no `components.json`, no Radix dependencies); P1 adds it.

AG-UI is core and part of this build. It plugs in at the bridge: the ACP client and the browser agent adapter translate their streams into AG-UI events, and the bridge hands any A2UI payload to `lookup`.

Surfaces render only from the catalog and act only through SDK operations, so there is no second path to state. The exact event mapping is RB. No CopilotKit or Gemini runtime.

## SDK surface (proposal)

```ts
import { createVisualizer } from "@p10ns11y/visualizer/sdk";

const visualizer = createVisualizer({ config: "./visualizer.config.json" });
visualizer.prompt("a bakery order web app");
visualizer.pick("webApp");
visualizer.answer("who", "users");
visualizer.canvas.sheet("system").add({ kind: "note", text: "Orders database", at: { x: 120, y: 80 } });
visualizer.decide("auth", "email");
const { handoff, open } = visualizer.handoff();
```

## Starting it locally

```mermaid
flowchart LR
  N["npx @p10ns11y/visualizer"] --> S["start: app + SDK endpoint"]
  N --> SS["start sdk: SDK endpoint only"]
  N --> SM["start mcp: MCP over stdio"]
  N --> MI["mcp init --client name"]
  N --> PM["-p: one shot to stdout"]
  S --> HTTP["HTTP 127.0.0.1:4317, POST /sdk/op"]
  SS --> HTTP
  SM --> STDIO["stdin and stdout, no port"]
  APPB["App: MCP entry, Start"] -->|"local server runs"| MI
  MI --> CFG["Client's MCP config points at start mcp"]
```

| Command                               | Transport and port                                                    | Notes                                                                                 |
| :------------------------------------ | :-------------------------------------------------------------------- | :------------------------------------------------------------------------------------ |
| `visualizer start`                    | HTTP on `127.0.0.1:4317` (RB), app files plus `POST /sdk/<operation>` | `--port` overrides; exits with a clear message if the port is taken                   |
| `visualizer start sdk`                | Same endpoint, no app files                                           | For apps and scripts                                                                  |
| `visualizer start mcp`                | stdio                                                                 | Started by the harness, never by the browser                                          |
| `visualizer mcp init --client <name>` | writes a file                                                         | The app's MCP Start button calls this through the local server, then shows the result |
| `visualizer -p "<prompt>"`            | stdout                                                                | `--pick`, `--answer id=value` close gaps (RB flag names)                              |

```json
{
  "host": "127.0.0.1",
  "port": 4317,
  "acp": {
    "harnesses": [{ "name": "my-harness", "command": "<harness ACP command>", "args": [] }]
  },
  "status": { "provider": "vercel" }
}
```

No key anywhere: the SDK is a local, designed API layer, and provider status comes through the person's own harness connectors.

## `-p` prompt mode

```mermaid
sequenceDiagram
  participant U as Person or script
  participant CLI as visualizer -p
  participant CORE as SDK core
  U->>CLI: visualizer -p "bakery order web app"
  CLI->>CORE: prompt(text), handoff()
  CORE-->>CLI: handoff and open gaps
  alt no open gaps
    CLI-->>U: handoff JSON, exit 0
  else open gaps
    CLI-->>U: open gaps, exit 2
  end
```

## Handoff over ACP

```mermaid
sequenceDiagram
  participant P as Person
  participant V as Visualizer process
  participant H as Person's harness
  P->>V: Hand off, pick a harness
  V->>H: spawn command from config
  V->>H: initialize, session/new
  V->>H: session/prompt with handoff JSON and sheets
  H-->>V: session/update: progress
  V-->>P: acp region sent, or failed with Retry
```

## Decision help from a local harness

```mermaid
sequenceDiagram
  participant P as Person
  participant V as Visualizer
  participant H as Local harness
  P->>V: Ask for help on a decision card
  V->>H: session/prompt with the card and context
  H-->>V: 2 to 4 options as an A2UI surface
  V-->>P: Options in the sidebar
  alt decide
    P->>V: Pick one, recorded by human
  else add to canvas
    P->>V: Option becomes a note on the sheet
  else dismiss
    P->>V: Nothing changes
  end
```

ACP starts only from the local process; the harness can be local or one the machine can reach. The hosted tier never offers ACP. Library: `@agentclientprotocol/sdk`. The harness keeps its own permissions.

## Sessions and distribution

- Browser and MCP sessions stay separate in v1 (RB); agents in the browser use WebMCP.
- One npm package whose CLI is also the MCP server, run with `npx`, like `npx shadcn@latest mcp` with `mcp init --client`. Partners can also hand their harness a setup prompt, the way Ensembly is set up.
- Later: a hosted tier that is stateless, deterministic, CPU-only, uses no LLM and needs no login, within the free quota, with a few free runs per machine and no ACP. A Docker image is optional.

Next: [6. Design system](06-design-system.md).
