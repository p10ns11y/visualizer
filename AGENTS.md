# Agents

## Decisions

The checks are the source of truth. Run `pnpm check`; CI enforces the checked rules.

Repo skills:

1. `.agents/skills/design-principles`: product taste for the Visualizer.
2. `.agents/skills/project-goals`: goals that no test covers yet.

[DESIGN.md](DESIGN.md) is the UI source. Tokens, typography, motion, and layout live there.
Package-boundary and runner rules live in [docs/DESIGN-PRINCIPLES.md](docs/DESIGN-PRINCIPLES.md).
How this repository writes skills and checks: [docs/AGENT-SKILLS.md](docs/AGENT-SKILLS.md).

## ui-sdk & `@/ui`

Before using ui-sdk, follow the ui-sdk skill if installed, and read
`apps/web/node_modules/@ui-sdk/react/docs/llms.txt`.

In `apps/web`, ui-sdk parts own behavior and `ui-sdk-nova` classes in `apps/web/src/components/ui/` style them.
All `@ui-sdk/react` visual wrappers live strictly in `apps/web/src/components/ui/` (`switch`, `radio-group`, `segmented`, `alert-dialog`, `toast`, `token-input`, `trigger-menu`, `button`, `dialog`, etc.) and are re-exported behind `apps/web/src/ui/index.ts` (`@/ui`).
`apps/web/src/index.css` imports `@ui-sdk/core/layer.css` (never `@ui-sdk/core/web.css`) and places every style rule inside explicit `@layer base`, `@layer components`, or `@layer utilities` blocks so Tailwind v4 utilities always win (`INV-045`, `INV-046`).
Feature code (`src/features/**`, `src/shell/**`, `src/surfaces/**`, `src/flows/**`, `src/App.tsx`, `src/main.tsx`) MUST import from `@/ui` and never from `@ui-sdk/*`, `@radix-ui/*`, or `@/components/ui/*` directly.

Excalidraw renders its dialogs outside `.canvas-host`, so theme them through
`.excalidraw.excalidraw-modal-container` as well. jsdom has no layout: the
ui-sdk caret menus need the range stub in `apps/web/src/test-setup.ts`, and
their popups are queried with `{ hidden: true }`.

## Agent surface and dynamism

The live app is dynamic: people and SI agents change the same board through the same events. Keep that wiring mounted on every live surface.

- **One entrypoint, the real runtime.** `apps/web/src/main.tsx` loads `./lib/agent`, then renders `<App />` from `apps/web/src/App.tsx`. `App.tsx` mounts the real board through `useBoardSlice` (`apps/web/src/features/board/index.tsx`), which runs the board XState machines (`boardSessionMachine`, `workspaceStoreMachine`, `webMcpAskMachine`, `workspaceUiMachine`), and the runner through `useRunnerSlice` and the `/runner/` routes. Never replace `App.tsx`, or swap what `main.tsx` renders, with a disconnected prototype shell or mock fixtures. Build a prototype inside `App.tsx` so it runs on the real board, machines, and runner.
- **ui-sdk agent wiring.** `apps/web/src/lib/agent.ts` calls `createAgent()` and `registerTools(agent, { allow: agentAllow })` from `@/ui` (re-exported from `@ui-sdk/react/agent` in `apps/web/src/ui/index.ts`), creates `history`, and attaches the human-edit bridge (`attachHumanEditBridge` in `apps/web/src/lib/agent-bridge.ts`, which posts to `/runner/ui-changes`). It loads only because `main.tsx` imports `./lib/agent`.
- **WebMCP bridge.** `apps/web/src/lib/webmcp.ts` defines `boardTools(bridge)` and `registerBoardTools(bridge)`. `registerBoardTools` reads `navigator.modelContext` and falls back to `document.modelContext`, then calls `registerTool` for each tool. The board calls `registerBoardTools` in a `useEffect`. The tools are `board_handoff`, `board_stage_layout`, `board_stage_catalog`, `board_stage_render`, `board_route_decision`, `board_diagram_render`, `board_elyx_render`, `board_elyx_inspect`, `board_elyx_diagnostics`, and one `board_<op>` tool per board op (`board_prompt`, `board_pick`, `board_answer`, `board_decide`, `board_confirm`, `board_sheet_add`, `board_items_label`, `board_items_delete`, `board_review`, `board_edit`, `board_hand_off`, `board_reset`). `board_handoff`, `board_stage_layout` and `board_stage_catalog` are read-only. `board_stage_render` posts a json-render spec to `/runner/stage/spec` (spike, see `docs/spikes/json-render-ssr.md`). `apps/web/src/lib/webmcp-journey.ts` adds `board_journey_state` (read-only: stage, status line, path and next actions), `board_journey_start`, `board_journey_act` (one of the next actions; `finish` still asks the person in the page) and `board_journey_travel`. The CLI MCP server mirrors them as `journey_state`, `journey_start` and `journey_act` (spike, see `docs/spikes/journey-claude-30.md`).
- **How to verify.** `pnpm check:ui-architecture` fails when `main.tsx` stops rendering `<App />` or renders another root beside it, drops `import "./lib/agent"`, when `lib/agent.ts` drops `createAgent` or `registerTools`, when `App.tsx` drops `useBoardSlice`, or when the board stops calling `registerBoardTools`. Its raw-control check covers every folder under `apps/web/src/`, including new folders, except `apps/web/src/components/ui/` (where the `@/ui` primitives wrap native controls) and `apps/web/src/archive/`. `pnpm test:e2e` runs `apps/web/ui-check/webmcp.spec.ts`, which installs a test `modelContext` on `navigator` or `document` before load, opens the real app in Chromium, and checks that the tools register and that `board_handoff` returns the board handoff. `apps/web/src/webmcp.test.tsx` covers the same bridge in jsdom.
- **WebMCP polyfill.** Before rendering `<App />`, `apps/web/src/main.tsx` loads `@w3c/webmcp-polyfill/auto` only in a secure context and only when neither `document.modelContext` nor `navigator.modelContext` exists. Browsers with native WebMCP keep their native `modelContext` untouched; standard Chromium, Safari, and Firefox on `localhost` or `https` get `document.modelContext` from the polyfill. Keep this conditional load.

