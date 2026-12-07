# Error boundary follow-up

There is no hosted preview or production URL for this repository. All numbers and frames come from a local production build on 7 Dec 2026, Europe/Stockholm. Desktop is 1280×800; narrow is 390×844, 360×740, and 320×568. The box-local preview is `http://127.0.0.1:47172/`.

Before is `main` (`19b4115`, the error boundary and a focusable handoff pre). After skips the in-flight view transition when the error panel mounts, fills the view column with an opaque paper shell, focuses Retry after a failed import, and drops an unused `ReloadContext` re-export.

## Time to value

`pnpm test:ttv` against the committed baseline in `scripts/ttv/baseline.json`.

| Build | Median | Runs (ms) | Clicks | Steps |
| --- | --- | --- | --- | --- |
| baseline | 1821 | (committed) | 10 | 4 |
| this branch | 1973 | 1975, 1973, 1900 | 10 | 4 |

Clicks stayed at 10 and steps at 4. The budget is 2821 ms (1821 plus 1000 ms slack). The branch median is inside that slack.

## Determinism

The default-path digest stays `5e97d0e38eb59ab91b61311b7bef93e654996cdfdf7c9201a151572ed839c970`. The hard-problem subset digest stays `8157d97446b6a3abca3b68f8ae6c923d54af9ed655081c507ed78de4d2aebac6`.

## What changed on screen

- A failed lazy-view import no longer leaves the outgoing asking or editing view around the copy. The panel fills `.view` immediately (paper `rgb(243, 237, 228)`), and any in-flight view transition is skipped.
- Focus lands on Retry, not the "editing · simple" heading. Reload still takes focus on a whole-app throw.
- An unused `ReloadContext` re-export is gone.

Measured immediately after Retry appeared, 7 Dec 2026, Europe/Stockholm:

| Width | Panel fills `.view` | Retry size | Focus |
| --- | --- | --- | --- |
| 1280 | yes (1232×582) | 61×44 | retry |
| 390 | yes (366×553) | 61×44 | retry |
| 360 | yes (336×449) | 61×44 | retry |
| 320 | yes (296×277) | 61×44 | retry |

## Text fit and overlap

The copy stays on one line. Retry does not overlap the copy. The page does not overflow at these widths. The same holds for the whole-app Reload panel.

## Frames

| Scene | 1280 | 390 | 360 | 320 |
| --- | --- | --- | --- | --- |
| Failed import, Retry (immediate) | [retry](./retry-1280.png) | [retry](./retry-390.png) | [retry](./retry-360.png) | [retry](./retry-320.png) |
| Forced throw, Reload | [throw](./throw-1280.png) | [throw](./throw-390.png) | [throw](./throw-360.png) | [throw](./throw-320.png) |

## Video

[retry-focus.webm](./retry-focus.webm): a rejected edit-view import, Retry is focused, then Retry restores the editing view (1280×800, 540 KB).
