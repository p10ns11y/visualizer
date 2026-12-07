# Critical flows

```mermaid
flowchart LR
  screen[One screen] --> coreTest[Core test]
  screen --> pageTest[Page test]
  questions[Questions] --> preview[Preview]
  preview --> cards[Gap cards]
  preview --> edit[Edit]
  edit --> tools[Tools]
  tools --> handoff[Export]
```

## CF-01 Stage view and event log

The page shows one screen. The view map supplies the current stage. A stage change moves focus to the stage heading. Gem bursts are not on the resting screen. An agent act marks the change source for 760 ms. A control used inside that window is logged as the agent, and one after it as the human. Select, settle, and press mark the control named by the tool step. Advanced mode adds one later control. The control reads later, and opening it shows the picked tools and whether a model id is set. The mode toggle sits in Settings, along the bottom on a narrow screen. The log starts empty. The strip stores the latest 200 lines and shows the latest 20. On a wide window the strip stays one row, and the newest line sits fully inside that row. A width change keeps that line inside the row. Start, Pause, Stop, Reset, and the mode toggle append a line only when the machine takes the event. An answer appends `answered` plus the value. Decided appends `settled` plus the decision. Reset after done returns to asking and keeps the mode. The asking stage shows no building or done paper. The page does not scroll. Reload restores the current work. Clear session clears the saved work and returns to empty asking.

Test: `CF-01` in `packages/core/src/critical-flows.test.ts`, and the render in `apps/web/src/critical-flow.dom.test.tsx`. Persistence and Clear session are in that same page test, `packages/core/src/persist/session.test.ts`, and `tests/design/persist-session.spec.ts`. Events before the next paint are in `apps/web/src/send-lost-update.dom.test.tsx`. The newest line inside the strip is `tests/design/log-newest.spec.ts`. The later control is `tests/design/label-fit.spec.ts`. The map and the WebMCP wiring are in `packages/core/src/view/map.test.ts` and `apps/web/src/agent.dom.test.tsx`.

## CF-02 Questions, preview, and gap cards

The asking view fills the height. Questions sit on the left and the preview on the right, and the preview grows. On a narrow screen the frame sits under the controls and takes the leftover height, one question sits under the frame, and the gap row sits under that question. Prev, the step count, and Next sit in a bottom row under the log, and that row does not cover the question. The event log is a short strip. On a wide screen that strip stays one row and the newest line sits fully inside it. On a narrow screen it keeps one line until earlier lines are opened. Each what answer has one wireframe. Gap cards stay for the decisions the answers require. An open card reads Open. A settled card stays and reads Settled, without the open reason. The resolve wash ends on the settled surface. The first answer's chips start at the selected chip. The last card's chips start at that card. The stage line is the one place the stage is written. A gem marks the stage, each log line, and each open decision. Each question also has an In my words choice. Picking it opens a textarea; the preview quotes that text back. Start stays held, with a one-line reason, until What has a preset or non-empty text, and agents follow the same rule. Teal fills Start and the selected outline only.

Test: `CF-02` in `packages/core/src/critical-flows.test.ts` and `apps/web/src/critical-flow.dom.test.tsx`. Own words and the start reason are `packages/core/src/ask/words.test.ts` and `apps/web/src/in-my-words.dom.test.tsx`. The step bar is `apps/web/src/ui/question-stepper.dom.test.tsx`. Templates and rules are `packages/core/src/ask/templates.test.ts` and `packages/core/src/ask/gaps.test.ts`. The narrow and wide Chromium matrix is `pnpm test:design`.

## CF-03 Edit, gap cards, and tools

