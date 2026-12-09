# Field edges: evidence

Base: main 93c01bd. Head: fix/gem-input. Spec: Sensory token-layer plan, fix F3.

## Change
`.wire input`, `.model-line input`, `.model-line [data-slot="input"]` and `[data-slot="note-field"] textarea` use `1px solid var(--line-ui)` (#5E8782, already a token on main) instead of `--warm-line`. `--warm-line` is unchanged everywhere else. Fill, radius and focus ring are unchanged.

## Ratios of the edge
| Behind the field | Before (`--warm-line`) | After (`--line-ui`) |
| --- | --- | --- |
| Card | 1.33 | 3.81 |
| Paper | 1.20 | 3.43 |
| Inset | 1.23 | 3.52 |

Computed after: Model input and note textarea border rgb(94, 135, 130) 1px on rgb(255, 249, 240). No default template renders a `.wire input`, so that selector is covered by the CSS test only.

## Checks
Suite 224 passed, 43 skipped (main: 224). Core 165, web 126 (2 new), axe 0, check.mjs 0 violations, 7-size done-every-height pass. Handoff byte-identical to main. TTV 10 interleaved pairs: head 1881 ms, main 1890 ms, 10 clicks, 4 steps.

Shots: `before-*` main, `after-*` head: Model input at Done and the "In my words" textarea on Asking, at 1280x800, 390x844, 360x740, 320x640. Dogfood: `dogfood/GAPS.md`.
