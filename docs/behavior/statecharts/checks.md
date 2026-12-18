# Model checks

These results are model checks on the saved graphs. They do not prove application behavior. The app was not run for this page.

Source revision: `fe51793a963c7818fe5a6ec97c20bc7a8fd36b5a`.

The XGraph files in this folder are the graphs returned by `read_stately_model`. A key-by-key compare of those objects found them equal:

| File                                                                 | Machine id                             | Nodes | Edges |
| :------------------------------------------------------------------- | :------------------------------------- | ----: | ----: |
| [board-stage.xgraph.json](board-stage.xgraph.json)                   | `3fdd98c9-6099-4210-8acf-5e51b1cc8c6b` |     5 |    14 |
| [command-confirmation.xgraph.json](command-confirmation.xgraph.json) | `58f24121-ee94-413a-a0ff-9d81ac360712` |     3 |     5 |
| [local-agent-run.xgraph.json](local-agent-run.xgraph.json)           | `692527f5-eb97-440d-94da-05b00fdf1737` |     8 |    24 |

The incomplete Board stage id `c8ee3a5a-f7d4-406c-a15d-a3f96d2d273b` was not used. No Stately model was saved or edited.

## Validate

`validate_machine` on each XGraph returned `ok: true` and `issues: []`.

## Convert

`convert_machine` (`to: "mermaid"`) drops guard labels. The tool warning is: Mermaid cannot represent guards outside choices, and those details are omitted from the export.

The `.mmd` files keep that export. Where an edge has a guard, the guard is in brackets in this repo. The XGraph files do not have those brackets. The fences in [../README.md](../README.md) match the `.mmd` files.

`export_machine_image` returned SVG markup for Command confirmation. The markup embeds a font. This folder keeps the Mermaid diagrams. No SVG file is committed.

## Simulate

`simulate_machine` runs in structural mode. On a graph that has guards, the tool sets every guard to false. Guarded paths are not reported as simulated.

A self-loop is reported as "caused no transition". The state stays where it was.

| Graph                | Events                               | State path                                       | Guarded path                                                  |
| :------------------- | :----------------------------------- | :----------------------------------------------- | :------------------------------------------------------------ |
| Command confirmation | `DESTRUCTIVE`, then `YES`            | idle, pending, idle                              | none                                                          |
| Command confirmation | `IMMEDIATE`                          | idle, idle                                       | none. The tool said the event caused no transition.           |
| Command confirmation | `DESTRUCTIVE`, then `NO`             | idle, pending, idle                              | none                                                          |
| Command confirmation | `DESTRUCTIVE`, then `BOARD_CHANGED`  | idle, pending, idle                              | none                                                          |
| Board stage          | `REVIEW`, `EDIT`, `HANDOFF`, `RESET` | stayed in composing                              | not simulated. The tool said each event caused no transition. |
| Local agent run      | `AGENTS_LISTED`, then `START`        | checking, then choose. `START` stayed in choose. | not simulated. The tool said `START` caused no transition.    |
| Local agent run      | `AGENTS_FAILED`                      | checking, then offline                           | not simulated                                                 |

The tool also warned, on every guarded graph: "Machine has guards; simulation stubs all guards to false, so guarded transitions are not taken unless the event forces its branch."

## Check

`check_machine` needs a rules file. A rule whose guard has an expression can hold under case-split. A rule that the graph cannot express was not submitted. Those rules stay `not-checked`.

### Command confirmation

No context and no guards.

| Id                 | Kind         | Rule                                                   | Outcome |
| :----------------- | :----------- | :----------------------------------------------------- | :------ |
| StartsIdle         | initially    | `in('confirm.idle')`                                   | holds   |
| PendingIsReachable | reachable    | `in('confirm.pending')`                                | holds   |
| PendingLeadsToIdle | leads-to     | when `in('confirm.pending')` then `in('confirm.idle')` | holds   |
| NoDeadEnds         | no-dead-ends | `allowFinal: true`                                     | holds   |

Explored 2 configurations and 5 steps in 15 ms (complete: true). 4 hold, 0 broken, 0 not checked.

### Board stage

Context: `typePicked` is a bool. Init values: `false` and `true`. Guard `typePicked` is the expression `typePicked`.

| Id                   | Kind      | Rule                                                    | Outcome |
| :------------------- | :-------- | :------------------------------------------------------ | :------ |
| StartsComposing      | initially | `in('board.composing')`                                 | holds   |
| ReviewNeedsType      | never     | `in('board.reviewing') && !typePicked`                  | holds   |
| HandoffNeedsType     | never     | `in('board.handedOff') && !typePicked`                  | holds   |
| ClearedIsReachable   | reachable | `in('board.cleared')`                                   | holds   |
| UndoLeadsToHandedOff | leads-to  | when `in('board.cleared')` then `in('board.handedOff')` | holds   |

