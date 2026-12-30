# Spike: one prompt to a running app (journey)

Status: draft PR, never merged. Base: #261 + #280 + #274 on `canary`. Traces to #270 (vision) and #263 (dimensions, solid and skeletal).

```bash
pnpm proof:journey   # own dev server, fresh data dir, 25 steps, report + screenshots
```

Prompt: `A bakery order web app: customers pick cakes, choose a pickup time, and the bakery sees today's orders`

Report: [journey-claude-30.proof.json](journey-claude-30.proof.json). Pictures: `img/journey-*.png`.

## The journey

```mermaid
stateDiagram-v2
  [*] --> understanding: one prompt
  understanding --> architecting
  architecting --> flowing
  flowing --> designing
  designing --> building
  building --> checking: files written in the sandbox
  checking --> launching: node --test passes
  launching --> live: app answers on its own port
  live --> building: answer an assumption / pick a design
  live --> awaitingShip: remove candidates + commit
  awaitingShip --> shipping: person allows
  awaitingShip --> live: Not now
  shipping --> shipped: git commit
  checking --> failed
  failed --> understanding: retry
```

Nothing waits on the person until the one step the decision layer marks irreversible. Assumptions (accounts, slot length, opening hours) show beside the work as "assumed". Changing one rewrites files, reruns the tests and relaunches.

```mermaid
flowchart LR
  P[Prompt dock] -->|POST /runner/journey/start| S[JourneySession]
  S --> D{classify<br/>rule · si · human}
  S --> G[sdk generateApp<br/>15 files, 7 tests]
  G --> B[createSandboxBoundary]
  B --> T[node --test]
  T --> L[launch on free port]
  S -->|AG-UI SSE<br/>STATE_SNAPSHOT + A2UI surface| W[JourneyView]
  W -->|iframe| L
  W --> TR[journeyTravelMachine<br/>6 dimensions × solid/skeletal]
  M[WebMCP board_journey_*] --> S
  M --> TR
  S -->|brief, when a harness is connected| ACP[ACP session]
```

## Real, simulated, where it stops

| Part                                            | State                                                                                                                          |
| :---------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------- |
| Plan, architecture, flow graph, three designs   | Real, but made by the local deterministic model and templates. No SI call is made (`si.simulated: true`, shown as "SI: local") |
| Files, tests, running app, orders, counter view | Real: a zero-dependency Node app, `node --test`, its own loopback port                                                         |
| Edits (answer, design)                          | Real: rewrites files, reruns tests, relaunches, and records a revision                                                         |
| Irreversible step                               | Real: the decision layer asks, the person allows, the candidates are removed and a git commit is made                          |
| WebMCP travel and state                         | Real: 27 tools, and the agent's travel moves the person's view                                                                 |
| ACP brief                                       | Sent only when a harness is connected. The proof connects none, so it spends nothing                                           |
| Cost                                            | Time, files and bytes are measured. The token figure is an estimate, labelled as one                                           |
| Pacing                                          | 450 ms per step, for presentation only (`VISUALIZER_JOURNEY_PACE_MS`)                                                          |
| Futures                                         | SQLite and payments are drawn, not built                                                                                       |

## Conflicts with the vision, flagged

- **AC-02 vs "no questionnaire".** The board still waits for a type pick (AC-02 tests unchanged). The journey starts beside it without asking anything.
- **INV-028–030.** Preview runs a script only on an explicit click. The journey auto-runs only an app it wrote itself in its own sandbox folder, never an opened folder.
- **Keys inside the app.** Keys 1–6, `[ ]` and `S` do not reach the journey while focus is inside the live app's iframe.
- **One journey at a time** per runner.

## Issues

Covered: #270, #263, #79, #220, #119, #164, #109, #242, #216, #198, #195, #110, #221, #243 (run artifacts, partial), #146 (order), #36, #120.

Left out: multiplayer, sound, VR, themes, extensions, #225, #226, #227, #123, #193, #96, #208, #217, #112.
