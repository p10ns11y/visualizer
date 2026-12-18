# Behavior

This folder is the cited behavior of the board at source revision `fe51793a963c7818fe5a6ec97c20bc7a8fd36b5a`.

Estimated from source. A graph check does not show that the app behaves this way. No application run is claimed.

The handoff pack stays the historical build spec: [docs/handoff/README.md](../handoff/README.md). UI state diagrams stay in [docs/design/UI-STATES.md](../design/UI-STATES.md).

## Files

| File                                                                                         | What it holds                                                  |
| :------------------------------------------------------------------------------------------- | :------------------------------------------------------------- |
| [feature-inventory.md](feature-inventory.md)                                                 | One row per capability, with a citation and an evidence kind.  |
| [feature-specs.md](feature-specs.md)                                                         | Five stories, Given/When/Then requirements, and the A2UI rule. |
| [statecharts/board-stage.xgraph.json](statecharts/board-stage.xgraph.json)                   | Saved Board stage graph.                                       |
| [statecharts/command-confirmation.xgraph.json](statecharts/command-confirmation.xgraph.json) | Saved Command confirmation graph.                              |
| [statecharts/local-agent-run.xgraph.json](statecharts/local-agent-run.xgraph.json)           | Saved Local agent run graph.                                   |
| [statecharts/board-stage.mmd](statecharts/board-stage.mmd)                                   | Mermaid for Board stage.                                       |
| [statecharts/command-confirmation.mmd](statecharts/command-confirmation.mmd)                 | Mermaid for Command confirmation.                              |
| [statecharts/local-agent-run.mmd](statecharts/local-agent-run.mmd)                           | Mermaid for Local agent run.                                   |
| [statecharts/checks.md](statecharts/checks.md)                                               | Validate, simulate, check, and diff results.                   |

## Stately ids

Read-only. These are the saved models. An older Board stage id, `c8ee3a5a-f7d4-406c-a15d-a3f96d2d273b`, is incomplete. Do not use it.

| Flow                 | Machine id                             |
| :------------------- | :------------------------------------- |
| Board stage          | `3fdd98c9-6099-4210-8acf-5e51b1cc8c6b` |
| Command confirmation | `58f24121-ee94-413a-a0ff-9d81ac360712` |
| Local agent run      | `692527f5-eb97-440d-94da-05b00fdf1737` |

The XGraph files match those models at editor revisions `710631d59c37`, `87ff6547033a`, and `b72279f338fa`. The comparison is in [statecharts/checks.md](statecharts/checks.md).

Stately stored 0 features, 0 stories, and 0 requirements for this project. Feature saves were refused. This folder is the inventory.

## Scope of Board stage

Board stage is the user-visible stage, not the full `boardMachine`.

`boardMachine` in [packages/sdk/src/machine.ts](../../packages/sdk/src/machine.ts) is a parallel machine. Its regions are `flow`, `assist`, and `acp`. The saved Board stage graph draws the stage a person sees: composing, reviewing, handed off, and cleared. `cleared` and `undo` live in `App.tsx`. They are not states of `boardMachine`. The `assist` and `acp` regions are drawn in [docs/design/UI-STATES.md](../design/UI-STATES.md).

## Diagrams

Mermaid below is the `convert_machine` output. Where an edge has a guard, the guard is in brackets. Mermaid conversion drops guard labels, so those brackets were added in this repo. The XGraph files are unchanged.

### Command confirmation

```mermaid
stateDiagram-v2
  [*] --> idle
  state "idle" as idle
  state "pending" as pending
  idle --> pending : DESTRUCTIVE
  idle --> idle : IMMEDIATE
  pending --> idle : YES
  pending --> idle : NO
  pending --> idle : BOARD_CHANGED
  style pending fill:yellow
```

### Board stage

```mermaid
stateDiagram-v2
  [*] --> composing
  state "composing" as composing
  state "reviewing" as reviewing
  state "handedOff" as handedOff
  state "cleared" as cleared
  composing --> reviewing : REVIEW [type picked]
  composing --> composing : REVIEW
  composing --> composing : EDIT
  composing --> composing : HANDOFF
  composing --> composing : RESET
  reviewing --> composing : EDIT
  reviewing --> handedOff : HANDOFF
  reviewing --> reviewing : REVIEW
  reviewing --> reviewing : RESET
  handedOff --> composing : EDIT
  handedOff --> composing : RESET
  handedOff --> handedOff : HANDOFF
  handedOff --> cleared : CLEAR
  cleared --> handedOff : UNDO
```

The same text is in [statecharts/board-stage.mmd](statecharts/board-stage.mmd).

### Local agent run

```mermaid
stateDiagram-v2
  [*] --> checking
  state "checking" as checking
  state "offline" as offline
  state "choose" as choose
  state "ready" as ready
  state "running" as running
  state "asking" as asking
  state "ended" as ended
  checking --> choose : AGENTS_LISTED
  checking --> offline : AGENTS_FAILED
  choose --> ready : START [start succeeded]
  choose --> choose : START
  ready --> running : PROMPT [has text]
  ready --> ready : PROMPT
  ready --> ready : MODE
  ready --> choose : CLEAR
  running --> running : PROMPT
  running --> asking : APPROVAL
  running --> ended : TURN_ENDED
  running --> ended : STOP
  running --> choose : CLEAR
  asking --> running : ANSWER
  asking --> ended : STOP
  asking --> choose : CLEAR
  ended --> running : FOLLOW_UP [has text and finished continuing]
  ended --> ended : FOLLOW_UP [has text and closed]
  ended --> ended : FOLLOW_UP [has text]
  ended --> ended : FOLLOW_UP
  ended --> ready : RUN_AGAIN [start succeeded]
  ended --> choose : RUN_AGAIN
  ended --> choose : CLEAR
  ended --> ended : after 600000ms [session can continue]
  style checking fill:blue
```

The same text is in [statecharts/local-agent-run.mmd](statecharts/local-agent-run.mmd). The unguarded `RUN_AGAIN` edge to `choose` is the inferred run-again failure. The agent switch is not on this graph. See [statecharts/checks.md](statecharts/checks.md).

## Evidence limits

| Kind             | Meaning                                                                                             |
| :--------------- | :-------------------------------------------------------------------------------------------------- |
| Source estimate  | A person read the handlers, views, and tests at `fe51793`.                                          |
| Model check      | `validate_machine`, `simulate_machine`, `check_machine`, or `diff_machines` ran on the saved graph. |
| Application test | A test file in this repo asserts the outcome. This document does not claim a new run of the app.    |

Model checks do not prove application behavior. `simulate_machine` sets guards false, so guarded paths are not reported as simulated.
