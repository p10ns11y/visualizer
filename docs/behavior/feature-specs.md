# Feature specs

Source revision: `fe51793a963c7818fe5a6ec97c20bc7a8fd36b5a`.

These stories and requirements are drafts. Stately refused every save that carried features, stories, or requirements. Estimated from source. No application run is claimed.

The historical build spec stays in [docs/handoff/03-feature-specs.md](../handoff/03-feature-specs.md). This file does not replace it.

Citations for each requirement are in [feature-inventory.md](feature-inventory.md).

## Stories

| Id  | Priority | Story                                                                                                                    | Independent check                                                                                                 |
| :-- | :------- | :----------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------- |
| S1  | 1        | As a person with an idea, I want to pick a type and answer the questions, so that I can hand someone a spec.             | Pick Web app. Answer who, hold, and reach. Press Review, then Hand off. Read the plain summary.                   |
| S2  | 2        | As a person describing an idea, I want the words kept, and I want the type to stay mine to pick.                         | Type a sentence that is not one of the six examples. Press Enter. The type cards show, and none is selected.      |
| S3  | 3        | As a person who already picked a type, I want the board kept in this browser.                                            | Pick a type. Go back. Open the project again.                                                                     |
| S4  | 4        | As a person with a handed-off idea, I want a local harness to run it and to ask before it changes things.                | Serve with `visualizer start`. Open the agent panel. Start a harness that is installed. Leave Supervised on. Run. |
| S5  | 5        | As a person using a terminal or the browser agent, I want the same choices, and I want destructive steps to wait for me. | Run `visualizer -p` with a type and answers. Separately, call hand off over MCP.                                  |

The independent check is the way to test the story alone. This document does not record a run of those steps.

## S1 Hand off a spec

| Id    | Name               | Given                                              | When                                     | Then                                                                                          |
| :---- | :----------------- | :------------------------------------------------- | :--------------------------------------- | :-------------------------------------------------------------------------------------------- |
| S1.R1 | Ready handoff      | A type is picked and every question has an answer. | The person reviews and hands off.        | The pane says it is handed off and offers copy and download.                                  |
| S1.R2 | Review too early   | No type is picked.                                 | The person reviews.                      | The stage stays on composing and says to pick a type first.                                   |
| S1.R3 | Hand off too early | A type is picked and the stage is still composing. | The person hands off.                    | The stage stays and says to review first.                                                     |
| S1.R4 | Agent suggestion   | An agent suggested an answer.                      | The person has not pressed Confirm.      | That suggestion is absent from the handoff.                                                   |
| S1.R5 | Start over         | The board is handed off.                           | The person runs start over and confirms. | The stage returns to composing. The answers stay.                                             |
| S1.R6 | Clear              | The board is handed off.                           | The person presses Clear session.        | The board becomes empty. Undo can restore it. After nine seconds the Undo control is removed. |

S1.R5 and S1.R6 are different actions. Start over is a flow event. Clear replaces the snapshot.

## S2 Keep the words as words

| Id    | Name            | Given                                                                                             | When                                     | Then                                          |
| :---- | :-------------- | :------------------------------------------------------------------------------------------------ | :--------------------------------------- | :-------------------------------------------- |
| S2.R1 | Unmatched words | The text is a new sentence.                                                                       | The person sends it from the start dock. | The type is still unset.                      |
| S2.R2 | Exact example   | The words equal one example idea.                                                                 | The person sends them.                   | That example opens.                           |
| S2.R3 | Bad file        | The file is an eleventh file, or its kind is outside text, image, audio, PDF, Markdown, and JSON. | The person attaches it.                  | The idea says why and does not keep the file. |
| S2.R4 | Lost file       | A file was attached and the tab reloads.                                                          | The board is restored.                   | The attachment is marked lost.                |

## S3 Come back to a board

| Id    | Name         | Given                                                | When                             | Then                                                     |
| :---- | :----------- | :--------------------------------------------------- | :------------------------------- | :------------------------------------------------------- |
| S3.R1 | Typed board  | A type is picked.                                    | The person returns to the start. | The project is listed.                                   |
| S3.R2 | Untyped idea | The board has words and no type.                     | The person leaves.               | No project is kept.                                      |
| S3.R3 | Corrupt save | A saved board is a payload this version cannot read. | The tab reloads.                 | The saved payload is removed and the board starts empty. |
| S3.R4 | Too big      | The browser refuses to store the snapshot.           | The board tries to save.         | The status tells the person to remove a picture.         |

## S4 Run an agent on this machine

| Id    | Name             | Given                                                                              | When                                             | Then                                                                                                                                                                  |
| :---- | :--------------- | :--------------------------------------------------------------------------------- | :----------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S4.R1 | Runner missing   | The page is not served by `visualizer start`.                                      | The panel opens.                                 | It says to start the app that way.                                                                                                                                    |
| S4.R2 | Busy turn        | A turn is running.                                                                 | Another prompt is sent.                          | The server says the agent is still working and returns 409.                                                                                                           |
| S4.R3 | Closed session   | The session flag `follow()` is `closed`.                                           | A follow-up is sent.                             | The server says to start a new one and returns 409. It does not start one by itself.                                                                                  |
| S4.R4 | Idle close       | A finished session can continue, and it stays idle, or the last SSE client leaves. | Ten minutes pass.                                | The route stops that runner and sets the idle flag. `follow()` then returns `closed`. Closed is a session flag. The saved graph stays in `ended`.                     |
| S4.R5 | Picture miss     | The screenshot function throws.                                                    | Verification asks for a picture.                 | The session status is `failed`. The verification step status is `failed`. The log matches "not captured". A follow-up prompt is accepted while the thread stays open. |
| S4.R6 | Supervised       | The mode is Supervised and the session is idle.                                    | The agent wants a change that needs permission.  | The runner classifies the request. The Agent panel stays on the connect sidebar.                                                                                      |
| S4.R7 | Run again failed | A start request throws after an ended run.                                         | `/runner/start` fails.                           | The runner is cleared. This outcome is inferred from the start failure path. The Agent panel no longer shows Run again.                                               |
| S4.R8 | Agent switch     | Historical: the Agent panel once offered an Agent control while ready or ended.    | The person picks another harness before Connect. | The connect sidebar posts `/runner/start` for the selected harness. The saved Stately graph has no edge for the retired switch control.                               |

