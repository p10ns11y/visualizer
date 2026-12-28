# Project goals

How success is measured for the Visualizer as a whole and for each subsystem. Each goal is a check that can pass or fail, and each says which test, script, or CI job checks it today, or says "not checked yet". Decisions follow [design principles](DESIGN-PRINCIPLES.md) first, then these goals.

Inspired by Lauren ([@poteto](https://x.com/poteto/status/2137630422595231887)).

## Product goal: build a real app

**Check:** a person opens a project folder, a live ACP harness (Grok or Claude) works in that folder, files are written there, and Preview shows that folder's running dev server.

**Status: does not work yet on `main`.** Checked by hand on 28 Dec 2026 with an isolated build of `main`. No automated test covers this end-to-end path: not checked yet.

Gaps found in that run:

- `packages/runner/src/live-harness.ts` creates a disposable `mkdtemp` folder under the system temp directory and passes it to the ACP adapter as the working directory. `stop()` deletes it with `rmSync`. The opened project folder is not used.
- `/runner/workspace/target` returns 404. `docs/RUNNER.md` records these routes as retired on purpose; opening a project folder is the separate Open folder flow (`/runner/folder/*`).
- Preview serves the worked examples (`/runner/examples/<key>`) or, for an opened folder, that folder's own `dev` or `start` script after an explicit click. It is not connected to what the agent produced. The agent output surface renders an A2UI artifact instead.
- When a reply arrives without an ACP plan, `LiveHarness` sends `WORKFLOW_FOLLOW_UP`. In the run, Grok then ran read and search tools outside the scratch folder.
- No approval request appeared, even in `supervised` mode.
- The sandbox boundary (`createSandboxBoundary`) is not wired into the ACP process spawn (issue #216).
- `/runner/agents` reports Gemini as installed based on `PATH` only, but `session/new` fails because the Gemini API key is missing.
- `findBrowser` in `packages/runner/src/capture.ts` looks for `/Applications/Google Chrome.app` on macOS and misses Chrome Canary, so screenshot capture of the agent output failed on a machine that has only Canary.

## Live ACP handshake and streaming

**Check:** Grok and Claude complete `initialize` and `session/new`, and a prompt streams a reply.

**Status:** works today for Grok and Claude, checked by hand on 28 Dec 2026. Not checked yet by an automated test in CI, because CI has no local CLI sign-in and uses an ACP stub for headless checks.

## WebMCP board tools

**Check:** the board tools register and `board_handoff` responds, both when the browser has no native `modelContext` (the polyfill installs `document.modelContext`) and when the browser already has one (the polyfill leaves it alone).

**Checked by:** `apps/web/ui-check/webmcp.spec.ts`, run by `pnpm test:e2e` in the `check` job of `ci` and in `full-ci` of `main-release-ci`.

## UI architecture

**Check:** layered CSS, the `@/ui` primitive boundary, no raw controls or raw hex outside the allowed folders, and the real `App.tsx`, `ui-sdk` agent wiring, and WebMCP bridge still mounted.

**Checked by:** `pnpm check:ui-architecture` (`scripts/check-css-and-primitives.mjs`), run in the `check` job of `ci` and in `full-ci` of `main-release-ci`.

## Calm viewport budget

**Check:** the share of the viewport used by the main work area, and the number of visible controls, per stage. Targets from the calm-interface rule: the work area is at least about 85% of the viewport on Start and at least 75% in the workspace, with at most one secondary panel, top chrome about 6–7% of the viewport height, and no always-on issue-number pills or voice dock.

**Status:** not checked yet. No test counts controls or measures the work-area share.

## Layout containment

**Check:** no horizontal overflow, elements stay inside their containers, and static shell controls do not shift when a drawer opens.

**Checked by:** `pnpm check:ui` (Playwright geometry, bounding-box containment, and overflow) in the `check` job of `ci`. The private layout-prover proof runs in the `layout-prover` workflow and in `pnpm verify:layout` only for maintainers; it is skipped for fork pull requests and when the CLI is not installed.

## State persistence without reversion

**Check:** saved board and project state survives reloads, and stale tabs or older disk copies never overwrite newer work.

**Checked by:** `apps/web/src/board-persistence.test.tsx` and `apps/web/src/lib/boardPersistence.test.ts` (Vitest, `pnpm exec vp test`), and the workspace journey in `apps/web/ui-check/journey.spec.ts` (`pnpm test:e2e`), which includes a reload.

## Provenance

**Check:** commits carry reviewer provenance from `vowit` beside GPG signatures, and no agent attests its own pull request.

**Checked by:** the `hold` job of the `vowit` workflow. It is advisory: while a pull request is open it reports `HOLD` and does not fail the pull request.
