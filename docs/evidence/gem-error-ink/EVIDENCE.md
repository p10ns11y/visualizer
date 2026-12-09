# Error text: evidence

Base: main 93c01bd. Head: fix/gem-error. Spec: Sensory token-layer plan, fix F2.

## Change
`[data-error="true"]` (motion.css) is `--ink` text on the ruby-light wash with a 1 px `--gem-ruby` (mid) edge. `--danger` is no longer used by any screen. `.error-panel` already sets ink on paper, so it is unchanged.

## Ratios
| Pair | Before | After |
| --- | --- | --- |
| Error text on ruby-light | #A33A2E 4.23 (fails 4.5) | ink 11.03 |
| Ruby mid edge on card | none | 6.53 |
| Ruby mid edge on ruby-light | none | 4.40 |
| `.error-panel p` ink on paper | 14.71 | 14.71 (unchanged) |

Computed after: color rgb(31, 27, 22), background rgb(228, 201, 205), border rgb(154, 58, 72) 1px. The pill is 22.4 px tall (was 20.4 px) because of the border.

## Checks
Suite 224 passed, 43 skipped (main: 224). Core 165, web 126 (2 new), axe 0, check.mjs 0 violations, 7-size done-every-height pass. Handoff byte-identical to main. TTV 10 interleaved pairs: head 1931.5 ms, main 1933.5 ms, 10 clicks, 4 steps.

Shots: `before-*` main, `after-*` head (Done with "Copy did not finish."), crops at 1280 and 390, and the error panel (`?force-error=throw`) before and after, which are identical. Dogfood: `dogfood/GAPS.md`.
