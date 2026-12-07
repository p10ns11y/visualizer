# CI guards evidence

Measured on 7 Dec 2026, Europe/Stockholm, against a local production build of `origin/main` (`95eea38b0603`, after #52).

Determinism: two independent builds of the frozen core-path fixture and of the hard-problem fixture produce byte-identical hashed bodies; the core-path sha is `2cbd7dd0f98e081a1e2cf2077df08adb402040562c70ac5335cabbfa3b0a8345`. The comparison excludes any export envelope. A walk fails volatile keys, timestamps, random ids, `eventLog`, `stateVersion`, step-stack fields, and `log-${stateVersion}` ids. The direct, back-and-reenter, reload, and undo paths leave the hashed body unchanged: go back through `createStepStack` and re-enter the same settled inputs, save and restore through `packages/core/src/persist/session.ts`, and undo a Clear through `createEditStack` all match a fresh export of those inputs.

Enhance models, don't replace them: `handoffJson` stays a model-readable hashed contract, checked by `HandoffSchema` (Zod, no Effect) on export. Stage actions and later `{card, choice, note}` records and words text use the same export path; audit fields stay in the envelope, not in the hashed body. Answer strings in the session, including long free text from #50, export through that same schema.

The hard-problem fixture already holds the seven card answers and the four question texts. Those fields join the hash when items 3 and 4 extend the schema; the same twice-diff, walk, and sha check then cover them. Text and order fixtures are in `packages/core/src/handoff/fixtures/` and turn on with that schema change.

Time to value uses `scripts/ttv/first-run.mjs` (#50's script as the base, with a `steps` field) and `scripts/ttv/check-budget.mjs`. The click and step budgets are 10 clicks and 4 steps. Time is the median of three warmed runs, checked against the committed baseline plus a fixed slack, not a raw 10% of one run.

| Check | Value |
| --- | --- |
| Core-path sha256 | `2cbd7dd0f98e081a1e2cf2077df08adb402040562c70ac5335cabbfa3b0a8345` |
| Hard-problem sha256 (hashed subset today) | `6537d6f54eee46d79ef9c82b6a2cbfd53a7f764260aa972f04bf99f31770fa32` |
| Hard-problem-full sha256 | `bf056805ea55d0ae88b6d1368a67521b51165b9fe8fe2bfb26632136b8c08815` |
| Click budget | 10 |
| Step budget | 4 |
| Time baseline (median of 3 warmed runs on `800df0c`) | 2304 ms |
| Time slack | 1000 ms |
| Time budget | 3304 ms |

Warmed TTV runs on `95eea38`: 1881 ms, 1805 ms, 1845 ms (median 1845 ms), 10 clicks, 4 steps, under the committed 2304 ms baseline plus 1000 ms slack. Earlier medians were 2304 ms on `800df0c`, 2339 ms on `9eff46b`, and 2310 ms on `b0c6bd27`, same clicks and steps.

## Reset paper check

Before: `tests/design/reset-keep.spec.ts` polled `document.getAnimations()` for a running `view-transition` to stop, then polled again for `vt-out-back`. Push CI failed that poll twice; a missed or lingering animation could pass or fail without a settled signal.

After: `apps/web/src/motion/view-transition-signal.ts` wraps `document.startViewTransition` and sets `data-view-transition` to `running` or `idle` from `transition.finished`. The spec waits for `data-view-transition="idle"` before Reset. On Reset, the test hooks `transition.ready`, seeks the leaving snapshot, and waits for `data-vt-leaving="vt-out-back"` plus an opacity attribute.

Proved with `pnpm exec playwright test --project=wide --project=narrow tests/design/reset-keep.spec.ts --repeat-each=30` on `95eea38`: 120 passed, 0 failed, 7.1 minutes (Europe/Stockholm).

## Full hard-problem golden

`hard-problem-full.json` and `hard-problem-full.sha256` (`bf056805ea55d0ae88b6d1368a67521b51165b9fe8fe2bfb26632136b8c08815`) hold the four texts and the seven decisions in the hashed body. `hard-problem.sha256` is the subset value `6537d6f54eee46d79ef9c82b6a2cbfd53a7f764260aa972f04bf99f31770fa32`. The full golden has its own twice-build test and path test.

## Open decisions in the hashed body (7 Dec 2026)

Reason for re-recording all three goldens: the handoff now carries an `open` array of `{id, label}` for unresolved decision cards, produced by `openDecisionList`, so an agent reading the JSON can see gaps that were previously silent (`design.settled` empty and no warning). `by` and `seq` stay out of the hash. The core-path body gained the three open gap cards (Data source, Auth, Hosting). The subset and full hard-problem bodies gained `open: []` (the subset has no live cards; the full fixture already confirms all seven routing cards). The twice-build, walk, and path checks still hold.
