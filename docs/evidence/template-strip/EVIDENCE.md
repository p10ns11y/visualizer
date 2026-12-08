# Template strip (S3 of P0-3)

Owner decisions Q1 to Q3 from `p0-3-spec.md`. Base: main `b11e288`.

## Changes

- `packages/core/src/flow/session.ts`: a `TEMPLATE` context event (`{id, use}`). `Context.template` defaults to Boilerplate / as-is and clears on Reset. The stored session stays v1: `template` defaults when absent, an unknown id is refused.
- `packages/core/src/handoff/export.ts`: the handoff has `template: {id, use, instruction?, boilerplate}`. `boilerplate` is the tokens plus the six parts from `edit/boilerplate.ts`, fixed neutral labels, no nav items. `instruction` is one fixed text, present only when `use` is "trim". No model call. `handoffFiles` returns the JSON and `skeletonHtml(boilerplate)`, built from the same data. `index.ts` re-exports both.
- `apps/web/src/ui/template-strip.tsx`: the Editing-edge strip, Boilerplate and Use as-is preselected (0 clicks added). "Let the model trim it" is the one optional click. Done has a quiet "Download skeleton" button for the single extra file.
- Editing board: nodes now draw the boilerplate shapes (nav chips, dashed region, action pill, meter) instead of three bare labels (Sensory's note on #64). At 390 and below the board is larger than before.
- `ask/templates.ts`: Hold now shapes the Game field and the Three.js scene empty text. Part ids are unchanged.
- P0-2 region-click behaviour is untouched.

## Goldens

| Golden | Before | After |
| --- | --- | --- |
| core-path | `2cbd7dd0…8345` | `9b2f63a4270a127c4d29935d7af77e73f8ccc2b0d26a31eee15a14584593f6db` |
| hard-problem | `6537d6f5…fa32` | `98b0c6d35d76462ba0d0315a8c9e2310c7fbe179a70b96e98a2b94f5053ac35d` |
| hard-problem-full | `bf056805…8815` | `a4b09a58e5870baf0ea597ba73d70d9972c77980be41e28e7448c95ac4a2a426` |
| skeleton (`boilerplate.html`) | `e18905ce…f784` | unchanged |

Reason: the hashed body gains the `template` key (choice plus boilerplate tokens and parts), as the owner decided for Q2 and Q3. The skeleton file is byte-identical, and the dogfood download matches it.

## Tests changed with a reason

- `tests/design/handoff-read.spec.ts`: "a short export sits fully inside the block" can no longer hold, because every export carries the boilerplate. It now checks that an export with no answers scrolls, shows the hint at rest and still reaches its last key and closing brace. The other reach test is unchanged.
- `session-state.test.ts` is unchanged and green.

## Checks

typecheck, test (core 165), test:critical-flows (web 124), test:mbt, verify:formal, docs:mermaid, build, `tsc -p tsconfig.design.json`, liturgy check: pass. Full design suite (wide, narrow, clips, motion): 226 passed, including the 7-size done-every-height check (1280x800, 1024x768, 721x768, 1440x900, 390x844, 360x740, 320x640) and axe on Editing. check.mjs: 0 violations. `STRICT_WORDING=1 scan-diff.sh`: clean.

TTV (`scripts/ttv/first-run.mjs`, 7 runs each, box under other load): head 3798, 1943, 2814, 3564, 1970, 2763, 1893 ms (median 2763); main 2445, 2411, 3626, 1852, 2925, 2835, 2326 ms (median 2445). Both 10 clicks, 4 steps. The spread is load noise; earlier quiet runs of main were about 1966 ms.

Shots: `before/` and `after/` (Editing and Done at 1280, 390, 360, 320; `after/editing-trim-*` shows the trim choice). Dogfood: `dogfood/handoff.json`, `dogfood/GAPS.md`.

## Review

No separate reviewer could be launched, so this was a fresh-eyes diff pass by the author, then a spec pass against the five scope items.

- Diff pass: `setContext` is the one `publish()` call for MODEL and TEMPLATE, so the guard test's count stays 6 and it is green. The stored session stays v1 and reads an older save without `template`. Strip values come from fixed options, so `TemplateChoiceSchema.parse` cannot throw. Finding: the Done section of `CRITICAL-FLOWS.md` did not describe the strip, the `template` key or the skeleton download. Fixed in the second commit.
- Spec pass: TEMPLATE event in `session.ts`, 0 clicks added (TTV 10 clicks, 4 steps); trim is handoff text only; `boilerplate` and `skeletonHtml` wired through `export.ts` and re-exported from `index.ts`, fixed labels, one boilerplate, no nav items; the Editing board shows the shapes; Hold shapes Game and Three.js. P0-2 untouched.
- Open for Sensory: the 320x640 Editing board is already a sliver on main and collapses to 0 height with the strip.
