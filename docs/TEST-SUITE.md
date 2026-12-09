# Test suite

```mermaid
flowchart LR
  mermaidDocs["docs:mermaid"] --> types[typecheck]
  types --> unit[test]
  unit --> flows["test:critical-flows"]
  flows --> paths["test:mbt"]
  paths --> formal["verify:formal"]
  formal --> bundle[build]
```

```mermaid
flowchart LR
  chromium[Chromium install] --> wide[wide]
  chromium --> narrow[narrow]
  chromium --> clips[clips]
  chromium --> motion["test:design-motion"]
```

| Command | What it runs |
| :--- | :--- |
| `pnpm test` | `@visualizer/core` Vitest files under `packages/core/src/**/*.test.ts` except `critical-flows.test.ts`, including `packages/core/src/flow/independent-oracle.test.ts` (intent edges match `flowMachine`, and the exporter does not build the oracle only from `getAdjacencyMap`), `packages/core/src/view/map.test.ts` (every flow-graph mode and stage has a view), `packages/core/src/view/transition-for.test.ts` (every flow-state pair, and every edge of `flowMachine`), `packages/core/src/mbt/run.test.ts` (a legal edge with no name fails the model-based run), `packages/core/src/view/snapshot.test.ts`, `packages/core/src/view/tokens.test.ts`, `packages/core/src/view/contrast.test.ts`, `packages/core/src/handoff/export.test.ts`, `packages/core/src/handoff/determinism.test.ts` (two independent fixture builds, a volatile-field walk, a committed sha, a live reload, back-and-reenter, undo path, and the text and order fixture asserts), `packages/core/src/ask/words.test.ts`, `packages/core/src/ask/templates.test.ts`, `packages/core/src/ask/gaps.test.ts`, `packages/core/src/edit/design.test.ts`, `packages/core/src/tools/presets.test.ts`, and `packages/core/src/view/build-plate.test.ts` (the building plate is the current parts, places, pages, and tools), and `packages/core/src/persist/session.test.ts` (the versioned session round-trips, and a corrupt or unknown payload is discarded). |
| `pnpm test:critical-flows` | `packages/core/src/critical-flows.test.ts`, `apps/web/src/critical-flow.dom.test.tsx`, `apps/web/src/ui/question-choice.dom.test.tsx`, `apps/web/src/ui/note-field.dom.test.tsx`, `apps/web/src/in-my-words.dom.test.tsx`, `apps/web/src/handoff-file.test.ts`, `apps/web/src/agent.dom.test.tsx`, `apps/web/src/send-lost-update.dom.test.tsx`, and `apps/web/src/build-view.dom.test.tsx` (live, paused, resumed, and done), the persistence and Clear session cases in `apps/web/src/critical-flow.dom.test.tsx`, and `apps/web/src/error-boundary.dom.test.tsx` (a forced throw, a rejected chunk import, a HandoffSchema reject at export, and Retry focused after a failed import). Names are in [`CRITICAL-FLOWS.md`](CRITICAL-FLOWS.md). `apps/web` has no `test` script, so `pnpm test` skips every web test; this script runs them all (`vitest run`), including `apps/web/src/lint/*.test.ts` (the token lint, the `check-tokens` command-line fixtures and the 93c01bd replay). |
| `pnpm test:mbt` | `scripts/test-mbt.ts`. Regenerates simple paths with `getSimplePaths` from `xstate/graph`, covers every flow transition, and fails when a legal stage or mode edge has no name. |
| `pnpm verify:formal` | XState CLI checks plus `checkFlowGraph`. Bounds are in [formal-verify-visualizer](../.cursor/skills/formal-verify-visualizer/SKILL.md). |
| `pnpm docs:mermaid` | `scripts/verify-mermaid.ts`. Parses every Mermaid fence in `README.md` and `docs/**`. |
| `pnpm test:design` | Playwright Chromium projects in `tests/design`: stage, mode, and viewport, reduced-motion frames, axe A/AA including a 360×740 pass and a done-view `scrollable-region-focusable` check, keyboard, touch, the question box, burst checks, the stage hold in `tests/design/stage-hold.spec.ts`, the Reset mode and paper check in `tests/design/reset-keep.spec.ts`, Reload and Retry, Retry focused after a failed import, and 44 px targets at 1280, 390, and 320, in `tests/design/error-boundary.spec.ts`, the handoff block in `tests/design/handoff-read.spec.ts`, the building plate in `tests/design/building-stage.spec.ts`, the newest log line in `tests/design/log-newest.spec.ts` (the wide project also resizes and reads that line again), the later control, full wire-board labels on one line, and tool-chip paint in `tests/design/label-fit.spec.ts`, the saved-session reload, second-tab isolation, Clear session only at done and on one line at 1280, 390, and 360, the fixed Undo status with no layout shift, its nine-second expiry and hold, focus targets, a refused or blocked write, restore consistency, the event log cap, focus-ring, and handoff-byte checks in `tests/design/persist-session.spec.ts`, the In my words, 44 px, selection, start-reason, agent Start, and reduced-motion checks in `tests/design/in-my-words.spec.ts`, and one clip per stage change. `open()` in `tests/design/support.ts` drops a stored session so a later visit in the same run starts empty. The narrow project also runs `tests/design/narrow-stage.spec.ts`, which checks that editing and choosing tools keep the document scroll width within the viewport and the mockup box inside it. CI runs `wide`, `narrow`, and `clips` as separate design jobs. `node scripts/ttv/first-run.mjs <base-url>` measures first load to Download in milliseconds and click count. `design` and `design-motion` cache the Chromium build on the runner OS, the Playwright version, and the lockfile hash. |
| `pnpm test:design-motion` | `tests/design/frame-timing.spec.ts`. The no-motion run emulates `prefers-reduced-motion: reduce`, then after each action waits at most 48 animation frames for the DOM effect at 1× and 6× CPU throttle. Once that state is reached, it fails if a transform or layout animation is running, or if a transition or animation duration exceeds 80 ms, the cap used in `tests/design/reduced-motion.spec.ts`. It records a trace. The motion run records `docs/evidence/d3/frame-baseline.json`. Acknowledgement stays within 100 ms. A sample that misses the acknowledgement cap or the 1× frame cap is measured once more. On the 1× run only, each `maxFrameMs` must stay within 100 ms of the matching (or, for new actions, the highest) 1× sample in `docs/evidence/d2/frame-baseline.json`. Local repeats of the 1× run reached 94.4 ms on wide stop against a D2 base of 30.4 ms, a 64 ms gap, so 60 ms was too tight; 100 ms is about 1.5 times that gap and still well under a 200 ms hitch. |

