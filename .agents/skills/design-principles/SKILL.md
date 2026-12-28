---
name: design-principles
description: "Apply when you change or review Visualizer UI, the app runtime, the Liturgy records, or the public package boundary."
---

# Design principles

These rules are specific to the Visualizer. Each line names the check that proves it.
The checks enforce the rules, with or without any skill installed.
Shared memory with the reasons: `docs/DESIGN-PRINCIPLES.md`.

- Import UI in feature code from `@/ui` only. Keep every rule in `index.css` inside `@layer`. Check: `pnpm check:ui-architecture`.
- Use native HTML before CSS, ui-sdk, or JavaScript. Check: `pnpm check:ui-architecture` fails on raw controls outside `components/ui/`.
- Keep the real `App.tsx`, the agent wiring in `lib/agent.ts`, and the WebMCP bridge in `lib/webmcp.ts` mounted. Check: `pnpm check:ui-architecture`.
- Keep private `@p10ns11y/layout-prover` packages out of every `package.json`. Commit no `.npmrc` that needs a token. Check: `pnpm check:oss-boundary`.
- Accept runner requests from loopback only. Read opened folders and write handoffs only inside the sandbox. Check: `server.test.ts` and `sandboxBoundary.test.ts` in `packages/runner`.
- Change `docs/liturgy/board-intent.json` and `board-graph.snapshot.json` only in a change about them. Check: `bash scripts/liturgy-guard.sh`.
- Keep one primary surface and at most one secondary panel. Mount panels and docks only while in use. Judged by the driver.
- Keep geometry, symmetry, and layout stable. Update `README.md`, docs, and screenshots in the same PR. Judged by the driver.
