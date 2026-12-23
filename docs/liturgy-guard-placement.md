# Liturgy Guard placement

This map is the home for Liturgy Guard after project `init` on Visualizer.
Existing Vitest, MBT, and formal checks stay where they are. The four new
directories add layered proofs; they do not replace `packages/*/src/*.test.ts`.

## Placement map

| What                  | Where                                                                                                                                                          |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hand-written oracle   | `docs/liturgy/board-intent.json` (independent of XState `getAdjacencyMap`)                                                                                     |
| Graph exporter (`v1`) | `scripts/liturgy-export-graph.mjs` (`schema_version: "graph-export.v1"`)                                                                                       |
| Liturgy checker       | `scripts/liturgy-check.mjs` + `scripts/liturgy-guard-liturgy.sh`                                                                                               |
| BDD specs             | `tests/bdd/`                                                                                                                                                   |
| Blind TDD             | `tests/tdd/`                                                                                                                                                   |
| Model-based tests     | `tests/mbt/` + `packages/sdk/src/board.mbt.test.ts` (via `pnpm test:mbt`)                                                                                      |
| Property tests        | `tests/pbt/` (seeded randomized sequences and adversarial inputs)                                                                                              |
| Mutation isolation    | `scripts/liturgy-mutate.mjs` + `liturgy-mutate-loader.mjs` (temp dir, no in-place writes)                                                                      |
| RC live HTTP probes   | `scripts/liturgy-rc.mjs` (ephemeral loopback `packages/runner/src/server.ts`)                                                                                  |
| Bidirectional drift   | `scripts/liturgy-drift.mjs` (passing test names ↔ `machine.ts` states/events)                                                                                  |
| Guard scripts         | `scripts/liturgy-guard.sh` and `scripts/liturgy-guard-*.sh`                                                                                                    |
| CI                    | `.github/workflows/liturgy-guard.yml` on pull requests (scoped `LITURGY_LAYERS`) and `.github/workflows/main-release-ci.yml` on `main`/release (all 11 layers) |
| Reviewable invariants | `docs/invariants.md`                                                                                                                                           |
| Pre-push              | `.git/hooks/pre-push`, installed by `scripts/liturgy-guard-install-hooks.sh`                                                                                   |

## Existing homes kept intact

| What                    | Where                                                             |
| ----------------------- | ----------------------------------------------------------------- |
| Workspace unit tests    | `apps/web/src/**/*.test.*`, `packages/*/src/*.test.ts`            |
| Board model-based tests | `packages/sdk/src/board.mbt.test.ts` via `pnpm test:mbt`          |
| Formal reachability     | `scripts/verify-formal.ts` via `pnpm verify:formal`               |
| Repo check              | `pnpm check` (`vp check`, `vp test`, `test:mbt`, `verify:formal`) |
| Docs diagrams           | `pnpm docs:mermaid`                                               |
| UI preflight            | `pnpm check:ui`                                                   |

## Runners

Node 22 runs the proofs with `node --test` and `--experimental-strip-types`.
`scripts/liturgy-register.mjs` resolves extensionless TypeScript imports used by
the SDK. `scripts/liturgy-mutate-register.mjs` redirects only the mutated target
URL to a temporary file under `os.tmpdir()`, so working-tree source files are
never edited during mutation testing. No extra mutation or coverage package is
required.

## Machine-readable report

Setting `LITURGY_REPORT_OUT=<path>` causes `scripts/liturgy-guard.sh` to emit a
`liturgy-report.v1` JSON report containing `{ schema_version, repo, commit, status, layers }`.
When unset, no report file is written.

## Package manager names

`pnpm run liturgy`, `liturgy:bdd`, `liturgy:tdd`, `liturgy:mbt`, `liturgy:pbt`,
`liturgy:mutate`, `liturgy:coverage`, `liturgy:crap`, `liturgy:formal`,
`liturgy:rc`, and `liturgy:guard`.

## Intent Spec vs. Graph Snapshot

- **`docs/liturgy/board-intent.json`** (`liturgy-intent.v1`): compact hand-owned regional rules, guards, forbidden predicates, and behavioral invariants (including `#39`). **Never auto-generated.**
- **`docs/liturgy/board-graph.snapshot.json`** (`graph-export.v1`): auto-generated expanded 12-state / 66-transition snapshot written by `pnpm run liturgy:snapshot` and diff-checked by `pnpm run liturgy` (`diffGraph`).
- **Update flow for an intentional statechart change:**
  1. Edit the regional rule / invariant in `docs/liturgy/board-intent.json` (and `docs/invariants.md` if adding an ID).
  2. Update `packages/sdk/src/machine.ts`.
  3. Run `pnpm run liturgy:snapshot` and verify `pnpm run liturgy` prints `findings=0`.
