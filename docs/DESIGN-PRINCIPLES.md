# Design principles

Shared memory for the owner and Fleet Desk. These rules are specific to the Visualizer.
Each rule names the check that enforces it, or says the driver judges it.
The agent skill is `.agents/skills/design-principles`.

- Base Principle: the codebase enforces design consistency, so a harness that copies existing patterns still builds correct UI. Check: `pnpm check:ui-architecture`.
- Native-first: use native HTML, then modern CSS, then ui-sdk, then JavaScript only when it is the best UI solution. Check: `pnpm check:ui-architecture` fails on raw controls outside `apps/web/src/components/ui/`.
- One source for UI primitives: primitives live in `apps/web/src/components/ui/` and are re-exported through `@/ui`. Feature code imports from `@/ui`. Every rule in `index.css` stays inside `@layer`. Check: `pnpm check:ui-architecture`.
- One real runtime: keep `App.tsx`, the agent wiring in `lib/agent.ts`, and the WebMCP bridge in `lib/webmcp.ts` mounted. Never fork a parallel shell. Check: `pnpm check:ui-architecture`.
- Calm interface: show one primary surface and at most one secondary panel. Keep top chrome to about 6-7% of the viewport height. Mount panels, pins, inspect layers, and the voice dock only while in use. Judged by the driver.
- UI design law: build slowly, with no hacks to tear down later. Keep geometry, symmetry, and layout stable. Classify each element as always visible or revealed when needed. Judged by the driver.
- OSS boundary: private `@p10ns11y/layout-prover` packages never block outside users. Do not list them in a public `package.json`. Do not commit an `.npmrc` that needs a token. Check: `pnpm check:oss-boundary`.
- Security and privacy: no personal data and no back doors in any build. The runner accepts loopback requests only. Open folder reads and handoff writes go through `createSandboxBoundary`. Check: `server.test.ts` and `sandboxBoundary.test.ts` in `packages/runner`.
- Liturgy records: change `docs/liturgy/board-intent.json` and `board-graph.snapshot.json` only in a change about them, and state the reason in the PR. Check: `bash scripts/liturgy-guard.sh`.
- Docs stay current: every PR updates `README.md`, the relevant docs, and screenshots, and removes stale docs. Judged by the driver.
