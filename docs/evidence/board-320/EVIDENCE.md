# 320 board fix: evidence

Base: main a5ed59f (#67). Head: fix/board-320-legible.

## Editing at rest, gap cards open

| Size | Main (#67) board zoom | Head board zoom | Board frame | "Trim it" at rest |
| --- | --- | --- | --- | --- |
| 320x640 | 0.41 | 0.8 | 71 px | 44/44 visible (main 44/44) |
| 320x568 | 0.41 | 0.8 | 54 px | 44/44 visible (main 0/44, under the questions sheet) |
| 360x740 | 0.51 | 0.51 | 135 px | visible |
| 390x844 | 1.0 | 1.0 | 260 px | visible |

1280x800, 390x844 and 360x740 shots are pixel-identical before and after.

## Action pill and focus ring at 320
The board scrolls inside its frame. Scrolled to the bottom, "Add a record" is fully visible at both 320 heights.
With `scroll-margin-block-end: 8px` on the board nodes, Tab to the action node scrolls the frame to its end (74/74 px at 320x640, 91/91 px at 320x568). The pill and its focus ring are fully inside the frame, 5.7 px and 5.8 px above the frame's bottom edge. Before this rule, Tab stopped 6 px short and cut the ring.

## Known limit
The first Decided button on the gap cards ends 35 px below the visible preview at 360x740 and 56 px below at 390x844. Scrolling the preview or Tab reaches it.

Shots: `before-*` (main #67), `after-*` (head).

## Other checks
- 7-size design suite: 226 passed, 43 skipped.
- axe, including target-size, Editing: 0 violations at 1280, 390, 360 and both 320 heights. Main flags target-size on the 320 action node.
- check.mjs: 0 violations. STRICT_WORDING scan-diff: clean.