## Toolchain & Checks (Vite+)

Run from the monorepo root:

- `pnpm check:ui-architecture` (blind-copy-safe CSS cascade layering, zero `@ui-sdk/core/web.css`, shadcn primitive boundary, zero raw controls/hex in every `apps/web/src/` folder except `components/ui/` and `archive/`, ui-sdk agent and WebMCP wiring still mounted)
- `pnpm exec vp check` (Oxfmt, Oxlint type-aware lint + UI rules, typecheck)
- `pnpm exec vp test` (Vitest across all 4 workspace packages)
- `pnpm exec vp run build` (web + CLI builds)
- `pnpm test:handoff` (SDK handoff SHA-256 & `boardMachine`)
- `pnpm docs:mermaid` (Mermaid diagrams; `note` is a keyword in state diagrams, never name a state `note`)
- `pnpm preflight` (Elyx CLI, six worked-example screens, and preview assets)
- `pnpm test:parity` (`pnpm start` and `pnpm dev` serve the same Design screens and example previews)
- `pnpm check:elyx` (whole-project `elyx diagnostics`; fails if `@elyx-design/cli` is missing)
- `pnpm check:ui` (Playwright geometry, bounding-box containment, overflow, CTA, focus, and axe preflight)

## Design & UI

Read `DESIGN.md` before adding or editing any screen in `apps/web`.
Reuse `@/ui` first; install missing standard primitives from `ui-sdk-nova` (`pnpm dlx shadcn@latest add <name>` in `apps/web`) and re-export them from `apps/web/src/ui/index.ts`. Never hand-roll raw `<button>`, `<input>`, `<select>`, `<dialog>`, or `<textarea>` controls or pull non-`ui-sdk` Radix copies.
Keep the `AppShell` frame and header, follow the one-viewport and zero-overflow rules across `1280 / 390 / 360 / 320 px`, and use semantic tokens from `apps/web/src/index.css` with zero raw hex literals.
Prove AppShell geometry with `apps/web/src/shell/geometry-kernel.ts` RoleContract locks (`INV-048`–`INV-050`) across `280–3840px`.
Run `pnpm check:ui` and inspect fresh light/dark screenshots at `1280` and `320 px` against the checklist in `DESIGN.md` before opening a PR.

## Workflow, Statecharts & PR Enforcement

Follow `.github/pull_request_template.md` on every PR:

