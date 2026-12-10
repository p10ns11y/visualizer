# 7. Build prompts, in strict order

Run one prompt per pass. Do not start the next until the current one's verification command exits 0 on CI. Every prompt gets this pack as context and follows the same rules: subtract first, deletable seams, near-zero comments, normal commits.

Failing-spec queue: a known flaw or missing behaviour enters as a spec marked expected-to-fail (`test.fails` in Vitest). Each PR makes one pass that turns one spec green and removes its mark. Liturgy checks every machine and the queued specs against the hand-written intent oracle, so a new flaw shows up as a red spec, never a silent pass.

Run each prompt the way the [live-engine skill](https://github.com/p10ns11y/plugins/tree/main/live-engine) describes: the prompt is the one live working set; stay in focus mode; add no extra specialists; verify claims and run the verification command before anything irreversible (merge, delete, publish); then compact before the next prompt.

```mermaid
flowchart TB
  P0a["P0a Pruning pass"] --> P0["P0 Thin slice: SDK + UI SDK + WebMCP + MCP"]
  P0 --> P1["P1 Design system"]
  P1 --> P2["P2 State core"]
  P2 --> P3["P3 Start board"]
  P3 --> P4["P4 Canvas and sheets"]
  P4 --> P5["P5 Sidebar, questions, decision cards"]
  P5 --> P6["P6 Handoff"]
  P6 --> P7["P7 Agent surfaces, CLI, -p"]
  P7 --> P7a["P7a A2UI and AG-UI"]
  P7a --> P8["P8 ACP and Connections status"]
  P8 --> P9["P9 Lean e2e, accessibility, budgets, docs"]
```

## P0a Pruning pass

- **Inputs:** [Pruning plan](REMOVAL-PLAN.md) and its example links.
- **Build:** Add the neutral fixture first; the old internal-name fixtures are deletion candidates, deleted only after the owner's go. Then decide what to delete by checking the preserved external example links: code those examples show as needed stays; code they do not represent, and that the new design does not need, is a deletion candidate. Delete just enough (outdated calls, duplicates, dead code), keep liturgy and `surface-registry`, and list every candidate with a reason. Nothing is deleted until the owner's go.
- **Acceptance:** the candidate list is approved; after deletion, typecheck, tests and liturgy still pass.
- **Verify:** `pnpm typecheck && pnpm test && pnpm liturgy`

## P0 Thin slice

- **Inputs:** [5. Mechanics](05-mechanics.md) layers and SDK surface.
- **Build:** A pnpm workspace with `packages/sdk` (core), `packages/ui` (UI SDK), `packages/cli` (bin `visualizer`, package `@p10ns11y/visualizer`) and `apps/web`. A tiny app with one sheet and one sticky note: `createVisualizer()`, `canvas.sheet("app").add(note)` and `handoff()` in the core; a React component over it built on ui-sdk; WebMCP `snapshot` and `act` registered through `@ui-sdk/react/agent`; `visualizer start mcp` exposing `sheet_add` and `handoff` over stdio. This doubles as the starter template.
- **Acceptance:** adding the note through the UI, through WebMCP and through an MCP client gives byte-identical `handoff()` output.
- **Starter skeleton** (every later prompt grows this tree; nothing is added outside it):

```text
package.json            pnpm workspace, scripts: typecheck test test:contract test:cli test:handoff test:mbt verify:formal liturgy test:e2e check:tokens docs:mermaid build
pnpm-workspace.yaml     packages/*, apps/*
packages/sdk/src/       index.ts (createVisualizer) · flow/ · start/ · sheets/ · ask/ · decide/ · handoff/ · persist/ · bridge/ (AG-UI events to adaptate-validated A2UI surface JSON) · view/tokens.ts
packages/surface-registry/  A2UI catalog seed: lookup, assertRegistry, catalog.json export
packages/ui/src/        components over the SDK, ui-sdk + shadcn, agent.ts (WebMCP registration, allow list), a2ui/ (renderer)
packages/cli/src/       bin.ts (start, start sdk, start mcp, mcp init, -p) · mcp.ts · acp.ts · server.ts
packages/liturgy/       machine checks over the XState graph export plus the intent oracle
apps/web/src/           main.tsx · App.tsx · tokens.css (generated)
tests/e2e/              critical paths only, data-lcv marks
docs/                   this pack, kept current
visualizer.config.json  host, port, ACP harness commands (local, no keys)
```

- **Verify:** `pnpm typecheck && pnpm test && pnpm test:contract`

## P1 Design system

- **Inputs:** [6. Design system](06-design-system.md), `packages/core/src/view/tokens.ts` and `scripts/check-tokens.mjs` from the current repo.
- **Build:** Port `tokens.ts` and the generator; map Tailwind and shadcn variables onto the token names; add the token lint and contrast tests; light, dark and the Settings override.
- **Acceptance:** AC-12, AC-13.
- **Verify:** `pnpm test && pnpm check:tokens`

## P2 State core

- **Inputs:** [5. Mechanics](05-mechanics.md) state section; `startPhase`, `persist/session.ts` and `flow/intent-oracle.ts` from the current repo.
- **Build:** `boardMachine` on the latest XState v6 beta (regions flow, assist, acp; no mode region), `startPhase`, `Context` with `sheets`, versioned session storage, the hand-written intent oracle, and liturgy re-grounded: it reads every machine through the XState graph export and checks the failing-spec queue against the oracle. Seed the #39 flaw (reset drops the chosen choice) as an expected-to-fail spec.
- **Acceptance:** every state reachable, no deadlock, every transition covered, oracle equals each machine, AC-16, AC-19 (liturgy fails on the seeded flaw).
- **Verify:** `pnpm test && pnpm test:mbt && pnpm verify:formal && pnpm liturgy`

## P3 Start board

- **Inputs:** [3. Feature specs](03-feature-specs.md) F1, F10; the App sheet in [4. Sheets](04-sheets.md).
- **Build:** Empty board, six starter cards with the Web group, the docked input with Dictate and Attach, Settings, the 240 ms chrome fade.
- **Acceptance:** AC-01, AC-02.
- **Verify:** `pnpm test && pnpm test:e2e -- start`

## P4 Canvas and sheets

- **Inputs:** F2, F3; the four sheet diagrams.
- **Build:** Excalidraw canvas, corner pill tabs (App, System, Connections, +), pen, arrows, sticky notes, text, keyboard paths; the App sheet starts from the picked type's wireframe.
- **Acceptance:** every item can be added, moved and removed by keyboard; sheets round-trip through a reload.
- **Verify:** `pnpm test && pnpm test:e2e -- canvas`

## P5 Sidebar, questions, decision cards

- **Inputs:** F4, F5; `ask/*` and `decide/*` from the current repo.
- **Build:** The folding sidebar with SDK, MCP and ACP entries; who, hold and reach one at a time; gap rules; decision records with agent suggestions and Confirm.
- **Acceptance:** AC-03, AC-04; agent picks stay `by: agent` until Confirm (AC-07 runs in P7).
- **Verify:** `pnpm test && pnpm test:e2e -- decide`

## P6 Handoff

- **Inputs:** F6; `handoff/*` and its fixtures from the current repo, with the neutral fixture added in P0a.
- **Build:** The handoff export with the optional `sheets` key, Copy, Download and the skeleton file; committed SHA-256 per fixture.
- **Acceptance:** AC-05, AC-06.
- **Verify:** `pnpm test:handoff`

## P7 Agent surfaces, CLI, `-p`

- **Inputs:** F8; the CLI table and `-p` sequence in [5. Mechanics](05-mechanics.md).
- **Build:** Full WebMCP tool set with the allow list, the MCP tools table, `start`, `start sdk`, `start mcp`, `mcp init --client`, and `-p` with `--pick` and `--answer`.
- **Acceptance:** AC-07, AC-08, AC-09, AC-10.
- **Verify:** `pnpm test:contract && pnpm test:cli`

## P7a A2UI and AG-UI

- **Inputs:** [5. Mechanics](05-mechanics.md) A2UI and AG-UI, validation (D17), renderer (D20) and catalog version (D27); `packages/surface-registry`.
- **Build:** The AG-UI bridge (the ACP client and the browser agent adapter translate their streams into AG-UI events); A2UI surface JSON validated with adaptate (`parse` and the stream validators); the `catalog.json` export from `packages/surface-registry` (catalog version per D27, default v0.9.1); a renderer per D20 that draws shadcn components with our tokens in the sidebar or on the canvas. Actions go only through SDK operations. Unknown or invalid components are rejected with `UNKNOWN_NAME` or `INVALID_PROPS` and logged.
- **Acceptance:** AC-20.
- **Verify:** `pnpm test -- a2ui && pnpm test:contract`

## P8 ACP and Connections status

- **Inputs:** F8, F9; the ACP sequence; `@agentclientprotocol/sdk`.
- **Build:** Harness list from local config, spawn on pick, System sheet sent as context, read-only Vercel status per node on the Connections sheet, decision help as agent suggestions.
- **Acceptance:** AC-11; status never writes to a provider.
- **Verify:** `pnpm test -- acp`

## P9 Lean e2e, accessibility, budgets, docs

- **Inputs:** [2. Outcomes and acceptance](02-outcomes-and-acceptance.md).
- **Build:** Propose `data-lcv` marks in a table first and keep only the critical paths: start to pick, canvas edit, decide, handoff, agent run, reload. Axe, keyboard, reduced-motion and time-to-value checks. README and the docs updated to match.
- **Acceptance:** AC-14, AC-15, AC-17, AC-18; every AC above green.
- **Verify:** `pnpm test:e2e && pnpm docs:mermaid && pnpm build`

Next: [7b. Harness design briefs](07b-harness-design-briefs.md).
