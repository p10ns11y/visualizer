# In my words and the start reason

There is no hosted preview or production URL for this repository. All numbers and frames come from local production builds, 7 Dec 2026, Europe/Stockholm.

Before is `main` (`55f4aa1`, the handoff and time-to-value guards). After adds In my words and the start reason. Desktop is 1280×800; narrow is 390×844 and 360×844.

## Time to value

`node scripts/ttv/first-run.mjs <base-url>`, one warm run then three measured runs, 1280×800, Website, Just me, Nothing yet, A page, each visible Decided, Start through done, Download.

| Build | Warm | ms (3 warmed runs) | Median | Clicks |
| --- | --- | --- | --- | --- |
| main (`55f4aa1`) | 1880 | 1821, 1821, 1809 | 1821 | 10 |
| this branch (`854b3a0`) | 1852 | 2001, 1863, 1847 | 1863 | 10 |

Clicks stayed at 10 and steps at 4. No step, delay or confirmation was added. The committed baseline in `scripts/ttv/baseline.json` was retimed from 2304 ms (taken on `800df0c`) to 1821 ms on current main, with the same 1000 ms slack. The branch median is 42 ms above main and well inside that slack. A later docs-and-evidence commit on this branch does not change that path.

## Determinism

The same answers give identical handoff bytes. The default-path digest stays `5e97d0e38eb59ab91b61311b7bef93e654996cdfdf7c9201a151572ed839c970`. The hard-problem subset digest stays `8157d97446b6a3abca3b68f8ae6c923d54af9ed655081c507ed78de4d2aebac6`. `words` appears only when a choice is `own` and the note is non-empty. `by`, `seq` and `when` stay out of the hash. The text and order fixture asserts left waiting in the earlier handoff work now run.

## Enhance models, don't replace them

Each answer is one record `{card, choice, note, by, seq}`. In my words is choice `own`. Agents set a value and press Start through the same API as the UI, and Start is refused until What has a preset or a non-empty note. XState stays the only state owner.

## SDK examples mirrored

Pinned at commit `8285d3442736d1a6d26a31c2f34d5672a5e254be` (the `@ui-sdk/react@0.1.0-beta.24` tag). See [CREDITS.md](../../../CREDITS.md).

- Choice cards: [choice-card.tsx](https://github.com/vercel-labs/ui/blob/8285d3442736d1a6d26a31c2f34d5672a5e254be/examples/components/radio/react/choice-card.tsx) and [Radio, Choice Card](https://ui-sdk.dev/docs/react/components/radio#choice-card).
- Held Start: [focusable-when-disabled.tsx](https://github.com/vercel-labs/ui/blob/8285d3442736d1a6d26a31c2f34d5672a5e254be/examples/components/button/react/focusable-when-disabled.tsx).

## Borrowed from other products

Nothing. No idea, wording, flow, code or asset was taken from Kody, T3 Code or Orca, so they have no CREDITS entry beyond the statement above.

## What changed on screen

- Each of What, Who, Hold and Reach has an In my words option after the presets. Picking it opens a textarea with no tight cap. The field scrolls into view (`block: nearest`, instant under reduced motion).
- The preview quotes the person's own text back.
- Start stays held, with the line "Answer What to start.", until What has a preset or non-empty text. The button uses `aria-disabled` and `aria-describedby`. Stop and Reset stay allowed.
- Choice cards are 44 px targets. Selected state is a 2 px teal border, an inset ring, bold text, and a radio indicator, not colour alone.
- Keyboard uses the native SDK radio keys (arrows and Space). Home, End and Enter are not used. On a narrow screen, arrow past the last option still steps to the next question.
- At 1280×800 the question panel has no internal scroll while idle. With the textarea open the panel can scroll by about 45 px; the field is scrolled into view so it is not hidden.

The start reason is the one line "Answer What to start.", set in 12 px type. It stays on one line at 1280, 390, 360 and 320. Clearance above the steps track is 5 px at 1280 and 2 px on the narrow widths. A 4 px reserved gap under the topbar at 720 px and below stays when the reason disappears, so the steps do not shift.

Playwright `tests/design/in-my-words.spec.ts` checks the 44 px targets, selection not by colour alone, axe at 1280, 390 and 360, the start reason, an agent Start refused until What is set, a still note reveal under reduced motion, the full-width note on narrow screens, and that the reason does not meet the steps, hairline, or progress track.

## Narrow field width

On 7 Dec 2026, Europe/Stockholm, a later pass moved the note field out of the chip row so it takes the full question width. Before/after widths for "A calm tool for a small studio":

| Width | Field before | Field after | Share of the question |
| --- | --- | --- | --- |
| 390 | 66 px | 366 px | 18% → 100% |
| 360 | 66 px | 336 px | 20% → 100% |
| 320 | 66 px | 296 px | 22% → 100% |
| 1280 | 326 px | 326 px | 100% (unchanged) |

At 320 the mockup frame grew from 10 px tall to 98 px, and the selected chip is no longer clipped.

## Frames

| Scene | 1280 before | 1280 after | 390 before | 390 after | 360 before | 360 after | 320 before | 320 after |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Asking, idle | [before](./before-1280-idle.png) | [after](./after-1280-idle.png) | [before](./before-390-idle.png) | [after](./after-390-idle.png) | [before](./before-360-idle.png) | [after](./after-360-idle.png) | [before](./before-320-idle.png) | [after](./after-320-idle.png) |
| In my words | — | [after](./after-1280-own.png) | — | [after](./after-390-own.png) | — | [after](./after-360-own.png) | — | [after](./after-320-own.png) |

Main has no In my words option, so there is no before frame for that scene.

## Video

[in-my-words-start.webm](./in-my-words-start.webm): pick In my words, type a short sentence, Start becomes available and is pressed (about 5 s at 1280×800, 422 KB).