Editing selects a wireframe element in the preview, moves it with the pointer or the keyboard, and opens its page in the app. A wire-board label stays on one line, and the full text stays visible. Enter or Space opens the focused page. The move hint sits under the questions. On a 390 px window the mockup scales into the leftover height, one question shows, and the move hint stays on that screen. Changing what drops the previous template and clears settled. Gap cards recompute from the answers and the design. Decided settles one and leaves the card on screen, reading Settled, without the open reason. Choosing tools records a preset in that same column and can be left with Start. A pressed tool chip uses the same tint, teal text, teal border, and dot as a selected question chip. On that same narrow window the mockup stays inside the viewport and the tool controls stay on the screen. Building lists each part of the current design. A moved part shows its place. An opened page and a chosen tool stay on that plate. There is no Build control. Pause keeps the parts and marks the plate paused. Start returns to live, and another Start reaches done. While the editing view or the tools view is still loading, the stage keeps that box and shows one quiet loading line. Reset keeps the answers and the mode, and clears the design, the tool picks, and the model id. A move or a page does not add a log line.

Test: `CF-03` in `packages/core/src/critical-flows.test.ts` and `apps/web/src/critical-flow.dom.test.tsx`. The plate is `packages/core/src/view/build-plate.test.ts` and `apps/web/src/build-view.dom.test.tsx`. The on-screen fit is `tests/design/building-stage.spec.ts`. Design edits are `packages/core/src/edit/design.test.ts`. Tool presets are `packages/core/src/tools/presets.test.ts`. The loading line is `tests/design/stage-hold.spec.ts`. The wire-board lines and the tool-chip paint are `tests/design/label-fit.spec.ts`.

## CF-04 Export

Done shows one JSON of the answers, the design, and the tool choices. When a card is answered in own words, a `words` map sits beside the preset id; empty notes are omitted, and `by`, `seq` and `when` stay out of the hash. The default-path and hard-problem subset digests stay `5e97d0e38eb59ab91b61311b7bef93e654996cdfdf7c9201a151572ed839c970` and `8157d97446b6a3abca3b68f8ae6c923d54af9ed655081c507ed78de4d2aebac6`. The model field is `"unset"` when none is chosen, and the chosen id when one is set. When that JSON is taller than the block, the block scrolls and a shadow marks the hidden lower edge. After the scroll, the last key sits fully inside the block. Copy and download stay on this page. The export makes no model call and no network call. Snapshot and query read that JSON. Reset clears the model id. Changing what clears settled.

Test: `CF-04` in `packages/core/src/critical-flows.test.ts` and `apps/web/src/critical-flow.dom.test.tsx`. The shape is `packages/core/src/handoff/export.test.ts`. The on-screen block is `tests/design/handoff-read.spec.ts`. The view coverage check is in `packages/core/src/view/map.test.ts`.


## CF-05 Persistence and Clear session

The current work is saved under the versioned `sessionStorage` key `visualizer:state:v1` through `createSessionStorage`. A reload in the same tab restores the stage, the mode, the motion, the answers, the design, the tool picks, and the model id. Answers are stored as decision records `{card, choice, note, by, seq}`. A missing key, corrupt JSON, an unknown version, an old string-form answers map, or a saved stage that its answers and log do not support (done or building with no answers, a log that does not end at the stage) is ignored and the key is removed, and the screen starts empty. The saved event log is cut to the newest `eventLogLimit` entries on read and on write. Clear session is not rendered while the session is empty. It appears only at done, beside Copy and Download, never during a build. It resets the screen in place without a remount or a confirmation, and returns to empty asking in simple mode. Focus moves to Undo. A fixed status, `role="status"` with `aria-live="polite"`, reads Session cleared. and offers Undo; it takes no layout space, lasts nine seconds, waits while the pointer is over it or Undo has keyboard focus, and ends on Escape or the first answer. Undo restores a snapshot taken from the live state, so it works when storage refuses writes, and moves focus to the stage heading. When a write fails the same status reads Not saved in this browser. Reset after done still keeps the answers and the mode.

Test: `packages/core/src/persist/session.test.ts`, the persistence cases in `apps/web/src/critical-flow.dom.test.tsx`, and `tests/design/persist-session.spec.ts`.

`pnpm verify:formal` checks that every flow state is reachable and that no non-final state is a deadlock. `pnpm test:mbt` walks `getSimplePaths` and covers every transition. Commands are in [`TEST-SUITE.md`](TEST-SUITE.md).
