# Stage layout

`pnpm gen:stage-layout` writes `stage-layout.json` and `stage-layout.d.ts`. The generator reads the `@/ui` catalog manifest in `scripts/stage-layout-manifest.json`, the `boardMachine` stages `composing`, `reviewing`, and `handedOff`, and the viewports 1280, 1024, 390, 360, and 320. Header and dock heights in that manifest are the measured AppShell chrome: 36 px / 98 px on desktop, 44 px / 116 px on mobile, and 112 px dock at 320–389 px. The live board reads the committed table through the generated type, mounts one dynamic slot per stage, and still fits from CSS grid and reserved boxes when a row is missing or suboptimal. The reviewing and hand-off slots mount the Questions panel in the table slot: left of the canvas on desktop, and the Questions tab on the mobile companion. When that slot is hidden, the board grid stays on two rows so the missing row does not spend an extra gap. The dock keeps its reserved height only while the Suggestions chips are mounted. `pnpm check:css-fit` measures that fallback in a browser.

Each component has a mount flag and a slot. Hard constraints keep every required component mounted, keep every mounted rectangle inside the viewport, keep mounted rectangles from overlapping, keep visible dynamic elements under the calm-surface cap, and keep each static element in the same slot across stages. The objective maximises priority and subtracts a layout-shift penalty.

## Solver

The generator runs the MiniZinc 2.11.1 WebAssembly CLI in Node. It loads `minizinc.wasm` and `minizinc.data` from the `minizinc` npm package and passes `--solver gecode` on every solve. It does not use the default solver. CI runs that WASM build in Node and does not compile Gecode.

The WASM build bundled with `minizinc@4.6.1` reports MiniZinc 2.11.1 and these solvers:

- Gecode 6.6.2 (`org.minizinc.gecode_presolver`)
- Chuffed 0.14.0
- HiGHS 1.16.1
- COIN-BC 2.10.13

`pnpm check:stage-layout` regenerates the table, fails on `git diff --exit-code`, and fails when the solver is not `gecode`.

`visualizer start mcp` exposes the read-only `stage_layout` tool. `{ stage, viewport }` returns the committed row. `resolve: true` re-solves in memory and returns a diff. Extra input keys are rejected. The tool never writes files. WebMCP `board_stage_layout` refuses `resolve`; re-solving stays on `visualizer start mcp`.

## Pumpkin-compatible subset

The MiniZinc model stays inside a subset that Pumpkin, the TU Delft Rust solver, can run later:

- integer and boolean variables only
- no `set of` variables and no `float` variables
- globals limited to `cumulative` and `disjunctive`
- 2D non-overlap written as linear integer inequalities, not `diffn`

`node scripts/scan-stage-layout-mzn.mjs` fails when `scripts/stage-layout.mzn` leaves that subset. The scan is an allowlist: `include` and any call outside `forall`, `exists`, `sum`, `bool2int`, `cumulative`, and `disjunctive` fail.

Each solve passes MiniZinc `--time-limit` and the host kills the solver process on a wall-clock timeout. The generator writes `stage-layout.json` through a temp file and renames it only after every viewport succeeds.

## Invariants

| Invariant             | Where it is enforced                                                                                                                                                    |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fit                   | MiniZinc constraints in `scripts/stage-layout.mzn`; property test `every row fits the viewport`                                                                         |
| No overlap            | Linear integer constraints in the model; property test `mounted components do not overlap`                                                                              |
| Dynamic cap           | Model constraint `dyn_cap`; property test `dynamic cap holds and required components mount`                                                                             |
| Static slot stability | Model constraints on static slots; property test `static components keep the same slot across stages`                                                                   |
| Solver pin            | `scripts/minizinc-wasm.mjs` and `pnpm check:stage-layout`                                                                                                               |
| Pumpkin subset        | `scripts/scan-stage-layout-mzn.mjs`                                                                                                                                     |
| Solve timeout         | `--time-limit` plus a wall-clock kill in `scripts/minizinc-wasm.mjs`                                                                                                    |
| Manifest ids          | `validateManifest` in `scripts/gen-stage-layout.mjs`                                                                                                                    |
| Table proof           | `scripts/prove-stage-layout.mjs` requires exactly the stage × viewport rows from the manifest                                                                           |
| CSS fit fallback      | `scripts/check-css-fit.mjs` runs `css-fit.spec.ts` in a browser for missing and suboptimal rows                                                                         |
| Person confirm        | `needsConfirm` on `hand_off`, `confirm`, `reset`, and `items_delete`; WebMCP asks, MCP returns `CONFIRM_HUMAN_ONLY`                                                     |
| Predicted answers     | `applyPredicted` writes `by: "predicted"`; a person accept or edit promotes the choice to `human`                                                                       |
| Saved board restore   | `App` waits for disk hydration before the first start or board paint so chrome does not jump                                                                            |
| Questions overflow    | `QuestionsSidebar` hides controls that are not fully inside the scrollport immediately, including through button transitions, so they cannot overlap the footer or dock |
| Confirm layout        | Confirm is an overlay; `css-fit.spec.ts` asserts no chrome shift and no interactive overlap at 320 and 360                                                              |
| WebMCP tool list      | `apps/web/src/webmcp.test.tsx` asserts the required `board_*` names stay registered                                                                                     |
