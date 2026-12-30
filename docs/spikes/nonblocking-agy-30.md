# Spike: Highly Dynamic, Non-Blocking Visualizer Flow (30 Dec)

Status: idea harvest, draft PR against `canary`, never merged.
Branch: `spike/canary-agy-nonblocking-30` (replayed from PR #259 onto `origin/canary`, with `pnpm-lock.yaml` verified clean with `@chenglou/pretext@1.0.0`).

## Goal

Make the Visualizer flow feel non-blocking from prompt through questions, canvas, and handoff on the real runtime (`useBoardSlice`, `useRunnerSlice`, `AppShell`, XState machines, and all 19 WebMCP tools), while calibrating `stage-layout.json` to real frame heights, enforcing native CSS fit fallbacks, preserving human consent on every consequential operation (`consequentialHint`), and eliminating layout shift and overlapping controls across `1280`, `1024`, `390`, `360`, and `320 px`.

```mermaid
flowchart LR
  P["Person prompt or WebMCP op"] --> L1["SDK predictBoardAnswers (0 ms sync)"]
  P --> L2["Runner POST /runner/predict (async)"]
  L2 --> DM["Decision model + tieBreak + ACP state"]
  L1 --> QS["QuestionsSidebar (real unknowns first, 1-click accept/override)"]
  DM --> QS
  SL["stage-layout.json (Gecode solved)"] --> SM["SDK stageMount + reserveBox"]
  SM --> BV["BoardView drawers + native CSS clamp fallback"]
  BV --> BD["BoardDock (fixed 110 px zero-CLS strip)"]
  WM["19 WebMCP tools"] --> AC["HostConfirm (inert shell, human-only consent)"]
```

## Head Plan & Tail Plan

### Head Plan

1. Restore `apps/web/src/App.tsx` and `apps/web/src/ui/index.ts` to the real Visualizer runtime (`useBoardSlice`, `useRunnerSlice`, `AppShell`, WebMCP) and delete the disconnected PR #259 mock shell (`apps/web/src/features/spike/*` and `apps/web/src/components/ui/knowns-*.tsx`).
2. Calibrate `scripts/gen-stage-layout.mjs` and `scripts/stage-layout-manifest.json` to real measured active-board frame heights (`header` at bottom, `dock` directly above it), regenerate `stage-layout.json` + `packages/sdk/src/stage-layout-table.json`, and wire `packages/sdk/src/stageMount.ts` (`mountPlan`, `reserveBox`, `visibleDynamic`, `prefetchStages`) into `BoardView` with native CSS fallback guarantees.
3. Build a two-layer non-blocking prediction pipeline (`packages/sdk/src/predict.ts` at 0 ms + `POST /runner/predict` backed by `classify` / `tieBreak` in `packages/runner/src/server.ts` + `apps/web/src/lib/predictClient.ts`), surface real unknowns first in `QuestionsSidebar`, and add idle chunk prefetch (`warmBoardViewOnIdle`) in `BoardSurface.tsx`.
4. Fix the two root-cause bugs found in `main-stress.json` (confirm `useEffect` re-spawning on `state`/`status` changes + background shell controls staying interactive behind `HostConfirm` + variable-height `dock-status` causing CLS during non-input WebMCP updates), and lock each bug down with property tests.

### Tail Plan

- Run `pnpm check`, `pnpm build`, `pnpm check:budget`, `pnpm test:handoff`, `pnpm docs:mermaid`, and a 50-transition Chromium stress benchmark across all five viewports.
- Inspect fresh 1280 and 390 light/dark screenshots under `docs/spikes/img/`.
- Verify zero banned words, zero local paths or private hostnames, GPG-signed commits, and clean draft PR body outside the repo.

## What Worked

1. **Real runtime restoration + WebMCP reconnection**: Restoring `App.tsx` immediately re-mounted all 19 WebMCP tools (`board_answer`, `board_confirm`, `board_decide`, `board_diagram_render`, `board_edit`, `board_elyx_diagnostics`, `board_elyx_inspect`, `board_elyx_render`, `board_hand_off`, `board_handoff`, `board_items_delete`, `board_items_label`, `board_pick`, `board_prompt`, `board_reset`, `board_review`, `board_route_decision`, `board_sheet_add`, `board_stage_layout`) and passed `pnpm check:ui-architecture` with 0 violations.
2. **Exact 0 px solver-to-DOM frame parity**: Moving active-board `header` to the bottom and `prompt` directly above it in `scripts/gen-stage-layout.mjs` with our compact 110 px zero-CLS dock produced **0 px delta** between solved `stage-layout.json` rows and measured Chromium DOM rects across all five viewports (`1280`, `1024`, `390`, `360`, `320 px`).
3. **Zero-CLS dock & confirm boundary**: Replacing `empty:hidden` on active-board `dock-status` with a reserved 1-line `h-5` strip (shared with `dock-hint`, `status`, `agentAsk`, and `Undo`) and fixing `BoardDock`'s confirm `useEffect` dependency list dropped CLS from `0.1182` (`main`) and `0.5892` (`#259`) to **`0.0377`**, with **`0.0000` CLS** during consequential `board_hand_off` confirmation.
4. **Zero interactive overlaps**: Marking `[data-lcv-machine="board"]` `inert` and `aria-hidden="true"` inside `OverlayHost` while `HostConfirm` is open — plus fixing `HostConfirm` unmount cleanup and removing the duplicate confirm re-trigger — dropped interactive overlaps from `36` (`main`) and `65` (`#259`) to **`0`**.
5. **Non-blocking prefilled questions (unknowns first)**: Synchronous Layer-1 inference (`predictBoardAnswers`) prefills inferable answers (`who`, `hold`, `reach`) in `< 0.1 ms`, puts real unknowns (such as `auth` when a prompt does not state account rules) at the top of `QuestionsSidebar`, supports one-click **Accept predicted** or direct radio override, and refines asynchronously via `POST /runner/predict`.
6. **Reflow-free text estimation (`@chenglou/pretext`)**: Kept `@chenglou/pretext@1.0.0` from #259 and wired `measureLogBlockHeight` in `apps/web/src/lib/pretextLayout.ts` (with cached canvas capability detection so jsdom runs cleanly) to estimate prefill summary heights without DOM reads.

## What Didn't (and Lessons Learned)

- **Putting a badge inside `aria-labelledby` breaks radio accessible names**: Initially placing the `"Predicted"` badge inside `<span id="type-${type}-name">` changed the radio accessible name from `"Web app"` to `"Web app Predicted"`, breaking 7 existing tests. Moving the badge outside the labelled span preserved exact accessible names while keeping the visual hint.
- **`supervised` + `kind: "read"` skips `tieBreak`**: In `packages/runner/src/decision.ts`, `supervised` mode allows `kind: "read"` via deterministic rules before consulting `tieBreak`. Using `kind: "edit"` in `/runner/predict` properly routes real unknowns through the runner's decision model / tie-break layer.
- **Playwright `webServer` on loopback in sandbox**: Running `playwright.config.ts` / `playwright.e2e.config.ts` directly inside the sandbox hit port-probe errors before launching `webServer`, whereas spawning the built CLI server (`packages/cli/dist/bin.js`) directly in Chromium on a private loopback port ran the full 50-transition stress benchmark cleanly.

## Carried from #259

PR #259 (`87f391a`) built a broad UI sweep in a standalone prototype shell (`SpikeShell`). Rather than keeping the disconnected shell, we carried its highest-signal ideas directly into the real Visualizer runtime (`useBoardSlice`, `useRunnerSlice`, `AppShell`, XState machines, and all 19 WebMCP tools):

### Kept and where each now lives

- **Progressive reveal (`SpikeStartScreen` + `QuestionsSidebar`):**
  - On Start ([apps/web/src/surfaces/desktop/StartScreen.tsx](../../apps/web/src/surfaces/desktop/StartScreen.tsx)), typing a prompt yields the `ProductFlow` slot in place to a 0 ms **Predicted setup** strip (`data-slot="start-progressive-reveal"`) showing the inferred type, audience, data, reach, real unknown count, and a quiet outline quick-start button — keeping the empty Start screen completely calm.
  - In Workspace ([apps/web/src/features/board/QuestionsSidebar.tsx](../../apps/web/src/features/board/QuestionsSidebar.tsx)), composing boards expand only **real unknowns** (`data-reveal="unknown"`) and the **active question** (`data-reveal="active"`), while remaining high-confidence prefilled questions stay collapsed to 1-line `Override` rows (`data-reveal="collapsed"`) that expand on demand.
- **Per-viewport role switch (`desktop` / `tablet` / `mobile` + `auto`):**
  - Wired into [apps/web/src/lib/media.ts](../../apps/web/src/lib/media.ts) (`useRoleOverride`, `setRoleOverride`, `useDeviceRole`) and exposed inside Settings ([apps/web/src/features/settings/index.tsx](../../apps/web/src/features/settings/index.tsx)) and the `⌘K` palette so shell-header geometry stays within `geometry-kernel.ts` 1 px RoleContract locks (`INV-048`–`INV-050`).
  - [apps/web/src/features/board/BoardView.tsx](../../apps/web/src/features/board/BoardView.tsx) adapts per role: Desktop deep work (overlay drawers + pinned prompt pill), Tablet pen-first (`data-role-bar="tablet"` + 44 px off-pen sheet targets), and Mobile calm companion (`max-w-[420px]` when previewed on desktop).
- **Keyboard quick command palette (`⌘K` / `Ctrl+K`):**
  - Carried into [apps/web/src/features/board/BoardCommandMenu.tsx](../../apps/web/src/features/board/BoardCommandMenu.tsx) on `@/ui` `Dialog` + `Input` + `Button`, wired strictly to real reversible canvas, drawer, prediction-accept, and viewport-role actions — deliberately omitting unconfirmed consequential `Hand off` / `Reset`.
- **Pinned prompt pill (`ISS-119`) & semantic save-state dot (`SaveState`):**
  - Carried into the active workspace bottom sheet bar in [apps/web/src/features/board/BoardView.tsx](../../apps/web/src/features/board/BoardView.tsx) (`data-slot="pinned-prompt"` on `xl:` desktop, `data-save-phase={board.storePhase}` with semantic gem status dot, zero extra height or CLS).
- **Reflow-free text height estimation (`@chenglou/pretext`):**
  - Kept `@chenglou/pretext@1.0.0` in [apps/web/src/lib/pretextLayout.ts](../../apps/web/src/lib/pretextLayout.ts) (with cached canvas detection so jsdom runs cleanly) and wired `measureLogBlockHeight` into both [QuestionsSidebar.tsx](../../apps/web/src/features/board/QuestionsSidebar.tsx) and streamed ACP turns in [RunnerPanel.tsx](../../apps/web/src/features/runner/RunnerPanel.tsx).

### Dropped from #259 and why

- **`SpikeShell.tsx` / `spikeStore.ts` / `spikeFixtures.ts`:** Bypassed `useBoardSlice`, XState machines, and `/runner/*`, dropped all WebMCP tools (`0` registered), and caused CLS `0.5892` and `65` interactive overlaps.
- **`knowns-surfaces.tsx`, `knowns-agent.tsx`, `knowns-input.tsx`, `knowns-observability.tsx` (~2,445 lines):** Duplicated `@/ui` primitives outside the real `ui-sdk-nova` + A2UI `SurfaceView` boundary and bloated the client bundle.
- **Static fixture canvases (`SpikeFlowGraphCanvas`, `SpikeMemorySandboxCanvas`, `SpikeAnnotationsDrawer`, `SpikeDesignCanvas`, `SpikePreviewCanvas`, `OnboardingChecklist`, `CallOverlay`):** Contained disconnected fixture data and non-working controls, violating the end-to-end click rule and causing desktop/mobile overlaps.
- **`ResizableSplit` drawer mode & `AgentCursors`:** Collided with canvas controls and broke the 0 px canvas-delta overlay drawer contract.

## What to Harvest Into `canary` / `main`

1. **`BoardDock.tsx` confirm `useEffect` fix + reserved `h-5` status strip**: Immediately eliminates the `main-stress.json` CLS spike (`0.1169` at `composing(mcp)`) and stale confirm dialogs.
2. **`OverlayHost` modal `inert` + unmount cleanup**: Eliminates all 36 mobile confirm-dialog overlaps on `main` and prevents leaked confirms across unmounts.
3. **Real active-board frame heights in `scripts/gen-stage-layout.mjs` + `packages/sdk/src/stageMount.ts`**: Calibrates `stage-layout.json` to 0 px delta against real DOM chrome and adds O(1) lookup + `reserveBox` clamping + missing-row fallback.
4. **Non-blocking prefill pipeline (`packages/sdk/src/predict.ts`, `POST /runner/predict`, `useBoardPredictions`, unknowns-first `QuestionsSidebar`)**: Cuts manual clicks on inferable fields while surfacing real unknowns immediately and preserving `consequentialHint` human consent.
5. **Idle prefetch of lazy `BoardView` (`warmBoardViewOnIdle`)**: Removes Suspense fallback flash on Start → Workspace without growing the Start screen entry chunk.

---

## Four Asks

### 1. Speed (with numbers)

Measured on `laptop-1` against the built production bundle (`packages/cli/dist/bin.js`) in headless Chromium across 50 mixed UI + WebMCP transitions over `1280`, `1024`, `390`, `360`, and `320 px`:

| Metric                                     | `main` (`main-stress.json`) |   PR #259 (`agy-stress.json`) |                       This spike (`nonblocking-30`) |
| :----------------------------------------- | --------------------------: | ----------------------------: | --------------------------------------------------: |
| Transitions completed                      |       `33 / 50` (17 failed) |          `48 / 50` (2 failed) |                            **`50 / 50` (0 failed)** |
| Transition median                          |                  `32.42 ms` |                    `65.86 ms` |                                      **`42.45 ms`** |
| Transition p95                             |                  `95.25 ms` |                   `148.36 ms` | **`79.31 ms`** (`-16.7%` vs main, `-46.5%` vs #259) |
| CLS (excluding input)                      |                    `0.1182` |                      `0.5892` |   **`0.0372`** (`-68.5%` vs main, `-93.7%` vs #259) |
| CLS delta during `board_hand_off` confirm  |                         n/a |                           n/a |                                        **`0.0000`** |
| Interactive overlaps (all 5 viewports)     |                        `36` |                          `65` |                                             **`0`** |
| Horizontal overflow / viewport clips       |                     `0 / 0` |                       `0 / 0` |                                         **`0 / 0`** |
| WebMCP tools registered                    |                        `18` |                           `0` |                                            **`19`** |
| Layer-1 `predictBoardAnswers` (1,000 runs) |                         n/a |                           n/a |               `< 250 ms` total (`< 0.1 ms` / board) |
| Bundle JS (raw / gzip)                     |       budget `16.0M / 5.5M` | bloated with 6,355 dead lines |         **`11,868,689 / 4,046,988`** (under budget) |
| Bundle CSS (raw / gzip)                    |         budget `600K / 96K` |                             — |               **`329,737 / 53,583`** (under budget) |

#### Real frame height parity (`stage-layout.json` vs measured DOM)

| Viewport     | Solved `header` (`y, h`) | Measured `header` (`y, h`) | Solved `prompt` dock (`y, h`) | Measured `prompt` dock (`y, h`) | Delta    |
| :----------- | :----------------------- | :------------------------- | :---------------------------- | :------------------------------ | :------- |
| `1280 × 800` | `y=752, h=36`            | `y=752, h=36`              | `y=630, h=110`                | `y=630, h=110`                  | **0 px** |
| `1024 × 768` | `y=720, h=36`            | `y=720, h=36`              | `y=598, h=110`                | `y=598, h=110`                  | **0 px** |
| `390 × 844`  | `y=788, h=44`            | `y=788, h=44`              | `y=666, h=110`                | `y=666, h=110`                  | **0 px** |
| `360 × 800`  | `y=744, h=44`            | `y=744, h=44`              | `y=622, h=110`                | `y=622, h=110`                  | **0 px** |
| `320 × 568`  | `y=512, h=44`            | `y=512, h=44`              | `y=390, h=110`                | `y=390, h=110`                  | **0 px** |

### 2. Delete (removed dead code)

Deleted the entire disconnected PR #259 mock shell and unreferenced mock component libraries (~6,350 lines removed):

- `apps/web/src/features/spike/SpikeShell.tsx` (859 lines)
- `apps/web/src/features/spike/spikeFixtures.ts` (624 lines)
- `apps/web/src/features/spike/SpikeDesignCanvas.tsx` (555 lines)
- `apps/web/src/features/spike/SpikeAgentDrawer.tsx` (419 lines)
- `apps/web/src/features/spike/SpikeStartScreen.tsx` (279 lines)
- `apps/web/src/features/spike/spikeStore.ts` (272 lines)
- `apps/web/src/features/spike/SpikePreviewCanvas.tsx` (204 lines)
- `apps/web/src/features/spike/SpikeMemorySandboxCanvas.tsx` (186 lines)
- `apps/web/src/features/spike/SpikeFlowGraphCanvas.tsx` (162 lines)
- `apps/web/src/features/spike/SpikeAnnotationsDrawer.tsx` (144 lines)
- `apps/web/src/components/ui/knowns-surfaces.tsx` (971 lines)
- `apps/web/src/components/ui/knowns-agent.tsx` (625 lines)
- `apps/web/src/components/ui/knowns-input.tsx` (458 lines)
- `apps/web/src/components/ui/knowns-observability.tsx` (391 lines)
- Removed 72 dead re-export lines from `apps/web/src/ui/index.ts` and stale section from `CREDITS.md`.

### 3. Bugs as Properties

Every fixed bug is locked as an automated property test:

1. **Confirm dialog non-retrigger & modal inertness** (`apps/web/src/nonblocking-properties.test.tsx`):
   - _Bug on `main`_: `BoardDock`'s confirm `useEffect` depended on `[state, status, voice]`, re-spawning confirms on every board tick and leaving background controls interactive on `360`/`320 px` (36 overlaps, 17 failed transitions).
   - _Property_: Mutating `state.revision` and `status` repeatedly while `agentAsk` is pending keeps exactly 1 `alertdialog`, never auto-approves, marks `[data-lcv-machine="board"]` `inert` + `aria-hidden="true"` while open, and restores cleanly on close/unmount.
2. **Zero-CLS dock height stability** (`apps/web/src/nonblocking-properties.test.tsx`):
   - _Bug on `main`_: `dock-status` used `empty:hidden`, jumping from `0 px` to `32+ px` on non-input WebMCP updates (`0.1169` CLS at `composing(mcp)`).
   - _Property_: Active-board `BoardDock` always mounts `[data-slot="dock-status"]` with fixed `h-5` (never `empty:hidden`) across empty, hint, status, undo, and `agentAsk` states.
3. **Stage-layout containment, non-overlap & missing-row fallback** (`packages/sdk/src/stageMount.test.ts`):
   - _Bug on `main`_: Solver placed `prompt` at `y=732` instead of the real dock height (`y=630..642`) and had no runtime `reserveBox` clamping or missing-row fallback.
   - _Property_: Across 112+ `(width, height)` viewports (`280..3840 × 480..2160`) × all 3 stages, `reserveBox` returns integer pixels strictly inside `[pad, w-pad] × [pad, dockTop-gap]`, enforces `DYNAMIC_CAP = 1`, and clamps safely even when the table is empty or a row is oversized.
4. **Prediction validity, human-override monotonicity & real-unknown preservation** (`packages/sdk/src/predict.test.ts`, `packages/runner/src/predict.test.ts`, `apps/web/src/nonblocking-properties.test.tsx`):
   - _Property_: For every prompt × appType combination, `predictBoardAnswers` emits only valid catalog choices with confidence ∈ `[0, 1]`, never overwrites settled human answers, keeps every field with `confidence < 0.75` marked `needsHuman: true`, never settles real unknowns during one-click **Accept predicted**, and never auto-advances `flow` past `composing`.
5. **Progressive reveal, per-viewport role switch & command-menu consent boundary** (`apps/web/src/nonblocking-properties.test.tsx`):
   - _Property_: `QuestionsSidebar` expands only real unknowns + the active question while collapsing remaining inferable questions to 1-line `Override` rows; `setRoleOverride("desktop" | "tablet" | "mobile" | "auto")` updates `document.documentElement.dataset.role` and switches `BoardView` across all three surface roles cleanly; `Cmd/Ctrl+K` executes reversible actions and never exposes unconfirmed `Hand off` or `Reset`.

### 4. Invariants and Where Each Is Enforced

| Invariant                                                     | What it guarantees                                                                                                                                                                                           | Where enforced                                                                                                                                                                                                               |
| :------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Real runtime & 19 WebMCP tools mounted                        | `main.tsx` loads `./lib/agent`, `App.tsx` mounts `useBoardSlice`, board registers all WebMCP tools                                                                                                           | `scripts/check-css-and-primitives.mjs` (`pnpm check:ui-architecture`), `apps/web/src/webmcp.test.tsx`                                                                                                                        |
| Consequential consent (`consequentialHint`)                   | `board_hand_off`, `board_confirm`, `board_reset`, `board_items_delete` require human approval and never auto-approve                                                                                         | `packages/sdk/src/ops.ts`, `apps/web/src/lib/webmcp.ts`, `packages/cli/src/mcp.ts`, `apps/web/src/webmcp.test.tsx`, `apps/web/src/nonblocking-properties.test.tsx`                                                           |
| Zero background overlap during modal confirm                  | `[data-lcv-machine="board"]` is `inert` + `aria-hidden="true"` while `HostConfirm` is active and cleaned up on unmount                                                                                       | `apps/web/src/ui/overlays.tsx`, `apps/web/src/nonblocking-properties.test.tsx`                                                                                                                                               |
| Real frame heights & no solver drift                          | `stage-layout.json` solved by Gecode within Pumpkin subset; 0 px delta against real header/dock chrome                                                                                                       | `scripts/gen-stage-layout.mjs`, `scripts/check-stage-layout.mjs`, `scripts/prove-stage-layout.mjs`, `packages/sdk/src/stageMount.test.ts`                                                                                    |
| Native CSS fit fallback & calm surface (`DYNAMIC_CAP = 1`)    | Drawers stay bounded by CSS `clamp()` / `calc()` and `reserveBox` clamping even if a table row is missing or stale                                                                                           | `apps/web/src/index.css`, `apps/web/src/features/board/BoardView.tsx`, `packages/sdk/src/stageMount.ts`, `packages/sdk/src/stageMount.test.ts`                                                                               |
| Zero-CLS active dock                                          | Fixed `h-5` status/hint strip and single-row `h-7` suggestion chips keep dock height constant (`110 px`)                                                                                                     | `apps/web/src/features/board/BoardDock.tsx`, `apps/web/src/index.css`, `apps/web/src/nonblocking-properties.test.tsx`                                                                                                        |
| Human-override monotonicity & real unknowns                   | Predictions never overwrite human answers; only high-confidence (`>= 0.75`) fields accept in one click; real unknowns wait for human input                                                                   | `packages/sdk/src/predict.ts`, `packages/sdk/src/predict.test.ts`, `packages/runner/src/predict.test.ts`                                                                                                                     |
| Progressive reveal & per-viewport role switch                 | Composing boards reveal active + real-unknown questions first and collapse remaining inferable rows; `Auto/Desktop/Tablet/Mobile` role switching adapts `BoardView` without altering `shell-header` geometry | `apps/web/src/features/board/QuestionsSidebar.tsx`, `apps/web/src/surfaces/desktop/StartScreen.tsx`, `apps/web/src/lib/media.ts`, `apps/web/src/features/settings/index.tsx`, `apps/web/src/nonblocking-properties.test.tsx` |
| Command palette consent boundary (`⌘K`)                       | Quick commands execute only reversible navigation, drawer, prediction, and role actions; never trigger unconfirmed consequential ops                                                                         | `apps/web/src/features/board/BoardCommandMenu.tsx`, `apps/web/src/nonblocking-properties.test.tsx`                                                                                                                           |
| CSS cascade layering & `@/ui` boundary (`INV-045`, `INV-046`) | Zero `@ui-sdk/core/web.css`, zero unlayered CSS rules, zero raw HTML controls or raw hex outside `index.css`                                                                                                 | `scripts/check-css-and-primitives.mjs`, `pnpm exec vp check`                                                                                                                                                                 |
| Statechart & formal reachability                              | All 16 registered XState machines verified reachable with zero illegal transitions                                                                                                                           | `scripts/machine-registry.ts`, `pnpm verify:formal`, `pnpm test:mbt`                                                                                                                                                         |
| OSS boundary & bundle budgets                                 | Zero private packages, zero auth `.npmrc`, JS/CSS within budget                                                                                                                                              | `scripts/check-oss-boundary.mjs`, `scripts/check-bundle-budget.mjs`                                                                                                                                                          |

## Screenshots

- Desktop 1280 Light: [nonblocking-1280-light.png](img/nonblocking-1280-light.png)
- Desktop 1280 Dark: [nonblocking-1280-dark.png](img/nonblocking-1280-dark.png)
- Mobile 390 Light: [nonblocking-390-light.png](img/nonblocking-390-light.png)
- Mobile 390 Dark: [nonblocking-390-dark.png](img/nonblocking-390-dark.png)
