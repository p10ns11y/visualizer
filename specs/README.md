# Failing-spec queue

Each open spec is a test marked expected to fail with the runner's own mark (`it.fails` in vitest). When a PR makes a spec pass, that PR removes the mark, so the test guards the rule from then on. A later PR takes one spec at a time.

## Open specs

| Id | Rule | Test | Status |
| --- | --- | --- | --- |
| S5-Q3 | The top-right control sends STEP when the next stage was already reached, and START when it is new | `apps/web/src/specs/s5.specs.dom.test.tsx` | Open, expected to fail. The S5 PR removes the mark. |
| S5-Q4 | STEP is not logged in the Event log strip | `apps/web/src/specs/s5.specs.dom.test.tsx` | Open, expected to fail. The S5 PR removes the mark. The session `eventLog` already leaves STEP out (`packages/core/src/flow/session.test.ts`). |

## Done

| Id | Rule | Test | Status |
| --- | --- | --- | --- |
| C-LOG | `.log-actor` text is ink, 16.35:1 on the card | `apps/web/src/specs/contrast.specs.test.ts` | Done. #72 landed on main; now a plain regression test. |
| C-ERROR | `[data-error]` text is ink on ruby-light, 11.03:1 | `apps/web/src/specs/contrast.specs.test.ts` | Done. #73 landed on main; now a plain regression test. |
| C-EDGE | Input and textarea edges use `--line-ui` #5E8782, 3.81:1 on the card, 3.43:1 on paper, 3.52:1 on inset | `apps/web/src/specs/contrast.specs.test.ts` | Done. #74 landed on main; now a plain regression test. |

## Awaiting answer

No test until the owner answers.

| Id | Question |
| --- | --- |
| S5-Q1 | Where stage Previous and Next go on phones |
| S5-Q2 | Whether later stages stay reachable after going back and changing an earlier answer |
| S5-Q5 | Whether future chips show on narrow screens |
| P0-2 | The click rules |
