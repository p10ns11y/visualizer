# 4. Sheets

Each sheet is a canvas tab. These diagrams are the sheets the rebuild ships with, drawn for the Visualizer itself. The design-storm frames are in issue #89 ("Multi Canvas Sheets").

## App sheet (UI)

```mermaid
flowchart TB
  subgraph SCREEN["One screen, the shell never scrolls"]
    direction TB
    TOP["Top right: Settings icon button"]
    TABS["Corner pill tabs: App · System · Connections · +"]
    subgraph BOARD["Board"]
      CARDS["Starter cards: Web group (Website, Web app, SaaS) · Game · Three.js · Mobile"]
      CANVAS["Canvas: wireframe, strokes, arrows, sticky notes, text"]
    end
    SIDE["Sidebar, folded: question · hints · tweaks · SDK · MCP · ACP"]
    INPUT["Docked input: text · paste · Dictate · Attach"]
  end
  TABS --- BOARD
  BOARD --- SIDE
  BOARD --- INPUT
```

| State    | What shows                                                                                                |
| :------- | :-------------------------------------------------------------------------------------------------------- |
| Empty    | Board, cards, input, Settings. Nothing else.                                                              |
| Drafting | Same, with text or files in the input. No type picked.                                                    |
| Picked   | Board chrome fades in; the App sheet shows the type's wireframe; the first question waits in the sidebar. |
| Refining | Answers and settled cards accumulate; progress reads as a count.                                          |

## System sheet (services, storage, deployment)

```mermaid
flowchart LR
  subgraph LOCAL["Person's machine"]
    CLI["visualizer CLI"]
    subgraph PROC["One Node process"]
      SDK["SDK core"]
      HTTP["Local server on 127.0.0.1: app files and SDK endpoint"]
      MCPS["MCP server over stdio"]
      ACPC["ACP client"]
      BRIDGE["AG-UI bridge (packages/sdk/src/bridge/)"]
    end
    BROWSER["Browser: web app + UI SDK + A2UI renderer + WebMCP"]
    STORE["sessionStorage visualizer:state:v1"]
    CFG["Local config file"]
    HARNESS["Person's harness"]
  end
  NPM["npm registry: one package"] -->|"npx"| CLI
  CLI --> PROC
  CFG --> SDK
  HTTP --> BROWSER
  SDK --> BRIDGE
  BRIDGE -->|"validated A2UI surfaces"| BROWSER
  BROWSER --> STORE
  ACPC -->|"spawns"| HARNESS
  LATER["Later: hosted tier, stateless, CPU-only, no login"] -.-> SDK
```

## Connections sheet

```mermaid
flowchart LR
  H["Cursor, Claude Code, Gemini CLI, other harnesses"] -->|"MCP stdio"| MCPS["MCP server"]
  BA["Browser agent"] -->|"WebMCP tools"| UI["Web app"]
  MCPS --> SDK["SDK core"]
  UI --> SDK
  BOT -->|"AG-UI events"| BR["AG-UI bridge (packages/sdk/src/bridge/)"]
  BA -->|"AG-UI events"| BR
  BR --> RN["A2UI renderer"]
  RN --> UI
  SDK -->|"ACP, local only"| BOT["SI bot in the person's harness"]
  BOT -->|"reads"| SYS["System sheet"]
  BOT -->|"person's connectors, read-only"| VC["Vercel (v1 only)"]
  VC -->|"live status"| BOT
  BOT -->|"status per node"| SYS
```

## Freehand and context sheets

```mermaid
flowchart LR
  PLUS["+ tab"] --> FH["Freehand sheet"]
  FH --> ST["Pen strokes"]
  FH --> NT["Sticky notes"]
  FH --> AR["Arrows between items"]
  FH --> TX["Text"]
  ST --> HS["handoff sheets key"]
  NT --> HS
  AR --> HS
  TX --> HS
```

Strokes and notes are context, not instructions: they travel in the handoff `sheets` key, and only the answers, the App sheet's design and settled decisions change the gap list.

Next: [5. Mechanics](05-mechanics.md).
