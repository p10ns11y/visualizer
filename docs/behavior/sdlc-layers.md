## Why

Grok Build's article [Reinventing the SDLC around superintelligence](https://grok.com/news/reinvent-the-sdlc-around-superintelligence) (14 Dec 2026) argues that engineering judgment should live in the environment (code, checks, tools), not in review of each attempt. The Visualizer is the natural surface for this: it can show an SDLC flow in which the SI layer, the deterministic layer and the decision-model layer each have a clear job and a clear contract.

This issue defines how those three layers work together in the Visualizer. A2UI/AG-UI is the core surface for all of it.

## The article's lifecycle

```mermaid
flowchart LR
  s1["1. Shape the codebase<br/>codebase = agent memory"] --> s2["2. Hands and eyes<br/>agent runs the app, brings evidence"]
  s2 --> s3["3. Formal checks<br/>statecharts, model-based paths"]
  s3 --> s4["4. Inverted pyramid<br/>API > static analysis > rules/skills > review"]
  s4 --> s5["5. Loop you can trust<br/>report → reproduce → fix + evidence → verify"]
  s5 -. "recurring mistake: fix the codebase, not the prompt" .-> s1
```

## The three layers

| Layer          | Job                                                                                       | Examples in our stack                                                                                                    |
| -------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| SI             | Proposes: drafts code, picks between close options, explains                              | cloud agents, the S2 lane, model tie-break in `choose()`                                                                 |
| Deterministic  | Decides what is checkable: graphs, routes, checks, byte-stable outputs                    | flowMachine (XState v6), Liturgy Guard checks, Liturgy Workflow (Liturgy Workflow) `routes.json`, route TABLE, MBT paths |
| Decision model | Decides who acts next: rules first, SI only as tie-break, human for anything irreversible | engine lanes (det / S1 / S2 / human), Liturgy Workflow (Liturgy Workflow) `next.tsv`, keeper 2-of-3, signed approvals    |

```mermaid
flowchart TD
  ev["Event: task, report, failing check"] --> dm{"Decision model"}
  dm -->|"rule matches"| det["Deterministic path<br/>route table, machine transition"]
  dm -->|"rules tie or no rule"| si["SI proposes<br/>with evidence spec set first"]
  dm -->|"irreversible action"| human["Human approval<br/>signed action digest"]
  si --> chk["Deterministic checks<br/>Liturgy Guard, MBT, formal, golden diff"]
  det --> chk
  chk -->|"pass"| evid["Evidence record → Ensembly"]
  chk -->|"fail"| spec["Failing spec queue"]
  spec --> dm
  human --> det
  evid --> ui["A2UI + AG-UI surface<br/>statecharts, evidence, approval cards"]
```

## Layered architecture inside the Visualizer

```mermaid
flowchart TD
  L6["L6 Surface: A2UI + AG-UI<br/>statecharts, evidence, approval cards"] -->|"AG-UI events"| L5["L5 Evidence<br/>dry-run reports, screenshots, traces → Ensembly"]
  L5 -->|"evidence"| L4["L4 Checks<br/>Liturgy Guard, seeded faults, MBT, formal, golden diff"]
  L4 --> L3a["L3a Product flow<br/>flowMachine"]
  L4 --> L3b["L3b Apply flow<br/>route TABLE as a machine"]
  L4 --> L3c["L3c Skill workflow<br/>Liturgy Workflow routes"]
  L3a -->|"machine JSON"| L2["L2 Graph core<br/>std-only Rust: index, Kahn order, byte-stable writer"]
  L3b -->|"machine JSON"| L2
  L3c -->|"routes.json"| L2
  L2 -->|"node ids"| L1["L1 Ontology<br/>one id scheme, subgraph(intent)"]
  L1 -->|"action kinds"| L0["L0 Keys and approvals<br/>keeper 2-of-3, signed approval per action"]
  L5 -. "failing spec (stage 5 → 1)" .-> L1
```

Where each layer sits: SI lives in L3 (proposals inside a flow) and never writes L0–L2 directly. Deterministic lives in L1, L2 and L4. The decision model is the route between L3 and L0: it says which lane runs and when a human must sign.

## Seams and contracts

| Seam    | Contract                                                                                                                                                                                                                             |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| L0 ↔ L1 | `approve(action_digest) → SignedApproval`; nothing irreversible without one                                                                                                                                                          |
| L1 ↔ L2 | `ontology.tsv`: id, layer, parent, kind; `subgraph(intent)`                                                                                                                                                                          |
| L2 ↔ L3 | Graph JSON: nodes, edges, guards, always, back + retry limit                                                                                                                                                                         |
| L3 ↔ L4 | `machineToJSON` export or `routes.json`; failing-spec queue; **Liturgy Workflow** Validation Phase entry artifact (`/workspace/ops/rules/liturgy-workflow-validation.md`) prescribed by Flow and executed in CI by **Liturgy Guard** |
| L4 ↔ L5 | Evidence row: artifact, digest, verdict, run id                                                                                                                                                                                      |
| L5 ↔ L6 | AG-UI run events; A2UI v0.9.1 messages validated by adaptate                                                                                                                                                                         |

## Scope of this issue

1. Render the SDLC flow above as a live statechart in the Visualizer, with each node tagged SI, deterministic or decision model.
2. Show each lane choice (rule, SI tie-break, human) as an A2UI card with its evidence.
3. Feed L4 check results and L5 evidence into the same view over AG-UI.

## Done when

- The flow renders from machine JSON, not a hand-drawn picture.
- Every transition shows which layer made the call and why.
- A failing check routes back to the failing-spec queue and is visible in the UI.

Reference page: [SDLC for agents, mapped onto your five stacks](https://cursor.com/canvas/store-2e0ebe80-38a4-49a2-a3d8-9f78094e3c3b/7b370ce6-0b91-4e8d-bcd2-061150f16661)
