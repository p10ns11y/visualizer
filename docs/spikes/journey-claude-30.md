# Spike: one prompt to a running app (journey)

Status: draft PR, never merged. Traces to #270 (vision) and #263 (dimensions, solid and skeletal). Reworked after the owner's run of #281: no templates, a real SI session, and a journey that unfolds in five stages.

```bash
pnpm proof:journey   # own dev server, fresh data dir, Claude over ACP (signed in on the machine)
pnpm proof:journey -- --si grok --prompt "…"
```

Report: [journey-claude-30.proof.json](journey-claude-30.proof.json). Pictures: `img/journey-stage-*.png`.

## What the person sees

At every stage: one status line in plain words, the path with the current stage marked, at most one primary action.

```mermaid
flowchart LR
  A[Start<br/>one prompt box] --> B[Understand<br/>SI restates the goal<br/>and the plan]
  B --> C[Shape<br/>architecture, flow,<br/>three looks grow in place]
  C --> D[Build<br/>SI writes files,<br/>parts light up]
  D --> E[Run<br/>live app, Change it,<br/>Finish]
  E -->|change in plain words| D
```

More views (past, present, futures, system, cost, risk; solid and skeletal) stay one step away behind **More views** or keys 1–6. Escape returns to the same place.

## Who does what

```mermaid
sequenceDiagram
  participant P as Person or agent
  participant R as Runner (JourneySession)
  participant S as SI (Claude over ACP)
  participant F as App folder
  P->>R: start(prompt)
  R->>S: brief, architecture, flow, three looks (JSON, admitted by Zod)
  S-->>R: plan + assumptions, parts, steps, looks
  R->>S: write the app (edits only inside the folder, node --test allowed)
  S->>F: files
  R->>F: verify: no dependencies, node --test ≥ 3 pass, server answers, page has h1
  alt a check fails
    R->>S: fix round (up to 3)
  end
  R-->>P: AG-UI snapshot + A2UI surfaces, live app in the page
  P->>R: act(change | ask | pick_design | finish | retry | stop)
```

Agents use the same entry: WebMCP `board_journey_state` / `board_journey_start` / `board_journey_act` / `board_journey_travel` in the page, and MCP `journey_state` / `journey_start` / `journey_act` from the CLI server. `journey_state` returns the stage, status, path and the next actions.

## Real, simulated, where it stops

| Part                               | State                                                                                               |
| :--------------------------------- | :-------------------------------------------------------------------------------------------------- |
| Plan, assumptions                  | Real SI turn. Admitted only if it fits the schema; one correction retry                             |
| Architecture, flow, three looks    | Real SI turns, same admission                                                                       |
| App files and tests                | Written by SI in the app folder. The runner never writes app code                                   |
| Checks, launch, page               | Real: `node --test`, its own loopback port, a fetched page                                          |
| Change, ask                        | Real SI turns in the same session; the change relaunches the same address                           |
| Finish                             | Real git commit in the app folder (journey identity, unsigned)                                      |
| No SI                              | The journey stops and says why (`VISUALIZER_JOURNEY_SI=off`, or the harness's own error)            |
| Permissions                        | Reads allowed; edits only inside the app folder; only `node --test`; everything else refused, shown |
| Cost                               | Tokens measured by the harness; money 0 on the signed-in plan                                       |

## Conflicts with the vision, flagged

- **AC-02.** The board still waits for a type pick; the journey starts beside it.
- **INV-028–030.** The journey runs only an app SI wrote in its own folder, never an opened folder.
- **Time.** A first build takes minutes, not seconds: SI writes every file.
- **One journey at a time** per runner.
