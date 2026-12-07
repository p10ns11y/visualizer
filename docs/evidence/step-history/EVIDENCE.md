# Step history evidence

There is no hosted preview or production URL for this repository. All numbers and frames come from local production builds, 7 Dec 2026, Europe/Stockholm.

Before is `main` (`800df0c`, persist session). After adds go-back-to-any-step. Desktop is 1280×800; narrow is 390×844.

## Time to value

`node scripts/ttv/first-run.mjs <base-url>`, five alternating runs each, 1280×800, Website, Just me, Nothing yet, A page, each visible Decided, Start through done, Download.

| Build | ms (3 runs) | Clicks |
| --- | --- | --- |
| main (`800df0c`) | 2351, 2320, 2365, 2316, 2292 (median 2320) | 10 |
| this branch | 1800, 1858, 1857, 1805, 1916 (median 1857) | 10 |

Clicks did not rise and no step, delay or confirmation was added. The faster time comes only from `--dur-stage` moving from 380 ms to 240 ms, which is the rubric's 150 to 250 ms band; main with that rule alone runs 1926 ms. Four step changes sit on that path.

## Determinism

The same answers give identical handoff bytes. `packages/core/src/persist/session.test.ts` saves, restores, goes back, and compares the handoff bytes; the default path digest stays `5e97d0e38eb59ab91b61311b7bef93e654996cdfdf7c9201a151572ed839c970`. `apps/web/src/step-history.dom.test.tsx` repeats it through the UI with two runs. The saved trail holds stage names and a position only, with no timestamps or random ids, and it is versioned (`StepTrailSchema`). A trail that does not match the restored stage is replaced by one rebuilt from the stage.

## Enhance models, don't replace them

Agents drive steps through the same control and the same `agent.act` path as the UI, under the same rules; the DOM test goes back with `agent.act` pressing the same Return control, and the log records the agent as the actor. XState stays the only state owner: going back builds a flow state at that stage with the same version and event log, and `createStepStack` only records which stages were reached.

## SDK examples mirrored

Pinned at commit `8285d3442736d1a6d26a31c2f34d5672a5e254be` (the `@ui-sdk/react@0.1.0-beta.24` tag).

