# Non-blocking Visualizer flow (cursor, 30 Dec)

Idea-harvest spike on `spike/canary-cursor-nonblocking-30`, from plain canary. Never merged.

## What I tried

1. Local predictions. After a person picks a type, `predictBoard` fills who / hold / reach from the prompt and type defaults, and stores gap guesses as suggestions. Answers land as `by: "agent"` so the person can override. No ACP wait.
2. All composing questions at once, already filled, with one Predicted line.
3. Real AppShell chrome in the MiniZinc table: header at the bottom of an active board, desktop header 36 / dock 98, mobile header 44 / dock 114. CSS variables take the committed row as a hint and never shrink below the live fallbacks.
4. Confirm isolation. OverlayHost sets `data-confirm-open`. The shell fades with opacity so Yes / No sit alone and the layout box does not move.
5. Idle prefetch of lazy `BoardView` after the start screen paints.
6. Kept every canary WebMCP tool, including `board_stage_layout`. Consequential ops still ask the person.

Earlier spikes that replaced `App` with a prototype shell were left alone.

## What worked

- A public landing-page pick fills all three questions immediately. Website click to questions visible: **248 ms**.
- Live chrome matched the goal: 1280 header y=752 h=36, dock y=642 h=98; 390 header y=788 h=44, dock y=660 h=116.
- Confirm did not move header or dock (headerY 752, dockY 600 before and after; dockY 600 is the reviewing + Agent layout, not a confirm shift).
- Stress on port 4514: **CLS 0.037** (main 0.118), **0 interactive overlaps** (main 36), **19 WebMCP tools**.
- Native CSS still fits when a table row is missing or short. Property tests cover that.

## What didn't

- Predictions are local regex and type defaults, not ACP or a remote decision model. Unknowns that the prompt does not name still get a type default, so the person may need to override more often than a real model would.
- Predictions run only on the human type-commit path. A WebMCP `board_pick` still leaves questions for confirm, so agent answers stay suggestions until the person confirms.
- `visibility: hidden` on the shell failed: buttons set `visibility: visible` and painted through. Opacity on the shell fixed the overlaps.
- Mobile dock measured 116 px; the table uses 114. The table stays a hint.
- The "In my words" field sits on the fold of the questions card. Suggestion chips still overflow at 390.
- `pnpm check` still hits the five known macOS `/var` vs `/private/var` failures in `cwd.test.ts`. The rest of the suite, including `check:stage-layout` after the layout files are committed, is the remaining proof.

## What to harvest

- `predictBoard` / `applyPredictions` in `packages/sdk/src/predict.ts`, applied only on a human type pick.
- Show every composing question, prefilled, instead of `nextQuestion` one at a time.
- Solver chrome that matches the live AppShell, plus CSS fallbacks that ignore a short table row.
- Confirm isolation with `data-confirm-open` and shell opacity, not visibility.
- Idle `BoardView` prefetch on the start screen.

## Four asks

### 1. Speed

| Measure                   | Main                    | This spike                               |
| ------------------------- | ----------------------- | ---------------------------------------- |
| CLS                       | 0.1182                  | 0.0366                                   |
| Interactive overlaps      | 36                      | 0                                        |
| WebMCP tools              | 18 listed               | 19 (listed 18 plus `board_stage_layout`) |
| Website click → questions | one unanswered question | 248 ms, all three filled                 |

The person no longer waits through three empty questions. Review via WebMCP stayed under the CLS budget.

### 2. Delete

- The composing one-question branch in `QuestionsSidebar` (`nextQuestion`, single prompt, per-question Words).
- The separate open-gap cards that only appeared beside that one question.
- Solver dock height 56 and dock y=732, replaced by measured chrome.

`nextQuestion` remains in the SDK for other callers.

### 3. Bugs as properties

- Predictions never overwrite a human answer, and every type fills who / hold / reach: `packages/sdk/src/predict.test.ts`.
- A missing or short stage row never shrinks live header / dock, and every listed viewport still fits: `apps/web/src/lib/stageHint.test.ts`.
- After a type pick, all three questions are on screen and a predicted choice can be overridden: `apps/web/src/nonblocking.test.tsx`.
- Opening a confirm sets `data-confirm-open`: `apps/web/src/overlays-and-commands.test.tsx`.

### 4. Invariants and where they are enforced

| Invariant                                            | Enforcement                                                                                                           |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Human answers win over predictions                   | `applyPredictions` skips filled answers; `predict.test.ts`                                                            |
| Agent gap guesses stay suggestions until confirm     | `applyPredictions` writes `suggestions`, not `decisions`                                                              |
| WebMCP pick does not auto-answer                     | `commit` in `features/board/index.tsx` predicts only when the previous snapshot had no type, on the human commit path |
| Person confirms `board_hand_off` and `board_confirm` | `needsConfirm` + `consequentialHint` in `lib/webmcp.ts`; OverlayHost Yes / No                                         |
| Confirm does not shift layout                        | fixed overlay; shell opacity, not `display: none`; measured header/dock y unchanged                                   |
| Confirm controls do not overlap board controls       | `:root[data-confirm-open] [data-app-shell] { opacity: 0; pointer-events: none }`                                      |
| Table is a hint; CSS still fits                      | `fitStage` / `chromeFallback` in `lib/stageHint.ts`; min-heights in `index.css`                                       |
| Solver uses real chrome                              | `scripts/gen-stage-layout.mjs` + `check:stage-layout`                                                                 |
| All canary WebMCP tools stay registered              | `registerBoardTools`; live list of 19 names                                                                           |
| Live app stays the real board                        | `main.tsx` → `App` → `useBoardSlice`; `check:ui-architecture`                                                         |