| `pnpm test:handoff` | `packages/core/src/handoff/determinism.test.ts` and `packages/core/src/handoff/export.test.ts`. The same checks also run under `pnpm test`. |
| `pnpm test:ttv` | `scripts/ttv/check-budget.mjs` against a local production build. It warms one run, then takes the median of three runs of `scripts/ttv/first-run.mjs`. Clicks and steps must not rise above the committed budget (10 clicks and 4 steps today). Time must stay within the committed baseline plus a fixed slack in `scripts/ttv/baseline.json` (1821 ms on `55f4aa1`, retimed from 2304 ms on `800df0c`, with 1000 ms slack; the click budget stays 10). CI runs this as the `ttv` job. |

`pnpm typecheck` and `pnpm build` bookend those commands. CI does not run `scripts/fetch-ref.sh`. Provenance is in [TECH-CHOICES.md](TECH-CHOICES.md).

`J_liturgy` runs `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, and `cargo test --locked` in `packages/liturgy` when that crate, the flow graph, the view map, or the workflow changes. `J_liturgy_eval` checks a fresh export against the committed fixtures and runs the same tests. `packages/liturgy/fixtures/main/oracle.tsv` comes from the hand-written intent edges in `packages/core/src/flow/intent-oracle.ts`. The other flow fixtures still come from `flowMachine`. `packages/liturgy/fixtures/main/choreography.tsv` names each legal stage or mode edge. The jobs read the committed files.

## Decision cards

- `apps/web/src/ui/decision-card.dom.test.tsx`, `choice-cards.dom.test.tsx`, `note-field.dom.test.tsx`: the widgets, each also run alone.
- `apps/web/src/decision-cards.dom.test.tsx`: the screen, including by=agent until a human confirms, a refused agent pick, Undo, reload and Reset.
- `tests/design/decision-cards.spec.ts`: 44 px, not colour alone, axe at 1280/390/360, keyboard, the 160 ms settle, reduced motion, agent suggestion versus Confirm, fit at 1280/390/360/320.
- `tests/design/hard-problem.spec.ts`: answers plus the seven decisions, download, equality with the full golden; with `HARD_PROBLEM_DIR` set it builds twice and runs `check.mjs`.
