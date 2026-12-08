# 320x568 board at rest: evidence

Base: main 0aac0b4 (#69). Head: fix/board-320x568-rest.

## Change, only at ≤339 wide and ≤599 tall
- The Editing board frame is 4.7333rem (71 px) instead of 2.875rem (43 px), so the title and the Home/Sign in row both show at rest.
- The empty outer board mark above the frame is hidden, which removes one 12 px flex gap.
- The gap inside the preview column is 6 px instead of 12 px.

## Measured, Editing at rest
| Case | Main #69 | Head |
| --- | --- | --- |
| 320x568 board | 43.1 px | 71.0 px |
| 320x568 nav row visible in the board | 0 of 20.9 px | 20.9 of 20.9 px |
| 320x568 strip box vs preview visible bottom | 9.8 px above | ends at it (0.0 px), bottom border and corners drawn |
| 320x568 strip | 1 row, 3 chips clickable | 1 row, 3 chips clickable |
| 300x568 strip box vs preview visible bottom | 11.8 px above | 2.0 px above, 1 row |
| 320x640 | board 71.3 px | unchanged, pixel-identical |

1280x800, 390x844, 360x740 and 320x640 are pixel-identical before and after.
The 14 px bottom fade is on at rest on both. Done-stage Copy at 320x568 is at the same place on both and clickable.

Shots: `before-*` (main #69), `after-*` (head). Dogfood: `dogfood/GAPS.md`.
