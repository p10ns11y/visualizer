# [SPIKE][claude] Non-blocking Visualizer flow (30 Dec)

Idea-harvest spike. Draft PR against `canary`, never merged. Built on PR #261, replayed onto canary (`ade0895`).

```mermaid
flowchart LR
  P[Prompt + Enter] --> M{Decision model<br/>predictBoard}
  M -->|type confident| B[Board opens<br/>type picked]
  M -->|type unknown| G[Pick grid<br/>best guess first]
  G --> B
  B --> Q[All cards prefilled<br/>dashed = predicted]
  Q -->|real unknown| Y[Needs you]
  Y --> R
  Q --> R[Review<br/>accepts standing predictions]
  A[ACP or browser agent<br/>board_answer] -->|suggestion| Q
  R --> H{Hand off}
  H -->|person: Yes| D[Handed off]
  H -->|agent asks| C[Confirm prompt<br/>person decides]
  C --> D
```

## Head Plan (written before coding)

1. Put the root back on the real board, so WebMCP, the ui-sdk agent and the runner stay mounted.
2. Add a decision model to the SDK: a pure predictor with a confidence and cue words per card.
3. Skip the wait on the type pick when the prompt names the type.
4. Show all questions at once, prefilled. Only real unknowns ask the person. Review accepts the standing predictions.
5. Give the dock fixed geometry, and open the confirm prompt without a layout shift.
6. Feed real frame heights to `stage-layout.json`.
7. Speed: warm the lazy board chunk during typing.
8. Measure with a Playwright stress harness.

## Tail Plan (end chores and likely friction)

`pnpm check` and `pnpm check:budget`, the known `cwd.test.ts` failures, the raw-control scan, Playwright stale servers, screenshots, the PR body and `done.txt`.

## What I tried

| Idea                                                            | Result                                                                                                                                                                                                                                  |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep PR #261's mock shell as the root and wire WebMCP into it   | Dropped. The shell never mounts `useBoardSlice`, so it has no board to act on, and `check:ui-architecture` rejects any root beside `<App />`. Fix: the real board is the root. The mock shell is deleted and stays readable on PR #261. |
| Predictions stored as a new `Snapshot` field or a third `Actor` | Dropped. That widens the session schema, persistence and handoff hash. Fix: predictions are **derived** from the prompt text at render time. They become answers only when a person clicks Review.                                      |
| Predictions as agent suggestions                                | Dropped. A suggestion needs `board_confirm`, which is consequential, so every predicted card would wait on a confirm. Agent suggestions keep their own explicit confirm.                                                                |
| One fixed 32 px status row below the input                      | Worked for CLS, but made the dock 40 px taller. Final version: chips, hint, status, agent ask and Undo share **one** fixed row (dock 102 px, about the old 98).                                                                         |
| Default the mobile companion to the Questions tab               | Reverted. It broke the tested rule that a resumed session opens on the Agent view. On mobile the person taps Questions once.                                                                                                            |
| Inline consent in the reserved dock row instead of the dialog   | Not built. Five test files depend on the confirm dialog. Left as a harvest idea below.                                                                                                                                                  |

## What worked (numbers)

Raw numbers: [nonblocking-claude-30.stress.json](nonblocking-claude-30.stress.json). One harness (`apps/web/scripts/stress-nonblocking.mjs`) ran on both builds, both on the dev server with fresh data dirs. It covers five viewports (1280, 1024, 390, 360, 320), with ten transitions per viewport alternating UI and WebMCP.