## S5 Drive the same board from outside

| Id    | Name            | Given                                                   | When                                       | Then                                                                   |
| :---- | :-------------- | :------------------------------------------------------ | :----------------------------------------- | :--------------------------------------------------------------------- |
| S5.R1 | Open gaps       | A question is unanswered.                               | `visualizer -p` runs.                      | It prints the open ids and exits 2.                                    |
| S5.R2 | Closed board    | Every required choice is made.                          | `visualizer -p` runs.                      | It prints the handoff and exits 0.                                     |
| S5.R3 | MCP hand off    | The stdio server is running.                            | An agent calls hand off.                   | The board state is unchanged. The reply says a person must confirm it. |
| S5.R4 | WebMCP hand off | The browser tools are registered.                       | An agent calls hand off, reset, or delete. | The page asks. No leaves the board unchanged.                          |
| S5.R5 | Loopback        | A request names a host other than this loopback server. | The request arrives.                       | The check refuses it.                                                  |

## A2UI surfaces over AG-UI

A2UI/AG-UI is core.

This requirement comes from F8 in the handoff spec. The code that carries it is [packages/runner/src/agui.ts](../../packages/runner/src/agui.ts) and [packages/sdk/src/surfaces.ts](../../packages/sdk/src/surfaces.ts).

| Id    | Name                        | Given                                              | When                                          | Then                                                                                                            |
| :---- | :-------------------------- | :------------------------------------------------- | :-------------------------------------------- | :-------------------------------------------------------------------------------------------------------------- |
| F8.R1 | Surface on the event stream | An agent event has type `A2UI_SURFACE`.            | The runner translates the event.              | The stream carries an AG-UI `CUSTOM` event named `a2ui_surface`, and the value is that surface.                 |
| F8.R2 | Envelope                    | A payload claims to be a surface.                  | The SDK validates it.                         | The envelope type must be `A2UI_SURFACE`, with a surface id, a root id, and at least one node.                  |
| F8.R3 | Catalog actions             | A surface renders in the sidebar or on the canvas. | The person or the agent uses a control on it. | The control acts through SDK operations. The handoff spec states this rule. The catalog lives in `surfaces.ts`. |

F8 stays in force. These rows do not weaken it, remove it, or move it to the side.

## Known gaps in the saved graphs

The graphs in [statecharts/](statecharts/) match the saved Stately models. The gaps below are in those models. The Stately models were not edited.

| Id  | Gap                                                                                                                                                                                                                                                                                                                           |
| :-- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Local agent run has no agent-switch edge. The Agent panel now selects a harness before Connect in `apps/web/src/features/runner/RunnerPanel.tsx`. A failed switch is inferred from the start failure path.                                                                                                                    |
| R2  | The ten-minute close is a self-loop on `ended` in the saved graph. In the runner, `noteIdle` sets a flag and `follow()` returns `closed`. Closed is a session flag.                                                                                                                                                           |
| R3  | "Run again failed" is inferred from the start failure path. It is not a test that presses Run again.                                                                                                                                                                                                                          |
| R4  | Board stage includes `cleared` and `undo`. Those live in `App.tsx` UI state. `boardMachine` has no `cleared` state. Board stage also leaves out the `assist` and `acp` regions of `boardMachine`. Board stage is the user-visible stage, not the full `boardMachine`. See [docs/design/UI-STATES.md](../design/UI-STATES.md). |
| R5  | `simulate_machine` treats guards as false, so a guarded path does not run in that tool. Only unguarded paths are reported as simulated. See [statecharts/checks.md](statecharts/checks.md).                                                                                                                                   |
| R6  | Rules that need a question, a closed flag, or an event the checker cannot isolate stay `not-checked`. The checker outcomes are in [statecharts/checks.md](statecharts/checks.md).                                                                                                                                             |

## Out of this checkout

The handoff spec still names these. The cited sources in this revision do not implement them.

| Item                                                     | What the sources show                                         |
| :------------------------------------------------------- | :------------------------------------------------------------ |
| Hosted account                                           | The handoff spec parks the hosted tier.                       |
| Language picker                                          | Settings offers theme and model id.                           |
| Import a handoff back onto the board                     | No import operation is in the cited command list.             |
| Live provider status on Connections                      | The sheet exists. No status reader is in the cited sources.   |
| Canvas scene export or load                              | Those canvas actions are off.                                 |
| Open pull requests for the idea being designed           | The link is a fixed repository pulls URL.                     |
| Shared state between the browser board and the MCP board | `visualizer start mcp` keeps its own state on standard input. |
