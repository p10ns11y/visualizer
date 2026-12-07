# Done desktop fit: open cards sit above the log

Measured 7 Dec 2026, Europe/Stockholm, against a production preview of this branch. Base: main `9d90e73` (#61 squash). Layout only; goldens unchanged (`2cbd7dd0…`, `6537d6f5…`, `bf056805…`).

## Why the pre stayed 18rem

The short export is 254px tall. `18rem` is 270px (root 15px). Shrinking the pre enough to clear the log (~73px) would make that short export overflow its block and fail the existing test. The fix is to compact the open cards at ≥721px (same one-row Open + title + Decided treatment as on the phone) and tighten the gap, so the 18rem pre, the short-export test, the full-export overflow, and the pinned log all stay as they are.

## Measured at 1280×800, Done, three open cards

| | Before (main) | After |
| --- | --- | --- |
| Copy | 232.7–268.7 | 228.7–264.7 |
| Pre | 366–636, 270px, overflows | 362–632, 270px, overflows |
| Card row | 681–807.3 (9px past the viewport) | 661–717.1 |
| Titles | 712.3–732.7, cut by the log | 687.7–708.1, fully above the log |
| Decided | 758.3–794.3, under the log, `elementFromPoint` misses | 671–707, fully above the log, `elementFromPoint` returns the button |
| Log | 734–776 | 734–776, unchanged |
| Page scroll | 0 | 0 |

## Other widths

Before/after shots at 1280×800, 390×844, 360×740, 320×640 and 320×568 for Building and Done. Text-fit and overlap: 0 hits, no sideways scroll, no clipped labels. axe wcag2a/aa/21aa/22aa: 0 violations. Phone Copy stays at 286–330, in view, unchanged.

## Checks

- New Playwright test `tests/design/done-cards-above-log.spec.ts`: at 1280×800 each Decided button's box is inside the viewport and above the log, and `elementFromPoint` at its centre returns the button. Titles too. No page scroll. Existing short-export, full-export, log-newest and done-actions tests still pass.
- `check.mjs reference.json --decisions`: 0 violations. Goldens not re-recorded.
- TTV (warmed, 3 runs): head 1791, 1807, 1828 ms, median **1807 ms**, 10 clicks, 4 steps. Main (the #61 tree) 1921, 1886, 1822 ms, median **1886 ms**, 10 clicks, 4 steps. Budget 2821 ms.
- `STRICT_WORDING=1 scan-diff.sh` clean against main.

## Dogfood

One run used the visualizer itself: What was answered in my words with a short brief for this layout, then Stop to Done. Copy is first and in view; the warning and routing trigger are showing. Notes and the handoff file are in `dogfood/`.
