# Strip phone fit: evidence

Base: main 3720579 (#66). Head: fix/strip-phone-fit.

## Visible Editing board and strip chips, at rest

| Size | Main (#66) board | Head board | Head strip |
| --- | --- | --- | --- |
| 320x640 | 0 px, strip scrolls sideways | 71 px | 2 rows, all 3 chips visible, no sideways scroll |
| 320x568 | 0 px | 71 px | first-row chips partly cut, "Trim it" below the fold |
| 360x740 | 82 px | 135 px | 1 row, all 3 chips visible |
| 390x844 | 186 px | 260 px | 1 row, all 3 chips visible |

Pre-#66 main (b11e288) had a 29.6 px board sliver at 320x640 and 0 px at 320x568.

Shots: `before-*` (main #66), `after-*` (head).

## Other checks
- 7-size design suite: 226 passed, 43 skipped.
- axe: 14 passed, 0 violations.
- check.mjs: 0 violations. STRICT_WORDING scan-diff: clean.
- TTV, 10 interleaved pairs vs main #66: head median 1786.5 ms, main median 1772 ms; 10 clicks, 4 steps.
- Goldens: handoff determinism 18/18; skeleton golden e18905ce…f784 unchanged. The trim label is UI text only and is not in the handoff.
- Session-state guard: planting `useState<TemplateChoice>` in App.tsx fails it; removed, 124/124 pass.