- Undo stack: [undo-stack.tsx](https://github.com/vercel-labs/ui/blob/8285d3442736d1a6d26a31c2f34d5672a5e254be/examples/behaviors/react/undo-stack.tsx) and [Handle Changes, Undo](https://ui-sdk.dev/docs/core/kernel/handle-changes#undo). `createStepStack` wraps `createUndoStack`, records plain values, and a new step after going back drops the redo branch.
- State restoration: [Storage](https://ui-sdk.dev/docs/core/storage) and [storage.tsx](https://github.com/vercel-labs/ui/blob/8285d3442736d1a6d26a31c2f34d5672a5e254be/examples/behaviors/react/storage.tsx). The trail is saved with the session through `createSessionStorage`, parsed with Zod on read, and a `set()` that returns false is treated as a failed write.
- Orientation: [Progress](https://ui-sdk.dev/docs/react/components/progress) and [label.tsx](https://github.com/vercel-labs/ui/blob/8285d3442736d1a6d26a31c2f34d5672a5e254be/examples/components/progress/react/label.tsx). It backs the always-visible "you are here" marker.
- Motion: [animateIn](https://ui-sdk.dev/docs/core/behaviors/animate-in). The save mark uses `animateIn` and `animateOut`, opacity only, instant under reduced motion, and never sets `inert` on input.
- `createHistory` is not used. It is experimental and it restores control values rather than an XState snapshot.

## Borrowed from other products

Nothing. No idea, wording, flow, code or asset was taken from Kody, T3 Code or Orca, so there is no CREDITS entry.

## What changed on screen

- A step bar under the header: one 44 px row, reserved from the first frame, with the Progress track on its top edge, a visible "2 of 5" count and one chip per step already reached. Chips scroll sideways and snap, with faded edges, so the page never scrolls sideways at 320, 360, 375 or 390. The current chip carries `aria-current="step"`. Steps never reached are not rendered. Start's behaviour is unchanged.
- The trail stays when Start follows a go back with nothing changed. Changing an answer, a settled decision or a tool choice cuts the steps after the current one.
- After an answer, decision or tool change, a fixed status offers Undo for 9 s (hover and focus hold it, Esc dismisses it), and Ctrl or Cmd with Z does the same. It shifts nothing and has no toolbar button. `createEditStack` wraps `createUndoStack` with `structuredClone` snapshots; any stage action ends the window.
- Each history entry carries a session epoch that Clear raises. Browser Back to an older entry stays on the current stage and URL.
- Under 480 px the Saved mark is hidden. Saved appears only after a successful write in this page life, after a short pause in changes.
- Reduced motion skips the view transition entirely.
- On a step change, focus moves to the stage heading.
- Browser Back and Forward move between steps and keep answers, design, tools and the event log.
- A small "Saved" mark fades in after a successful write and out again; it does not hold up input and is instant under reduced motion.
- Reload keeps the trail.
- Clear session still resets in place. It also resets the step stack. Any stage action (Start, or a return-step click) ends the Undo window, so Undo cannot restore the cleared session.

Playwright `step-bar.spec.ts` measures the bar at 320, 360, 375, 390 and 1280, tall and short: same height and place on every stage, no overlap with any control, no sideways page scroll. The narrow matrix gap check subtracts the reserved bar height (the bar is 44 px where it was 24 px). Playwright checks, wide and narrow, include off-step controls: at each of the five stages only the return controls for steps already reached are rendered, none for later steps, and exactly one chip is current. After going back, only reached steps can be returned to.

## Frames

| Scene | 1280 before | 1280 after | 390 before | 390 after |
| --- | --- | --- | --- | --- |
| Asking | [before](./step-history-asking-wide-before.png) | [after](./step-history-asking-wide-after.png) | [before](./step-history-asking-narrow-before.png) | [after](./step-history-asking-narrow-after.png) |
| Answered | [before](./step-history-answered-wide-before.png) | [after](./step-history-answered-wide-after.png) | [before](./step-history-answered-narrow-before.png) | [after](./step-history-answered-narrow-after.png) |
| Editing | [before](./step-history-editing-wide-before.png) | [after](./step-history-editing-wide-after.png) | [before](./step-history-editing-narrow-before.png) | [after](./step-history-editing-narrow-after.png) |
| Done | [before](./step-history-done-wide-before.png) | [after](./step-history-done-wide-after.png) | [before](./step-history-done-narrow-before.png) | [after](./step-history-done-narrow-after.png) |

| Scene | 360 before | 360 after | 320 before | 320 after |
| --- | --- | --- | --- | --- |
| Asking | [before](./step-history-asking-narrow360-before.png) | [after](./step-history-asking-narrow360-after.png) | [before](./step-history-asking-narrow320-before.png) | [after](./step-history-asking-narrow320-after.png) |
| Answered | [before](./step-history-answered-narrow360-before.png) | [after](./step-history-answered-narrow360-after.png) | [before](./step-history-answered-narrow320-before.png) | [after](./step-history-answered-narrow320-after.png) |
| Editing | [before](./step-history-editing-narrow360-before.png) | [after](./step-history-editing-narrow360-after.png) | [before](./step-history-editing-narrow320-before.png) | [after](./step-history-editing-narrow320-after.png) |
| Done | [before](./step-history-done-narrow360-before.png) | [after](./step-history-done-narrow360-after.png) | [before](./step-history-done-narrow320-before.png) | [after](./step-history-done-narrow320-after.png) |

Undo status after a change: [1280](./step-history-undo-wide-after.png).

Back to editing from done: [1280](./step-history-back-to-editing-wide-after.png), [390](./step-history-back-to-editing-narrow-after.png).

## Video

[step-history-clear-edit-undo.webm](./step-history-clear-edit-undo.webm): answer and Start to done, Clear session, browser Back twice (stays on asking), answer again, Start twice, return to asking, change the answer (the later steps are cut and Undo appears), Undo (about 15 s at 1280×800).
