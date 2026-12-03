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
| `pnpm test` | `@visualizer/core` Vitest files under `packages/core/src/**/*.test.ts` except `critical-flows.test.ts`, including `packages/core/src/flow/independent-oracle.test.ts` (intent edges match `flowMachine`, and the exporter does not build the oracle only from `getAdjacencyMap`), `packages/core/src/view/map.test.ts` (every flow-graph mode and stage has a view), `packages/core/src/view/transition-for.test.ts` (every flow-state pair, and every edge of `flowMachine`), `packages/core/src/mbt/run.test.ts` (a legal edge with no name fails the model-based run), `packages/core/src/view/snapshot.test.ts`, `packages/core/src/view/tokens.test.ts`, `packages/core/src/view/contrast.test.ts`, `packages/core/src/handoff/export.test.ts`, `packages/core/src/ask/templates.test.ts`, `packages/core/src/ask/gaps.test.ts`, `packages/core/src/edit/design.test.ts`, `packages/core/src/tools/presets.test.ts`, and `packages/core/src/view/build-plate.test.ts` (the building plate is the current parts, places, pages, and tools). |
| `pnpm test:critical-flows` | `packages/core/src/critical-flows.test.ts`, `apps/web/src/critical-flow.dom.test.tsx`, `apps/web/src/ui/question-chip.dom.test.tsx`, `apps/web/src/handoff-file.test.ts`, `apps/web/src/agent.dom.test.tsx`, `apps/web/src/send-lost-update.dom.test.tsx`, and `apps/web/src/build-view.dom.test.tsx` (live, paused, resumed, and done). Names are in [`CRITICAL-FLOWS.md`](CRITICAL-FLOWS.md). |
| `pnpm test:mbt` | `scripts/test-mbt.ts`. Regenerates simple paths with `getSimplePaths` from `xstate/graph`, covers every flow transition, and fails when a legal stage or mode edge has no name. |
| `pnpm verify:formal` | XState CLI checks plus `checkFlowGraph`. Bounds are in [formal-verify-visualizer](../.cursor/skills/formal-verify-visualizer/SKILL.md). |
| `pnpm docs:mermaid` | `scripts/verify-mermaid.ts`. Parses every Mermaid fence in `README.md` and `docs/**`. |
| `pnpm test:design` | Playwright Chromium projects in `tests/design`: stage, mode, and viewport, reduced-motion frames, axe A/AA, keyboard, touch, the question box, burst checks, the stage hold in `tests/design/stage-hold.spec.ts`, the Reset mode and paper check in `tests/design/reset-keep.spec.ts`, the handoff block in `tests/design/handoff-read.spec.ts`, the building plate in `tests/design/building-stage.spec.ts`, the newest log line in `tests/design/log-newest.spec.ts` (the wide project also resizes and reads that line again), the later control, full wire-board labels on one line, and tool-chip paint in `tests/design/label-fit.spec.ts`, and one clip per stage change. The narrow project also runs `tests/design/narrow-stage.spec.ts`, which checks that editing and choosing tools keep the document scroll width within the viewport and the mockup box inside it. CI runs `wide`, `narrow`, and `clips` as separate design jobs. `design` and `design-motion` cache the Chromium build on the runner OS, the Playwright version, and the lockfile hash. |
| `pnpm test:design-motion` | `tests/design/frame-timing.spec.ts`. rAF deltas and a trace at 1× and 6× CPU throttle. Compares each sample with `docs/evidence/d2/frame-baseline.json` and allows 60 ms. Reset at 6× is the exception: acknowledgement within 100 ms and a frame within 160 ms. A sample that misses is run once more. It does not replace that file. The motion run records `docs/evidence/d3/frame-baseline.json`. Acknowledgement stays within 100 ms. The longest frame is recorded. |

`pnpm typecheck` and `pnpm build` bookend those commands. CI does not run `scripts/fetch-ref.sh`. Provenance is in [TECH-CHOICES.md](TECH-CHOICES.md).

`J_liturgy` runs `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, and `cargo test --locked` in `packages/liturgy` when that crate, the flow graph, the view map, or the workflow changes. `J_liturgy_eval` checks a fresh export against the committed fixtures and runs the same tests. `packages/liturgy/fixtures/main/oracle.tsv` comes from the hand-written intent edges in `packages/core/src/flow/intent-oracle.ts`. The other flow fixtures still come from `flowMachine`. `packages/liturgy/fixtures/main/choreography.tsv` names each legal stage or mode edge. The jobs read the committed files.