| Metric                                                                   | canary (= main board)                       | this spike                         |
| ------------------------------------------------------------------------ | ------------------------------------------- | ---------------------------------- |
| CLS, worst viewport                                                      | 0.1273                                      | **0.0019**                         |
| CLS, sum of 5 viewports                                                  | 0.3806                                      | **0.0041**                         |
| Worst CLS stage                                                          | `prompt` 0.094 (bar jump + centered column) | `composing(mcp)` 0.0019            |
| Interactive overlaps, raw boxes                                          | 99                                          | **86**                             |
| Interactive overlaps a person can see (clipped by scroll, inert skipped) | 0                                           | 0                                  |
| Horizontal overflow                                                      | 0                                           | 0                                  |
| Transitions ok (UI / WebMCP)                                             | 50/50 (25 / 25)                             | 50/50 (25 / 25)                    |
| Transition median / p95                                                  | 46.9 / 82.7 ms                              | 47.3 / 90.6 ms                     |
| WebMCP tools registered                                                  | 19                                          | 19                                 |
| Prompt → questions, median of 5 viewports                                | 494 ms (pick grid + click)                  | **276 ms** (no pick)               |
| Prompt → questions, 1280 / 1024 / 390 / 360 / 320                        | 445 / 453 / 499 / 494 / 507 ms              | 188 / 218 / 282 / 345 / 276 ms     |
| Person clicks, prompt → "Ready to hand off"                              | 12 desktop, 13 narrow                       | **5** desktop, 6 narrow (ideal: 3) |
| Entry chunk, gzip                                                        | 390,063 B (PR #261: 469,369 B)              | 391,784 B (−16.5 % vs PR #261)     |

The comparison targets from the brief (main: CLS 0.118, 36 overlaps) came from a different harness. My harness counts more stages, so it counted 99 raw overlaps on the same canary board. The spike improves on canary under the same harness. Every remaining raw overlap is content that sits clipped under a scroll edge, such as the questions list under its footer or the chips under the status. Clipped by its scroll container, no control overlaps another.

Real frame heights, measured with Playwright on this branch:

|            | bar (AppShell, at the bottom) | dock                           |
| ---------- | ----------------------------- | ------------------------------ |
| 1280 × 800 | y 752, h 36                   | y 638, h 102 (was y 642, h 98) |
| 1024 × 768 | y 720, h 36                   | y 606, h 102                   |
| 390 × 844  | y 788, h 44                   | y 674, h 102                   |
| 360 / 320  | h 44                          | h 98                           |

The old solver row put a 36 px header on **top** and a 56 px dock at y=732. In the real shell the bar sits at the bottom. The manifest now carries `frames`, and the regenerated table puts the 1280 dock at y=638, h=102, matching the real dock. CSS (a flex column, `min-h-0` canvas, and one fixed dock row) still guarantees fit when a table row is off or missing. The table is a hint.

## What didn't

- **Consent dialog geometry.** The confirm still opens as a dialog over the board. The background is inert, so no control a person can hit overlaps it, but the raw-box count includes it.
- **Mobile.** The predicted pick works, but the companion opens on Agent. The person taps Questions once.
- **Clicks to ready.** The harness policy (Review → Back → answer → Review) takes 5 clicks, or 6 with the mobile tab. A person who answers the one "Needs you" card first takes 3.
- **Transition p95** is about 8 ms slower (90.6 vs 82.7 ms), because the panel now renders every card. The median is flat.

## Four asks

### 1. Speed

- Prompt → questions: **494 → 276 ms** median across five viewports (−44 %). The pick grid no longer waits when the prompt names the type.
- Person clicks to "ready to hand off": **12–13 → 5–6** (3 on the ideal path).
- `BoardView` (lazy) is warmed while the person types, or at browser idle, so the prompt → board step never waits on a chunk fetch.
- Entry chunk: **469 → 392 KB gzip** compared with PR #261, because the mock shell is out of the entry. That is +1.7 KB over canary for the predictor.

### 2. Delete

- The PR #261 mock shell (`apps/web/src/spike/`, 16 files) is deleted. It still lives on PR #261.
- `?classic` is gone, and `main.tsx` is byte-identical to canary again.
- The `@chenglou/pretext` dependency, used only by the mock shell, is removed.
- In `QuestionsSidebar`, the one-question-at-a-time view, the separate "Settled" view and the `Choices` helper are replaced by one list.
- In `BoardDock`, the separate `dock-hint` paragraph and the wrap-capable status paragraph are now one fixed row.
- In `AppShell`, the phase-dependent double render of the bar is now one render.
- In `gen-stage-layout.mjs`, the hard-coded 36 / 56 px frames now come from `frames` in the manifest.

### 3. Bugs as properties

| Bug                                                                                                   | Property                                                                                                                                                                                                  | Test                                         |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| The dock grew and shrank under status, hints, agent asks and confirms (CLS 0.15 on composing via MCP) | For any status, agent ask, Undo or pending confirm, one fixed `h-8` row holds every transient line. The chips stay mounted, invisible under a confirm.                                                    | `apps/web/src/nonblocking.property.test.tsx` |
| The shell bar jumped from top to bottom on the first typed character                                  | In every phase the bar is the last child of the shell                                                                                                                                                     | same file                                    |
| The pick grid blocked an obvious type                                                                 | A prompt naming a type predicts it with confidence ≥ 0.6                                                                                                                                                  | `packages/sdk/src/predict.test.ts`           |
| Questions blocked one at a time                                                                       | After Review, the open cards are exactly `unknownCards(state)`. Predictions are deterministic, bounded, and use only real choices and cue words that are in the prompt. `me` never matches inside a word. | same file                                    |
| Review could overwrite a person or consume an agent suggestion                                        | `applyPredictions` never overrides an answer, never consumes a suggestion, never moves the flow, and is idempotent                                                                                        | same file                                    |
| The stage table put the dock at y=732                                                                 | Every row has the bar flush with the bottom pad and the dock one gap above it, both at the measured heights                                                                                               | `scripts/stage-layout.test.mjs`              |
| An agent approving a consequential op itself                                                          | `consequentialHint` equals `needsConfirm` for every op. When the person says no, a consequential tool calls nothing.                                                                                      | `nonblocking.property.test.tsx`              |

### 4. Invariants and where each is enforced

| Invariant                                                                                                                                   | Enforced by                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main.tsx` renders the real `<App />`. The ui-sdk agent and WebMCP stay mounted.                                                            | `pnpm check:ui-architecture` (CI)                                                                                                                  |
| The board registers the WebMCP tools (19 on this branch, the 18 from main plus `board_stage_layout`)                                        | `apps/web/src/webmcp.test.tsx`, `ui-check/webmcp.spec.ts`, and the stress harness (`webmcpTools`)                                                  |
| An agent never approves a consequential op. `board_confirm`, `board_hand_off`, `board_items_delete` and `board_reset` ask the person first. | Runtime: `bridge.ask` before `applyOp` in `lib/webmcp.ts`. Tests: the property test plus harness `consent` (asked = true, refusal leaves the flow) |
| Predictions become answers only on a person's act (Review). They never override, never consume agent suggestions, never move the flow.      | `applyPredictions` is called only from the human Review paths (`QuestionsSidebar`, `onBoard(..., "human")`). Properties in `predict.test.ts`.      |
| The only cards that wait on the person are real unknowns                                                                                    | `unknownCards` ⇔ open after Review (property)                                                                                                      |
| One fixed dock row. Confirm opens without shrinking the dock.                                                                               | Structural property test, plus runtime CLS in the harness                                                                                          |
| The bar keeps one place in every phase                                                                                                      | Property test                                                                                                                                      |
| Stage rows fit, do not overlap, and use the measured frames                                                                                 | `pnpm check:stage-layout` (prover plus the new frames test)                                                                                        |
| Fit at 1280 / 1024 / 390 / 360 / 320 with zero horizontal overflow                                                                          | Stress harness (`horizontalOverflow` = 0). `pnpm check:ui` covers geometry in CI; I did not run it in this spike.                                  |
| Bundle within budget                                                                                                                        | `pnpm check:budget`                                                                                                                                |

## What to harvest

1. **`predict.ts`**: a deterministic decision model with cue-word explanations. Swap the cue tables for an SI or ACP call later and keep the same `Prediction` contract and properties.
2. **Derived predictions, accepted on Review.** This needs no schema change and keeps consent semantics intact.
3. **One fixed dock row.** It took CLS from 0.127 to 0.002 by itself, together with the fixed bar.
4. **Measured `frames` in the stage-layout manifest**, with the bar at the bottom.
5. **The stress harness**, with the two overlap counts (raw and seen) and CLS sources per stage.
6. **Next:** inline consent in the reserved dock row (no dialog), and a "Needs you" jump on Review.

## Proof

- `pnpm check`: lint, format, typecheck, ui-architecture, skills and oss-boundary pass. `vp test`: 841 passed, 5 failed. The 5 failures are the known `cwd.test.ts` cases on macOS (`/var` vs `/private/var`). Because `vp test` fails, the chain stops, so I ran the rest by hand: `pnpm test:mbt` passes, `pnpm verify:formal` passes (16 machines), `pnpm check:stage-layout` passes (15 rows proven).
- `pnpm exec vp run build` passes. `pnpm check:budget` passes (JS gzip 4.00 MB of 5.5 MB, CSS gzip 55.6 KB of 96 KB).

## Screenshots

|      | light                               | dark                               |
| ---- | ----------------------------------- | ---------------------------------- |
| 1280 | ![](img/nonblocking-1280-light.png) | ![](img/nonblocking-1280-dark.png) |
| 390  | ![](img/nonblocking-390-light.png)  | ![](img/nonblocking-390-dark.png)  |
