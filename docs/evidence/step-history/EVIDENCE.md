# Step history evidence

There is no hosted preview or production URL for this repository. All numbers and frames come from local production builds, 7 Dec 2026, Europe/Stockholm.

Before is `main` (`800df0c`, persist session). After adds go-back-to-any-step. Desktop is 1280×800; narrow is 390×844.

## Time to value

`node scripts/ttv/first-run.mjs <base-url>`, three runs each, 1280×800, Website, Just me, Nothing yet, A page, each visible Decided, Start through done, Download.

| Build | ms (3 runs) | Clicks |
| --- | --- | --- |
| main (`800df0c`) | 2388, 2277, 2273 | 10 |
| this branch | 1826, 1821, 1806 | 10 |

Clicks did not rise and no step, delay or confirmation was added. The faster time comes from `--dur-stage` moving from 380 ms to 240 ms, which is the rubric's 150 to 250 ms band. Four step changes sit on that path.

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

- A step bar under the header: a thin Progress track and one chip per step already reached. The current chip carries `aria-current="step"`. Steps never reached are not rendered. Start's behaviour is unchanged.
- On a step change, focus moves to the stage heading.
- Browser Back and Forward move between steps and keep answers, design, tools and the event log.
- A small "Saved" mark fades in after a successful write and out again; it does not hold up input and is instant under reduced motion.
- Reload keeps the trail.
- Clear session still resets in place. It also resets the step stack. Any stage action (Start, or a return-step click) ends the Undo window, so Undo cannot restore the cleared session.

Playwright checks, wide and narrow, include off-step controls: at each of the five stages only the return controls for steps already reached are rendered, none for later steps, and exactly one chip is current. After going back, only reached steps can be returned to.

## Frames

| Scene | 1280 before | 1280 after | 390 before | 390 after |
| --- | --- | --- | --- | --- |
| Asking | [before](./step-history-asking-wide-before.png) | [after](./step-history-asking-wide-after.png) | [before](./step-history-asking-narrow-before.png) | [after](./step-history-asking-narrow-after.png) |
| Answered | [before](./step-history-answered-wide-before.png) | [after](./step-history-answered-wide-after.png) | [before](./step-history-answered-narrow-before.png) | [after](./step-history-answered-narrow-after.png) |
| Editing | [before](./step-history-editing-wide-before.png) | [after](./step-history-editing-wide-after.png) | [before](./step-history-editing-narrow-before.png) | [after](./step-history-editing-narrow-after.png) |
| Done | [before](./step-history-done-wide-before.png) | [after](./step-history-done-wide-after.png) | [before](./step-history-done-narrow-before.png) | [after](./step-history-done-narrow-after.png) |

Back to editing from done: [1280](./step-history-back-to-editing-wide-after.png), [390](./step-history-back-to-editing-narrow-after.png).

## Video

[step-history-back-and-forward.webm](./step-history-back-and-forward.webm): answer, Start twice, go back to asking with the step bar, browser Back, Forward, reload keeps the trail (about 9 s at 1280×800).
