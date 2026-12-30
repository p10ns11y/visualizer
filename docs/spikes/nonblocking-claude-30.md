# [SPIKE][claude] Non-blocking Visualizer flow (30 Dec)

Idea-harvest spike. Draft PR against `canary`, never merged.

## Head Plan (the work)

1. **Root on the real board.** `main.tsx` renders `<App />` again. The mock 37-issue catalog from PR #261 moves behind `?spike` as a lazy chunk. This brings back every WebMCP tool, the ui-sdk agent, and the runner, and the first load no longer ships the catalog.
2. **Decision model in the SDK.** `packages/sdk/src/predict.ts` is a pure, deterministic predictor: prompt text in, one prediction per card (type, who, hold, reach, auth) out. Each prediction has a confidence and the cue words. Below the confidence bar a card is a real unknown.
3. **No wait on the type.** Enter with a confidently predicted type goes straight to the board. An unknown type still shows the pick grid, with the best guess first.
4. **All questions at once, prefilled.** The questions panel shows every card with the prediction preselected and its cue ("from 'shop'"). Only real unknowns say **Needs you**. A person's click overrides a prediction. **Review** accepts the predictions still standing. Agent suggestions keep their own explicit confirm.
5. **Fixed geometry.** The dock status row keeps one fixed line, so agent asks, status text and hints never grow the dock. The confirm prompt opens over a reserved slot, so it never shifts the layout. Overlaps at 360 and 320 px get fixed.
6. **Real frame heights in `stage-layout.json`.** Measure the header and dock, feed them to the manifest, and regenerate. CSS grid still guarantees fit when a row is wrong or missing.
7. **Speed.** Warm the lazy `BoardView` chunk while the person types, so the prompt → board step never waits on the network.
8. **Measure.** A Playwright stress script (CLS, interactive overlaps, WebMCP tools, transitions) runs at 1280 / 1024 / 390 / 360 / 320.

## Tail Plan (end chores and likely friction)

- `pnpm check` and `pnpm check:budget`. Expect the five known `cwd.test.ts` failures on macOS (`/var` vs `/private/var`).
- `check:ui-architecture` raw-control scan covers `src/spike/`. Keep it clean.
- If a machine is added, `verify:formal` needs a registry row, rules and a test. Avoid new machines unless needed.
- Playwright traps: rebuild `dist` before e2e, and use a private port and data dir.
- Screenshots: 1280 and 390, light and dark, under `docs/spikes/img/`.
- PR body draft and `done.txt` go outside the repo.
