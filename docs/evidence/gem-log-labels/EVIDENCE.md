# Log actor labels: evidence

Base: main 93c01bd. Head: fix/gem-log. Spec: Sensory token-layer plan, fix F1.

## Change
`.log-actor` text is `--ink` at 0.75rem (12 px, was 0.656rem). The actor colour stays on the existing 8 px gem pip. The two colour rules (garnet, and the agent override in aquamarine) are removed.

## Ratios on the card (WCAG 2.2)
| Pair | Before | After |
| --- | --- | --- |
| YOU label | garnet mid text 9.16 | ink 16.35 |
| AGENT label | aquamarine mid text 5.97 | ink 16.35 |
| YOU pip (garnet mid) | 9.16 | 9.16 |
| AGENT pip (aquamarine mid) | 5.97 | 5.97 |

Computed colour of `.log-actor` after: rgb(31, 27, 22) for YOU and AGENT. The rule breach (mid as text) is fixed; both old ratios already passed.

## Checks
Suite 224 passed, 43 skipped (main: 224). Core 165, web 126 (2 new), axe 0, check.mjs 0 violations, 7-size done-every-height pass. Handoff byte-identical to main. TTV 10 interleaved pairs: head 1853.5 ms, main 1850 ms, 10 clicks, 4 steps.

Shots: `before-*` main, `after-*` head, at 1280x800, 390x844, 360x740, 320x640. `before-log-crop.png` and `after-log-crop.png` show the strip with YOU and AGENT rows. Dogfood: `dogfood/GAPS.md`.
