# Project goals

Shared memory for the owner and Fleet Desk. Each line is one Visualizer goal and the check that proves it.
Goal status lives in GitHub issues or Linear (KSP ids), not in this file.
The agent skill is `.agents/skills/project-goals`.
A short summary of the #297 goals is in [goals-summary.md](goals-summary.md).

- Build a real app: the agent writes in the opened project folder, and Preview shows that folder's dev server. No automated test yet. Judged by the driver.
- Finish the ACP handshake and stream a reply with Grok and Claude. No CI test; CI uses an ACP stub. Judged by the driver.
- Register the WebMCP board tools, and make `board_handoff` respond, with or without native `modelContext`. Check: `apps/web/ui-check/webmcp.spec.ts` in `pnpm test:e2e`.
- Keep layered CSS, the `@/ui` boundary, and the real runtime. Check: `pnpm check:ui-architecture`.
- Keep the work area at about 85% of the viewport on Start and 75% in the workspace. No test measures it yet. Judged by the driver.
- Keep elements inside their containers, with no horizontal overflow. Check: `pnpm check:ui`.
- Keep saved board state across reloads, and never let older copies overwrite newer work. Check: `board-persistence.test.tsx`, `lib/boardPersistence.test.ts`, and `journey.spec.ts`.
- Carry vowit provenance on commits, and never attest your own PR. Check: the `hold` job of `vowit` (advisory).
- Keep repo skills short and in the pstack shape. Check: `pnpm check:skills`.
- Keep private layout-prover packages out of public installs. Check: `pnpm check:oss-boundary`.
- A small model through Visualizer reaches 60–80% of a frontier model's default score in its own company's harness, and a frontier model through Visualizer reaches 1.8–2.0× that default. No test yet, see #297.
- Keep every agent action in a tamper-evident log that `pnpm audit:verify` checks, and send nothing off the machine without consent. No test yet, see #297.
- Be understood and loved at first sight: purpose clear in 5 s, first action within 10 s, unaided first task. No test yet, see #297.
- Stay in use for months and become a favorite: day-30 retention at least 60%, 'very disappointed' at least 40%, usage counted locally with consent. No test yet, see #297.

Live check: serve the ref with `pnpm review:ref <ref>`. Screenshot 1280x800 and 390x844, in light and dark. For agent behavior, run a real ACP session against a temporary project folder with an isolated `VISUALIZER_DATA_DIR`.