Explored 5 configurations and 17 steps in 6 ms (complete: true). 5 hold, 0 broken, 0 not checked.

`composing` has a guarded `REVIEW` edge to `reviewing` and an unguarded `REVIEW` self-loop. When `typePicked` is true, both edges can fire. The checker over-approximates that choice. `ReviewNeedsType` still holds, because the only way into `reviewing` is the guarded edge.

### Local agent run

Context fields `startSucceeded`, `hasText`, `closed`, and `canContinue` are bools.

Init rows:

| startSucceeded | hasText | closed | canContinue |
| :------------- | :------ | :----- | :---------- |
| false          | false   | false  | false       |
| true           | true    | false  | true        |
| true           | true    | true   | false       |

Guards:

| Guard                        | Expression                          |
| :--------------------------- | :---------------------------------- |
| startSucceeded               | `startSucceeded`                    |
| hasText                      | `hasText`                           |
| hasTextAndClosed             | `hasText && closed`                 |
| hasTextAndFinishedContinuing | `hasText && !closed && canContinue` |
| sessionCanContinue           | `!closed && canContinue`            |

| Id               | Kind         | Rule                                    | Outcome |
| :--------------- | :----------- | :-------------------------------------- | :------ |
| StartsChecking   | initially    | `in('runner.checking')`                 | holds   |
| OfflineReachable | reachable    | `in('runner.offline')`                  | holds   |
| ReadyNeedsStart  | never        | `in('runner.ready') && !startSucceeded` | holds   |
| NoDeadEnds       | no-dead-ends | every state has an exit                 | broken  |

Explored 17 configurations and 38 steps in 11 ms (complete: true). 3 hold, 1 broken, 0 not checked.

`NoDeadEnds` is broken. `offline` has no outgoing edge. The tool summary did not include a counterexample. The graph shows that dead end. The state text is "Start the app with visualizer start."

## Rules that stay not-checked

These rules were not submitted. The checker did not run them.

| Rule                   | Why it stays not-checked                                                                               |
| :--------------------- | :----------------------------------------------------------------------------------------------------- |
| QuestionsBeforeHandoff | The board graph has no question context.                                                               |
| ClosedAfterIdle        | The ten-minute edge does not assign `closed`. Closed is a session flag, not a state.                   |
| FollowUpWhileClosed    | The checker has no event-qualified rule. The self-loop exists, and other events can leave `ended`.     |
| AgentSwitch            | The saved graph has no agent-switch edge. See R1.                                                      |
| RunAgainPressed        | No application test presses Run again. The unguarded edge is in the graph. The outcome stays inferred. |

## Diff

`diff_machines` compared the Board stage XGraph with an XState config of the flow region only: `composing`, `reviewing`, `handedOff`, and the transitions `REVIEW` to reviewing, `EDIT` and `HANDOFF` from reviewing, and `EDIT` and `RESET` from handed off. That compare config has no guard on `REVIEW`.

The tool reported changes: 5 node changes, 14 edge changes, 10 updated, 0 added, 10 removed.

The removed state is `cleared`. The removed transitions are the self-loops (`reviewStays`, `editStays`, `handoffEarly`, `resetEarly`, `reviewAgain`, `resetEarlyReview`, `handoffAgain`) plus `clear` and `undo`. `REVIEW` shows as updated because the compare config has no guard and the stage graph has `typePicked`.

That compare config is not the full `boardMachine`. `extract_machines_from_code` on `packages/sdk/src/machine.ts` returned one machine, `board`, with type `parallel` and regions `flow`, `assist`, and `acp`. The extract has no `cleared` state.

## Known gaps

| Id  | What the model does                                                          | What the source shows                                                                                                                                                                                               |
| :-- | :--------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R1  | Local agent run has no edge for the Agent control.                           | `apps/web/src/runner-panel.tsx:260-269` shows the control in `ready` and `ended` when more than one agent is listed. The edge was not added to the XGraph. A failed switch is inferred from the start failure path. |
| R2  | The ten-minute event is a self-loop on `ended`.                              | `noteIdle` sets a flag. `follow()` then returns `closed`. Closed is a session flag, not a state.                                                                                                                    |
| R3  | An unguarded `RUN_AGAIN` edge goes to `choose`.                              | "Run again failed" is inferred. No test presses Run again.                                                                                                                                                          |
| R4  | Board stage adds `cleared` and `undo`, and it leaves out `assist` and `acp`. | `cleared` and undo live in `App.tsx`. Board stage is the user-visible stage, not the full `boardMachine`. See [docs/design/UI-STATES.md](../../design/UI-STATES.md).                                                |
| R5  | Guarded paths were not simulated.                                            | The tool sets guards to false.                                                                                                                                                                                      |
| R6  | The five rules in the table above stay not-checked.                          | The submitted rules are the ones with outcomes in this file.                                                                                                                                                        |
