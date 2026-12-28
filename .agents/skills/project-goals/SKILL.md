---
name: project-goals
description: "Apply when you plan, scope, or judge whether Visualizer work is done, or check a new ask with live evidence."
---

# Project goals

Status is tracked in GitHub issues or Linear (KSP ids), not in this repo.
Shared memory: `docs/PROJECT-GOALS.md`. Findings from live runs: `docs/EMPIRICAL-RESEARCH.md`.

- Build a real app: the agent writes in the opened project folder, and Preview shows that folder's dev server. No automated test yet. Judged by the driver.
- Finish the ACP handshake and stream a reply with Grok and Claude. No CI test; CI uses an ACP stub. Judged by the driver.
- Register the WebMCP board tools, and make `board_handoff` respond, with or without native `modelContext`. Check: `apps/web/ui-check/webmcp.spec.ts` in `pnpm test:e2e`.
- Keep layered CSS, the `@/ui` boundary, and the real runtime. Check: `pnpm check:ui-architecture`.
- Keep the work area at about 85% of the viewport on Start and 75% in the workspace. No test measures it yet. Judged by the driver.
- Keep elements inside their containers, with no horizontal overflow. Check: `pnpm check:ui`.
- Keep saved board state across reloads, and never let older copies overwrite newer work. Check: `board-persistence.test.tsx`, `lib/boardPersistence.test.ts`, and `journey.spec.ts`.
- Carry vowit provenance on commits, and never attest your own PR. Check: the `hold` job of `vowit` (advisory).
- Keep repo skills short and in the pstack shape. Check: `pnpm check:skills`.

Live check: serve the ref with `pnpm review:ref <ref>`. Screenshot 1280x800 and 390x844, in light and dark. For agent behavior, run a real ACP session against a temporary project folder with an isolated `VISUALIZER_DATA_DIR`. Record the ref, commit, commands, and counts.