- **Every visible click must work end-to-end:** Never leave stubbed, disconnected, or decorative controls visible. Move unfinished or retired UI into `apps/web/src/archive/` instead of deleting it.
- **Statecharts over loose booleans:** Put multi-state UI or flow transitions in an explicit XState machine (e.g. `workspaceUiMachine` with mutually exclusive left `Questions` / right `Agent` & `Workspace` drawers, `diagramCanvasMachine`, `boardSessionMachine`, `voiceDockMachine`), register it in `scripts/machine-registry.ts` with `.rules.json` and `.test.ts`, and verify with `pnpm verify:formal` and `bash scripts/liturgy-guard.sh`.
- **Dedicated canvas boundaries:** Keep **Design** (`app`) strictly on `ElyxCanvas` (read-only `@elyx-design/cli` 2x Retina + multi-axis `@context` rendering + Adaptate v4 contracts in `packages/sdk/src/elyx-contract.ts` + Code Components via `ElyxRenderRoot` in `apps/web/package.json` + project workflows in `.agents/elyx/workflows/`), **System** (`system`) strictly on `ArchifyLiteCanvas` (`View | Edit`), and reserve Excalidraw (`CanvasPane`) exclusively for **Freehand** (`+`) sheets with confirmed removal (`applyRemoveSheet`). Give every drawer and popover a consistent `Esc ×` close button.
- **Agent connect sidebar:** The Agent panel keeps harness status, the Grok / Claude Code / Claude Agent / Gemini selector, the exact command to run, one primary button driven by `harnessConnectionMachine` (Connect / Connecting… / Disconnect / Try again), and, once connected, the conversation (prompt and streamed reply) in place of the harness list. Free text from the prompt dock goes to the connected session after board rules, with board pictures; the dock never calls `/runner/start`, shows Stop while the harness works, and keeps the draft when the session ended. A handoff staged by **Start in agent** (`handoffStageMachine`) shows as **Handoff attached** before Connect, goes to the session once, and later only as **Update handoff** change records. Retired session, permission, ACP/MCP/SDK, and folder-picker UI lives in `apps/web/src/archive/`.
- **Open folder owns folders:** Choosing and inspecting a local project folder lives only in `apps/web/src/features/folder/` and the `/runner/folder/*` routes (`packages/runner/src/projectFolder.ts`), never in the Agent panel. Every folder read goes through `createSandboxBoundary`; opening never starts a process, and Preview runs a `dev` or `start` script only on an explicit click (`INV-028`–`INV-030`). Test runs set `VISUALIZER_FOLDER_PICKER=manual` so no native dialog opens.
- **A2UI over AG-UI:** Visualizer renders admitted `A2UI_SURFACE` envelopes over AG-UI with the Zod catalog in `packages/sdk/src/surfaces.ts` and `apps/web/src/features/runner/SurfaceView.tsx`. Never drop, defer, or replace it with TanStack SI.
- **Surface capability matrix (`packages/sdk/src/capabilities.ts`):** Keep presentational surfaces thin (`apps/web/src/surfaces/`) and headless flows shared (`apps/web/src/flows/`). Desktop = full-viewport canvas + floating overlays + Agent + Zen; Tablet = pen-first full-viewport canvas; Mobile = calm single latest-session companion.
- **Codified typography:** Apply the font family, weight, italic, and monospace log rules documented in `DESIGN.md` (`.type-display`, `.type-ui-label`, `.type-strong`, `.type-emphasis`, `.type-eyebrow`, `.type-mono-num`, `.type-log`).
- **Keep docs current:** After completing a coding session that changes flows, surfaces, or commands, update `README.md`, `DESIGN.md`, `AGENTS.md`, relevant docs, and screenshots before merging. Clean stale README or docs sections when behavior changed or was removed.
- **Commit & PR hygiene:** Use signed commits (`git commit -S`) on machines that hold the operator keys, allow `Co-authored-by` trailers carrying the owner's Gmail, keep design-system naming neutral, and never include local paths or private hostnames in PR bodies or commits.

## Commit Provenance (`vowit` + GPG)

Standing rule for every coding worker (Claude on `mac-mini`, `agy` on `laptop-1`, Grok 4.7 in cloud):

- Personal GPG keys stay strictly on `laptop-1` and `mac-mini`. Cloud VMs hold zero signing secrets.
- Existing GPG commit signing continues on those operator machines. `vowit` is advisory provenance beside GPG.
- Workers never hold `vowit` attestation keys. No agent ever self-attests its own pull request.
- While a pull request is open, advisory CI reports `HOLD` (`missing_note`). Hold mode never blocks or fails the pull request.
- Only Fleet Desk runs `vowit sign --commit <sha> --attach-note` on `mac-mini` and pushes `refs/notes/vowit` after independent review passes.
- Optional commit trailers (`Issue: #<num>`, `Worker: claude|agy|grok`) are encouraged for human traceability.
- Public verify uses `vowit/keyring.json`. It enrolls the `mac-mini` reviewer key (`sign_key_id` `d62e94d3f6349f7c`) and the `laptop-1` reviewer key (`sign_key_id` `0489337110956503`); see `vowit/README.md`.
