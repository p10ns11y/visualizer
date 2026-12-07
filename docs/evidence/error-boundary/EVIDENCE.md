# Error boundary and a focusable handoff pre

There is no hosted preview or production URL for this repository. All numbers and frames come from a local production build on 7 Dec 2026, Europe/Stockholm. Desktop is 1280×800; narrow is 390×844, 360×740, and 320×568. The box-local preview is `http://127.0.0.1:47170/`.

Before is `main` (`371c9ba`, In my words and a start reason). After adds a whole-app error boundary, a boundary around each lazy view, a catch for a `HandoffSchema` throw on export, and a focusable handoff `<pre>`.

## Time to value

`pnpm test:ttv` against the committed baseline in `scripts/ttv/baseline.json`.

| Build | Median | Runs (ms) | Clicks | Steps |
| --- | --- | --- | --- | --- |
| baseline (`371c9ba`) | 1821 | (committed) | 10 | 4 |
| this branch | 1850 | 1850, 1838, 1914 | 10 | 4 |

Clicks stayed at 10 and steps at 4. The budget is 2821 ms (1821 plus 1000 ms slack). The branch median is 29 ms above the baseline and inside that slack.

## Determinism

The default-path digest stays `5e97d0e38eb59ab91b61311b7bef93e654996cdfdf7c9201a151572ed839c970`. The hard-problem subset digest stays `8157d97446b6a3abca3b68f8ae6c923d54af9ed655081c507ed78de4d2aebac6`.

## What changed on screen

- A forced throw shows the line "Something went wrong." and a SDK Reload button. Reload remounts the app and keeps the saved session.
- A rejected lazy-view import shows the same line and a SDK Retry button. Retry re-imports the chunk. If that import still fails, the app Reload runs.
- A `HandoffSchema` throw at export shows the same line in the done view, never a white screen.
- The handoff `<pre>` has `aria-label="Handoff"`, `tabindex="0"`, and `role="region"`. The preview `.wire` is also a focusable region, so axe at 360×740 no longer reports `scrollable-region-focusable` on that frame.

The design spec records the pre check both ways: a test-only `max-height` makes the pre scroll; with the attributes axe is clean for that rule, and without them it reports `scrollable-region-focusable` on the pre. Product CSS is unchanged for that proof.

## Targets

`.error-panel [data-slot=button]` is `min-height: 44px; min-width: 44px`. Measured clickable boxes (`getBoundingClientRect`) on 7 Dec 2026, Europe/Stockholm, after the fix:

| Width | Reload | Retry |
| --- | --- | --- |
| 1280 | 71×44 | 61×44 |
| 390 | 71×44 | 61×44 |
| 320 | 71×44 | 61×44 |

`.error-panel` uses the paper surface (`rgb(243, 237, 228)`), so a view transition cannot show the outgoing preview through the copy.

## Text fit and overlap

On 7 Dec 2026, Europe/Stockholm, the error copy and Reload button were measured at 1280, 390, 360, and 320. The copy stays on one line. The button does not overlap the copy, and the page does not overflow. On the done view, Copy, Download, and Clear session do not overlap the pre. At 320×568 the done page is 108 px taller than the viewport because the narrow layout lets the screen grow; there is no control overlap.

## Frames

| Scene | 1280 | 390 | 360 | 320 |
| --- | --- | --- | --- | --- |
| Forced throw, Reload | [error](./error-1280.png) | [error](./error-390.png) | [error](./error-360.png) | [error](./error-320.png) |
| Done, focusable pre | [done](./done-1280.png) | [done](./done-390.png) | [done](./done-360.png) | [done](./done-320.png) |

## Video

[retry-reload.webm](./retry-reload.webm): a forced throw, Reload, then a rejected edit-view import and Retry, which restores the editing view (1280×800, 591 KB).
