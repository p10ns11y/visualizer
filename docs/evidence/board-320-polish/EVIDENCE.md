# 320 board polish: evidence

Base: main 3c1e6ac (#68). Head: fix/board-320-polish.

## Changes, narrow sizes only
- (a) Scroll cue: at ≤339 the Editing board frame shows a soft 14 px fade at the edge that has more content (scroll-state container query, no timed animation). At rest the bottom fade shows; at the end of the scroll the top fade shows.
- (b) At 320x568 the frame is 2.875rem (43 px) instead of 3.625rem (54 px). Its bottom edge lands in the gap between the title (ends 39.4 px) and the nav row (starts 45.8 px), so Home and Sign in are not sliced.
- (c) With a board node focused, unmodified Arrow, Page, Home and End keys no longer scroll the frame, so the focused node stays in view. Alt+arrow still moves nodes.
- (d) `scroll-margin-block: 8px` on the board nodes adds a block-start margin, so Shift+Tab keeps the top of the focus ring inside the frame.
- (e) Below 320 wide, tighter strip spacing puts all three chips on one row.

## Measured
| Case | Main #68 | Head |
| --- | --- | --- |
| 320x568 rest, nav row | Home / Sign in cut through the letters | only the title, cut in the gap below it |
| Shift+Tab to content, 320x568, ring top clearance | −3.0 px | +3.0 px |
| Nav focused, 2× ArrowDown, 320x640, node visible | 0 of 20.9 px | 20.9 of 20.9 px |
| Nav focused, 2× ArrowDown, 320x568, node visible | 0 of 20.9 px | 20.9 of 20.9 px |
| 300x568 and 310x568 strip | 2 rows, "Trim it" hidden | 1 row, "Trim it" visible |

1280x800, 390x844 and 360x740 are pixel-identical before and after.

## (c) side effects
- Focus on a strip chip or on the page body: ArrowDown, PageDown, End and Home scroll the preview the same as main at 320x568, 320x640 and 390x844. The page itself does not scroll on either.
- Tab and Shift+Tab through nav, content and action scroll the frame and keep each node fully in view at both 320 heights.
- Wheel over the frame scrolls the frame to its end, then the preview. Touch swipes inside the frame scroll it, same as main.

Shots: `before-*` (main #68), `after-*` (head), `keyboard/`.
