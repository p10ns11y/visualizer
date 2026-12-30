# Non-blocking composing flow (Grok, 30 Dec)

Idea-harvest spike. Draft only. Never merge.

## What I tried

The start flow used to wait on one unanswered card at a time. After a type pick, composing now fills high-confidence answers from the prompt, shows every remaining card at once, and leaves only real unknowns open. The person can override any predicted choice.

Layout uses the live header and dock heights: desktop header 36 px and dock 98 px at y=642 on 1280×800; mobile header 44 px and dock 112–116 px. Native CSS reserves those boxes. The stage-layout table is a hint. If a row is missing or wrong, the reserved CSS boxes still fit.

Confirm stays a person decision. The overlay no longer inserts an in-flow chip into the dock. While a confirm is open, drawers, the dock, the mobile companion, and the header hide in place so Yes / No / Esc do not share pixels with Agent controls. Header and dock boxes do not move.

All 18 canary WebMCP tools stay registered, plus `board_stage_layout`. `board_hand_off` and `board_confirm` still ask the person.

## What worked

- Prompt predictions for who / hold / reach. A bakery order web app fills those three and leaves the account card open.
- Predicted answers land as agent answers the person can change. Agent `board_answer` still writes a suggestion until the person confirms.
- CSS fit holds at 1280, 1024, 390, 360, and 320 even when the table hint is ignored.
- Live measure: header y=752 h=36 and dock y=642 h=98 at 1280×800; header y=788 h=44 and dock y=660 h=116 at 390×844.
- Confirm open/close: header and dock dy/dh all 0.
- Stress: CLS 0.0003 (main 0.1182), interactive overlaps 0 (main 36), 19 WebMCP tools.

## What did not work

- A first MiniZinc pass with the real dock height was unsatisfiable at 320×568 because the canvas minimum stayed 120 px. Canvas minimum is 96 px on height ≤ 568.
- Hiding only desktop drawers left the mobile companion Agent tab visible under confirm, so Gemini / Connect still overlapped Esc / Yes / No at 360 and 320.
- Keyword predictions are local and shallow. They are not a decision model and they do not call a harness.
- The 390 dock chip row still scrolls sideways; the last chip can sit past the edge. That is overflow, not overlap.
- `pnpm check` first failed two tests under load (`roles.test.tsx` canvas still opening; `stage_layout` resolve timed out at 5 s). Both passed alone, and a second full `pnpm check` passed 845 tests.

## What to harvest

- Prefill composing from the prompt, keep gap cards open, and let the person override.
- Drive live fit from CSS reserved boxes; keep the solver table as a hint with measured heights.
- Keep confirm out of document flow and hide every interactive surface behind it, including the mobile companion.
- Keep person consent on consequential WebMCP ops.

## Four asks

### 1. Speed, with numbers

Measured on this branch against main (`main-stress.json`):

| Measure                   | Main                                       | This spike                          |
| ------------------------- | ------------------------------------------ | ----------------------------------- |
| CLS total                 | 0.1182                                     | 0.0003                              |
| Worst CLS stage           | composing via MCP, 0.1169                  | boot, 0.0003                        |
| Interactive overlaps      | 36                                         | 0                                   |
| WebMCP tools              | 18 listed, plus later `board_stage_layout` | 19, including `board_stage_layout`  |
| Pick type → board dock    | sequential cards                           | 261 ms                              |
| Confirm header/dock shift | dock chip grew the dock                    | 0 px                                |
| Sheet Design / System     | main median 32 ms on in-board ops          | 115 ms / 150 ms including the click |

The person no longer waits on who / hold / reach when the prompt already implies them. Auth stays open when the type still needs an account decision.

### 2. Delete

- Sequential composing that rendered only `nextQuestion`.
- The in-flow `agent-ask` chip in the dock, which grew the dock and caused the composing CLS spike.
- Solver rows that placed the dock at y=732 while the live dock sits near y=640.

`nextQuestion` remains in the SDK for other callers. The composing sidebar no longer uses it as the only visible card.

### 3. Bugs as properties

- Predictions never emit a choice outside the question catalog (`packages/sdk/src/predict.test.ts`).
- Predictions never overwrite an answer the person already chose (`predict.test.ts`).
- CSS fit keeps header, dock, and canvas inside 1280 / 1024 / 390 / 360 / 320 with no overlap, even when a table hint is missing (`apps/web/src/shell/css-fit.test.ts`).
- The agent cannot approve `board_hand_off` itself; consequential hints stay on `board_hand_off` and `board_confirm` (`apps/web/src/lib/webmcp-consent.test.ts`).
- After a confirmed type pick, bakery-order predictions land as agent answers; a later agent `board_answer` still stays a suggestion until the person confirms (`apps/web/src/webmcp.test.tsx`).

### 4. Invariants and where each is enforced

| Invariant                                                                                  | Enforcement                                                                                                          |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| High-confidence predictions fill empty question cards and never overwrite existing answers | `applyPredictions` in `packages/sdk/src/predict.ts`; `predict.test.ts`                                               |
| Auth and other gap cards stay open until the person decides                                | `unknownQuestionIds`; composing sidebar renders `activeGaps`                                                         |
| Live header/dock boxes match measured heights at the named viewports                       | CSS `--shell-header-h` / `--shell-dock-h` in `apps/web/src/index.css`; `css-fit.ts`; regenerated `stage-layout.json` |
| Fit still holds if a table row is missing                                                  | `cssFitHolds`; `css-fit.test.ts`                                                                                     |
| Confirm does not shift header or dock                                                      | Overlay confirm; dock chip removed; `html[data-confirm-open]` hides chrome in place                                  |
| Confirm controls do not overlap Agent or dock controls                                     | Same confirm CSS, including the mobile companion and header                                                          |
| All canary board tools stay registered, including `board_stage_layout`                     | `boardTools`; `webmcp-consent.test.ts`                                                                               |
| Consequential ops need the person                                                          | `consequentialHint` and `needsConfirm`; agent confirm returns false when the person says no                          |

## Screenshots

- `docs/spikes/img/nonblocking-1280-light.png`
- `docs/spikes/img/nonblocking-1280-dark.png`
- `docs/spikes/img/nonblocking-390-light.png`
- `docs/spikes/img/nonblocking-390-dark.png`

## Checks

- `pnpm check`: passed (845 tests, mbt, formal, stage-layout). One pre-existing unused-parameter warning in `apps/web/ui-check/preflight.spec.ts`.
- `pnpm exec vp run build` then `pnpm check:budget`: passed. js raw 11753873 / gzip 4000234; css raw 328734 / gzip 53545.
