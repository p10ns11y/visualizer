# UI states

This file maps every state machine in the web app: the explicit ones and the ones hidden in `useState`. Each bug below was reproduced in the browser at 1170 × 1217.

## Board (explicit, `packages/sdk/src/machine.ts`)

```mermaid
stateDiagram-v2
  state flow {
    [*] --> composing
    composing --> reviewing: REVIEW [type picked]
    reviewing --> composing: EDIT
    reviewing --> handedOff: HANDOFF
    handedOff --> composing: EDIT / RESET
  }
```

## Side panel (was two booleans, now one state)

Before the fix, `sidebarOpen × agentOpen` gave four combinations for three real states. The fourth, (closed, agent), stayed hidden: the next Questions press reopened the agent panel, not the questions.

```mermaid
stateDiagram-v2
  [*] --> none: no type
  none --> questions: pick type / Questions
  questions --> none: Questions / Esc
  questions --> agent: Agent
  agent --> questions: Questions
  agent --> none: Agent / Esc
```

## Agent connect sidebar (client view of the local harness)

The Agent panel stays on the connect sidebar. It lists Grok, Claude Code, Claude Agent, and Gemini with PATH status (`Ready` or `Not installed`), shows the spawn-command preview, and offers one Connect button. Session run, permission tabs, Run again, and agent switching live on the runner, not in this panel. Listing never starts ACP.

```mermaid
stateDiagram-v2
  [*] --> checking
  checking --> offline: /runner/agents fails
  checking --> choose: agents listed, no session
  choose --> connecting: Connect
  connecting --> connected: /runner/start succeeds
  connecting --> choose: start fails
```

## Voice dock capture

`voiceDockMachine` owns mute, consent, loading, and close. Capture itself is a side effect of `(open, state, muted, engine)`:

- `awaitingConsent`, `loading`, muted, closed, or error: no live microphone.
- A late `getUserMedia` or warmup result is discarded when the generation changed.
- Zen mode unmounts `BoardDock` / `VoiceDock` and stops both dock capture and `useVoiceCommands`.

## Command confirm (voice and typed)

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> pending: op that asks first (hand off, reset, delete)
  pending --> idle: yes / applies
  pending --> idle: no / cancelled
  pending --> idle: board changed elsewhere / dropped
```

## Board box

```mermaid
stateDiagram-v2
  [*] --> empty
  empty --> words: typing
  words --> pill: a command and a space
  empty --> menu: slash
  menu --> pill: pick one
  menu --> words: Esc
  pill --> words: Backspace on the pill
  words --> empty: Enter adds a note
  pill --> empty: Enter runs it
```

## Runner lifecycle (model-checked)

Stately found four sequences that broke a rule. Each is now a test in `packages/runner/src/acp.test.ts`, and `lifecycle.model.test.ts` runs random command sequences against the same rules.

| Rule                                 | Broken by                                 | Fix                                     |
| ------------------------------------ | ----------------------------------------- | --------------------------------------- |
| A stopped run stays stopped          | stop, then the process exits              | `#stopping` makes exit report `stopped` |
| The panel shows the current run      | a new start while the old run still emits | broadcast only from the current runner  |
| One turn at a time                   | prompt while running                      | `409` until the agent is done           |
| A failed start leaves nothing behind | start fails                               | runner stopped and cleared, `502`       |

## Bugs found

| #   | Where           | Bug                                                                                    | Fix                                                                                     |
| --- | --------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 1   | Side panel      | Questions can't be reached while the agent panel is open, and `aria-expanded` is wrong | One `panel` state                                                                       |
| 2   | Runner          | "Send the handoff" is enabled after a run ends and does nothing                        | Retired run controls left the Agent panel; Connect is the remaining start action        |
| 3   | Runner          | Mode can change after a run ends                                                       | Permission tabs left the Agent panel; the runner still rejects a mode change while busy |
| 4   | Runner          | A finished run survives a reload with no way to clear it                               | `POST /runner/clear`                                                                    |
| 5   | Runner          | Mode buttons wrap to two lines                                                         | One segmented row, short labels                                                         |
| 6   | Runner          | The raw status word ("finished") is shown                                              | Plain sentence per state                                                                |
| 7   | Canvas head     | The caption is crushed to 0 px and the sheet tabs cover Board/Code/Preview             | Lead and tabs share a grid; tabs scroll sideways                                        |
| 8   | Inputs          | Two text boxes, two mics, two status lines                                             | Commands go through the one idea box                                                    |
| 9   | Inputs          | Undo shows under the idea box, apart from the reply it undoes                          | One status line with Undo                                                               |
| 10  | Command confirm | Yes/No stays up after the board changes elsewhere                                      | Dropped when the board changes                                                          |
| 11  | Top bar         | "Reviewing Review", "Handed off Handoff"                                               | Log label hidden when it repeats the stage                                              |
| 12  | Touch           | A blanket 44 px `!important` floor bloats every button                                 | Sizes from `@media (pointer: coarse)` tokens                                            |
| 13  | Agent panel     | Can't switch agents once one is picked                                                 | Connect sidebar selects a harness before Connect                                        |
| 14  | Agent panel     | Event stream left open after the panel closes                                          | Closed flag in the effect                                                               |
| 15  | Canvas          | A small freehand sheet opens at 3000%                                                  | Fit capped at 100%                                                                      |
| 16  | App sheet       | Reload deletes example boxes, shapes, screens and pictures                             | Only leaked template labels are dropped                                                 |
| 17  | Start           | Back keeps only the prompt; the board is lost                                          | Projects list on the start screen                                                       |
| 18  | Mermaid dialog  | Excalidraw purple and italic links                                                     | Gem tokens reach Excalidraw's modal container                                           |
| 19  | Add menu        | Opens upward past the top of the window and scrolls                                    | Opens below when there is room; unfinished sources and the duplicate type list removed  |
| 20  | Canvas tabs     | Rapid Questions / Agent / Projects switches jiggled the canvas                         | Overlay drawers; toggles skip `getComputedStyle` and keep a 0 px canvas delta           |
| 21  | Freehand image  | Image picker left the cursor in placement mode                                         | Skip item commits while placement is pending; `addFiles`; reset tool to selection       |
| 22  | Confirm modal   | Blocking confirms sat below and right of center                                        | `fixed inset-0 m-auto h-fit`; backdrop blocks background clicks                         |
| 23  | System export   | Downloaded SVG dropped the selected style and had no Mermaid                           | Resolve preset/appearance tokens; keep machine-readable groups; export `.mmd`           |
