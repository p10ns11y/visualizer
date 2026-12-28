---
name: project-goals
description: "Apply when you plan, scope, or judge whether Visualizer work is done, or check a new ask with live evidence."
---

# Project goals

Each line is one Visualizer goal, its status, and the check that proves it.

- Build a real app: the agent writes in the opened project folder, and Preview shows that folder's dev server. Not yet (by hand, 28 Dec 2026). No automated test. Judged by the driver.
- Finish the ACP handshake and stream a reply with Grok and Claude. Works (by hand, 28 Dec 2026). No CI test; CI uses an ACP stub.
- Register the WebMCP board tools, and make `board_handoff` respond, with or without native `modelContext`. Works (CI, 28 Dec 2026). Check: `apps/web/ui-check/webmcp.spec.ts` in `pnpm test:e2e`.
- Keep layered CSS, the `@/ui` boundary, and the real runtime. Works (CI, 28 Dec 2026). Check: `pnpm check:ui-architecture`.
- Keep the work area at about 85% of the viewport on Start and 75% in the workspace. Not yet (28 Dec 2026). No test measures it. Judged by the driver.
- Keep elements inside their containers, with no horizontal overflow. Works (CI, 28 Dec 2026). Check: `pnpm check:ui`.
- Keep saved board state across reloads, and never let older copies overwrite newer work. Works (CI, 28 Dec 2026). Check: `board-persistence.test.tsx`, `lib/boardPersistence.test.ts`, and `journey.spec.ts`.
- Carry vowit provenance on commits, and never attest your own PR. Partial (28 Dec 2026): the `hold` job of `vowit` reports it and is advisory.
- Keep repo skills short and in the pstack shape. Works (28 Dec 2026). Check: `pnpm check:skills`.

Live check: serve the ref with `pnpm review:ref <ref>`. Screenshot 1280x800 and 390x844, in light and dark. For agent behavior, run a real ACP session against a temporary project folder with an isolated `VISUALIZER_DATA_DIR`. Record the ref, commit, commands, and counts.
