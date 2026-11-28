# D2 plans

Narrow stepper and the verification harness, on top of the D1 branch. Wide layout stays as D1. No motion beyond the native focus ring.

## Head plan

- [x] `QuestionStepper`: one question per step. The label and the chips sit on one line, scroll sideways with `scroll-snap`, fade the cut edge with a mask, and do not wrap.
- [x] The preview frame sits directly under the control row. Gap cards sit in a horizontal row. The log is one line, and earlier lines are one tap away.
- [x] Sticky bottom bar: Prev, `n/N` plus pips, Next. Targets are 44 px. Arrow keys and swipe move the step. The bar is its own row, so it never covers content. The wide layout is unchanged. Next keeps the card fill, so teal stays on Start and the selected chip.
- [x] Playwright Chromium matrix from the design system verification table: stage, mode, and viewport (1280×800 and 390×844). Reduced-motion frames via `emulateMedia`. `@axe-core/playwright` with zero A and AA violations. Keyboard and touch flows.
- [x] Frame timing: `requestAnimationFrame` deltas plus a trace, CPU throttle through CDP `Emulation.setCPUThrottlingRate` at 1× and 6×. The `design-motion` job records this no-motion baseline. It reruns once, and a second miss stops the job.
- [x] `recordVideo` for each stage, wide and narrow, uploaded as CI artifacts.
- [x] Add the Chromium install step to CI. Leave the existing `verify` steps as they are.

## Tail plan

- [x] Keyboard and touch checks green. Screenshots before this step and after, at 390×844 for every question step, plus wide 1280×800. Store them under `docs/evidence/d2/`.
- [x] Design review: chips do not wrap, and the bottom bar does not cover content. Record the CI time this step adds.
- [x] Update `docs/CRITICAL-FLOWS.md`, `docs/ARCHITECTURE-LAYERS.md`, `docs/TEST-SUITE.md`, `docs/TECH-CHOICES.md`, and the verification skill where this step changes them. Draft the pull request body in `docs/evidence/d2-pr-body.md`. Leave the formal sync commit where it is.

### Friction, and how it is reduced up front

- Browser install on CI. Chromium is installed with `pnpm exec playwright install --with-deps chromium` in the new jobs only. The Playwright docs say a browser cache saves little against the download, and system libraries are not cacheable, so the jobs install fresh. `verify` does not download a browser.
- Flaky timing. The frame job warms one frame, measures inside the page, and keeps the sample when the trace file is non-empty. It does not treat one raw delta as a pass. The job reruns the whole command once. Playwright retries stay off, so a miss is not hidden inside the runner.
- Axe findings from the current styles. A and AA tags only, on the empty ask, a filled ask, Settings, editing, and done, at both viewports. Fixes land in the same change, before the matrix is the only signal. Contrast ratios already live in the token test.
- The bottom bar covering content. The bar is a grid row under the log, not an overlay. The middle region scrolls inside itself. A check asserts the view, the log, and the bar do not overlap, and that the bar stays inside the viewport after a scroll.

### Local run

Design matrix: 54 passed, 3 skipped, 45.7s. design-motion: 15.7s. Forty samples, two frames each. Max ack 33.8 ms at 1× and 58.3 ms at 6×. Max frame 31.4 ms at 1× and 43.4 ms at 6×. Axe A/AA is empty on the five states at both viewports. The wide screenshot matches the previous step byte for byte.

On commit `1ce86a4`, `verify` finished in 35s, `design-motion` in 59s, and `design` in 1m 43s. The jobs run together, so the wall clock grew from 35s to 1m 43s. This step adds 1m 8s of wall clock. Chromium install was 20s on `design` and 21s on `design-motion`. `test:design` was 1m 7s. The baseline step was 25s. Liturgy also ran, because the lockfile changed, and both of its jobs passed.
