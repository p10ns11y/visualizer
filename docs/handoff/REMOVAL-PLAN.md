# Removal plan

What a clean-slate rebuild would not carry. Nothing is deleted in this change; every removal waits for the owner's go. Kept: this pack, `docs/diagrams/gems-reference.png`, `docs/diagrams/gems.png`, `docs/design/TOKENS.md`, `CREDITS.md`, `agent-patterns/*`, `.agents/skills/ui-sdk/**`, `skills-lock.json`, and the scripts marked "port" below.

## Rebuild steps before any removal

1. Replace `packages/core/src/handoff/fixtures/hard-problem.json` and `hard-problem-full.json`, and `docs/evidence/ci-guards/hard-problem*.json`, with one neutral fixture. They contain internal team and bot names that a public repo should not carry. The committed digests change with them.
2. Port, then remove the old copy: `packages/core/src/view/tokens.ts`, `scripts/write-tokens.ts`, `scripts/check-tokens.mjs` with `scripts/check-tokens.allow.json` and `scripts/check-tokens.fixtures/**`, `packages/core/src/start/{phase,schema}.ts`, `packages/core/src/persist/session.ts`, `packages/core/src/flow/intent-oracle.ts`, `packages/core/src/handoff/{export,skeleton,walk,paths}.ts`, `apps/web/src/allow.ts`, `apps/web/src/agent.ts`.

## Proposed removals

| Path | Files | Reason |
| :--- | ---: | :--- |
| `docs/evidence/**` | 801 | Per-PR screenshots and logs; CI artifacts replace them |
| `apps/web/**` | 93 | Rebuilt as `apps/web` plus `packages/ui` (P0, P3–P5); keepers ported first |
| `packages/core/**` | 76 | Rebuilt as `packages/sdk` (P0, P2, P6); keepers ported first |
| `packages/surface-registry/**` | 20 | Hand-written registry; an A2UI catalog replaces it later |
| `packages/liturgy/**` | 23 | Rebuilt to read every machine through the XState graph export (D15); remove outright if D15 is dropped |
| `tests/design/**` | 32 | Replaced by the lean `data-lcv` set (P9) |
| `.cursor/skills/verify-visualizer/**`, `.cursor/skills/formal-verify-visualizer/**` | 4 | Describe the old screens and machine; regenerate after P9 |
| `specs/README.md` | 1 | S5 step-navigation specs belong to the old stepper |
| `scripts/capture-d1.mjs`, `scripts/capture-d2.mjs`, `scripts/capture-screenshots.mjs` | 3 | One-off evidence capture |
| `scripts/export-liturgy-flow.ts`, `scripts/verify-visualizer.mjs`, `scripts/vendor-paths.ts` | 3 | Tied to the old machine and app layout |
| `scripts/check-dogfood.sh`, `scripts/check-dogfood-test.sh` | 2 | Port if the Dogfood rule stays; otherwise remove |
| `docs/ARCHITECTURE-LAYERS.md`, `docs/CRITICAL-FLOWS.md`, `docs/TEST-SUITE.md` | 3 | Describe the current build; [5](05-mechanics.md), [3](03-feature-specs.md) and [7](07-build-prompts.md) replace them, rewritten after P9 |
| `docs/TECH-CHOICES.md` | 1 | Provenance log for the old build; history stays in git; the rebuild starts a new log |
| `docs/decisions/001` to `007` | 7 | Superseded or out of scope (see [8](08-decisions.md)) |
| `docs/design/BUILD-PLAN.md`, `TASTE-SPEC.md`, `BUILDING-STAGE.md`, `DESIGN-SYSTEM.md`, `TOKEN-LAYER-PLAN.md` | 5 | Plans for the old screens; [6](06-design-system.md) carries what still holds |
| `docs/design/refs/README.md` | 1 | Reference lock for v0 |
| `docs/diagrams/asking-handoff.svg`, `fallback-tiers.svg`, `shared-state.svg` | 3 | Old flow diagrams |
| `docs/diagrams/design-tokens.{mmd,png,svg}` | 3 | Regenerate from the rebuilt `tokens.ts` |

Port without change: `scripts/check-pr-body.sh`, `scripts/check-pr-body-test.sh`, `scripts/fetch-ref.sh`, `scripts/test-mbt.ts`, `scripts/verify-formal.ts`, `scripts/verify-mermaid.ts`, `scripts/handoff/check-determinism.mjs`, `scripts/ttv/**`.
