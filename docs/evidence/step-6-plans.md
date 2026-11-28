# Step 6 plans

Export handoff, a view-coverage check, and the front page. Visual design stays on a later pull request.

## Head plan

- [x] At the done stage, produce one JSON with the answers, the design, and the tool choices. The model field is `"unset"` when none is chosen, and the chosen id when one is set. Reset clears that id.
- [x] Copy and download that JSON only. The export makes no model call and no network call. A test fails if fetch, XHR, or WebSocket runs during export.
- [x] A test that CI runs fails when any (mode, stage) pair from the flow graph has no view in the stage-to-view map.
- [x] The WebMCP allow list permits `settle` beside `nudge`. Name both in the pull request body.
- [x] Clear `settled` when the what answer changes, the same way the design is cleared. Add a test.
- [x] Expose the export through the existing snapshot and query bridge as read-only data. No new act path beyond the allow callback.
- [x] README is a few lines plus the existing flow diagram. No hero image. One line says the 626 kB main chunk is accepted for v0 and needs no further split. Repeat that note in docs/evidence.
- [x] Unit tests cover the export shape with and without a model, the coverage check, and the settled reset. A critical flow reaches done and exports.

Checks: `pnpm docs:mermaid`, `pnpm typecheck`, `pnpm test`, `pnpm test:critical-flows`, `pnpm test:mbt`, `pnpm verify:formal`, `pnpm build`.

## Tail plan

- [x] Update `docs/CRITICAL-FLOWS.md`, `docs/ARCHITECTURE-LAYERS.md`, `docs/TEST-SUITE.md`, `README.md`, `.cursor/skills/verify-visualizer/`, and `docs/TECH-CHOICES.md`.
- [x] Leave the formal sync commit where it is. This step does not change the covered transitions.
- [x] Save `step-6-wide` (1280×800) and `step-6-narrow` (390×844) of the done stage with the export.
- [x] Keep the [`adaptate`](https://github.com/p10ns11y/adaptate) credit. The screen schema still uses it.
- [x] Rollback is reverting this pull request. `main` at `399aa7f` stays as it is.

The 626 kB main chunk is accepted for v0 and needs no further split.
