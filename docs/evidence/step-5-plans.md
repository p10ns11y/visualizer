# Step 5 plans

The edit layer and optional tool choices. The handoff stays on a later pull request.

## Head plan

- [x] Editing selects a wireframe element, moves it with the pointer and with the keyboard, and opens its page in the app.
- [x] Edits write the design. `openGaps(answers, design)` runs again on every edit. A move opens a layout decision. A new page opens a route decision.
- [x] Choosing tools picks from a short preset list in a data file. Start leaves that stage with no choice. It records the picks only.
- [x] A board mark exposes the design and the tool picks on the existing snapshot and query bridge. Edits go through component actions on the existing allow callback.
- [x] The event log stays on flow-graph events. The flow graph itself stays as it is.
- [x] Load the edit layer when the stage needs it, so the first chunk stays near its current size.
- [x] Unit tests cover design edits and the recomputed cards. A critical flow moves one element, sees the cards change, leaves tools unpicked, and reaches building.

Checks: `pnpm docs:mermaid`, `pnpm typecheck`, `pnpm test`, `pnpm test:critical-flows`, `pnpm test:mbt`, `pnpm verify:formal`, `pnpm build`.

## Tail plan

- [x] Update `docs/CRITICAL-FLOWS.md`, `docs/ARCHITECTURE-LAYERS.md`, `docs/TEST-SUITE.md`, `README.md`, `.cursor/skills/verify-visualizer/`, and `docs/TECH-CHOICES.md`.
- [x] Leave the formal sync commit on the stored-snapshot record. This step does not change the covered transitions.
- [x] Keep the edit and tools regions on the full-height stage. The preview fills the height, the move hint and the tool picker sit under the questions, and the event log stays a compact strip. Do not add a second stage label.
- [x] Save `step-5-wide` (1280×800) and `step-5-narrow` (390×844).
- [x] Keep the [`adaptate`](https://github.com/p10ns11y/adaptate) credit. The screen schema still uses it.
- [x] Rollback is reverting this pull request. The asking branch stays as it is.
- [x] Do not start step 6.
