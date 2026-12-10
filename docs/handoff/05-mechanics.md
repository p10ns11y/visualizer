# 5. Mechanics

## State: one flow machine, derived phases, plain data

```mermaid
stateDiagram-v2
  [*] --> asking
  state asking {
    [*] --> a_live
    a_live --> a_paused: PAUSE
    a_paused --> a_live: START
  }
  asking --> editing: START from live
  editing --> choosingTools: START from live
  choosingTools --> building: START from live
  building --> done: START from live
  asking --> done: STOP
  editing --> done: STOP
  choosingTools --> done: STOP
  building --> done: STOP
  done --> asking: RESET
```

| Piece | Kind | Rule |
| :--- | :--- | :--- |
| `flowMachine` | XState v6 machine | Owns the stage and the motion. Every stage before done has `live` and `paused`; `START` from paused resumes, `START` from live moves on; `STOP` reaches done from either. `RESET` at done returns to asking and keeps the answers. Guard: `START` from asking needs a picked type. |
| `startPhase(context)` | Pure function | `empty`, `drafting`, `picked`, `refining`, derived from the answers, the settled cards and the start input. No machine, so a restored session cannot drift (PR #88 removed `startMachine` for this reason). |
| Sidebar | UI state | `closed` or `open`; not persisted, closed on load and whenever the phase becomes `empty`. |
| Sheets | Data in `Context` | Switching a sheet is not a flow event. |
| Mode | Removed in v1 | The simple and advanced region returns only with advanced mode (reversible best guess). |

```mermaid
flowchart LR
  C["Context: answers, words, decisions, design, sheets, start, tools, model"] --> SP["startPhase()"]
  SP -->|"empty or drafting"| SB["Start board"]
  SP -->|"picked or refining"| SV["Stage view on the same canvas"]
  FM["flowMachine: stage + motion"] --> SV
  FM --> LOG["Event log: one line per taken event"]
```

The stage decides what the sidebar asks and which actions exist; the canvas stays on screen through every stage. A log line is written only when the machine takes the event.

## Layers: SDK core to every surface

```mermaid
flowchart TB
  CORE["SDK core: machines, schemas, gap rules, sheets, handoff (pure TypeScript, no DOM, no network)"]
  UISDK["UI SDK: React components over the core, built on ui-sdk and shadcn"]
  APP["Web app"]
  WEB["WebMCP: snapshot, act, query in the browser"]
  MCP["MCP server: SDK operations over stdio"]
  ACP["ACP client: starts the person's harness"]
  P["-p prompt mode: one shot to stdout"]
  CORE --> UISDK --> APP --> WEB
  CORE --> MCP
  CORE --> ACP
  CORE --> P
```

The app uses the SDK internally; there is no second path to the state. MCP, WebMCP and `-p` are thin adapters, each deletable without touching the core. JavaScript first; a Python SDK comes later.

### SDK surface (proposal)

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

| Operation | MCP tool | WebMCP route |
| :--- | :--- | :--- |
| `snapshot()` | `snapshot` | `snapshot` |
| `prompt(text)` | `prompt` | `act` → `setValue` on the input |
| `pick(type)` | `pick` | `act` → `select` on a starter card |
| `answer(id, value)` | `answer` | `act` → `select` on a choice |
| `canvas.sheet(id).add(item)` | `sheet_add` | `act` on the canvas item tools |
| `decide(card, choice)` | `decide` (stays `by: agent` until a person confirms) | `act` → `select` on a decision card |
| `handoff()` | `handoff` | `query` on the handoff mark |

### Sessions (reversible best guess)

The browser keeps its own session in `sessionStorage`. MCP and `-p` run a headless session in the Node process. A live session shared between an open tab and an MCP client is later; agents in the browser use WebMCP.

## CLI

```mermaid
flowchart LR
  N["npx @p10ns11y/visualizer"] --> S["start"]
  N --> SS["start sdk"]
  N --> SM["start mcp"]
  N --> MI["mcp init --client cursor"]
  N --> PM["-p 'prompt'"]
  S --> BOTH["App + SDK endpoint on 127.0.0.1"]
  SS --> SDKO["SDK endpoint only"]
  SM --> STDIO["MCP over stdio"]
  MI --> CFG["Writes the client's MCP config"]
  PM --> OUT["Handoff JSON to stdout"]
```

| Command | Brings up | Key needed |
| :--- | :--- | :--- |
| `visualizer start` | App and SDK endpoint, one process | No |
| `visualizer start sdk` | SDK endpoint only, for apps and scripts | No |
| `visualizer start mcp` | SDK core plus MCP over stdio, for harnesses | No |
| `visualizer mcp init --client <name>` | Writes that client's MCP config | No |
| `visualizer -p "<prompt>"` | One-shot handoff to stdout | No |

Config is one local file. There is no key to fetch, because the SDK is a designed API layer, not a hosted service.

## `-p` prompt mode

```mermaid
sequenceDiagram
  participant U as Person or script
  participant CLI as visualizer -p
  participant CORE as SDK core
  U->>CLI: visualizer -p "bakery order web app"
  CLI->>CORE: prompt(text)
  CORE-->>CLI: tokens, no type picked
  CLI->>CORE: handoff()
  CORE-->>CLI: handoff and open gaps
  alt no open gaps
    CLI-->>U: handoff JSON on stdout, exit 0
  else open gaps
    CLI-->>U: open gaps on stdout, exit 2
  end
```

Free text never picks a type, so a bare prompt ends with exit 2 and "what" listed as open. A script passes `--pick webApp` and `--answer who=users` to close gaps (flag names are a best guess).

## ACP

```mermaid
sequenceDiagram
  participant P as Person
  participant V as Visualizer process
  participant H as Person's harness
  P->>V: Pick a harness in the ACP entry
  V->>H: spawn command from local config
  V->>H: initialize, then session/new
  V->>H: session/prompt with the System sheet
  H-->>V: session/update with status per node
  V-->>P: Status shown on the Connections sheet
```

ACP starts only from the local process; the harness it starts can be local or one the person's machine can reach. The hosted tier never offers ACP. Library: `@agentclientprotocol/sdk`.

## Distribution

```mermaid
flowchart LR
  PKG["One npm package, CLI is also the MCP server"] --> NOW["Now: npx, local, no key"]
  NOW -.-> HOST["Later: hosted, stateless, deterministic, no LLM, CPU-only, no login or OAuth, free quota, a few free runs per machine, no ACP"]
  NOW -.-> DOCKER["Later, optional: Docker image"]
```

Partners can also hand their harness a setup prompt that installs and configures the package, the way Ensembly is set up. The core stays free of anything transport-specific, so the same operations can later be served over HTTP without changing anything for local users. The pattern follows `npx shadcn@latest mcp` with `mcp init --client`.

Next: [6. Design system](06-design-system.md).
