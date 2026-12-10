# 7. Build prompts, in strict order

Build in the order below, one prompt per pass. Each prompt builds on the one before it, so start the next prompt when the current one's verification command passes on CI. Each prompt gets this whole pack as context.

**Rules for every prompt**

- Subtract first: write the smallest code that meets the prompt, and copy no code from the old app source.
- Keep seams deletable, so a part can be replaced without touching the rest.
- Write almost no comments; make the code and tests explain it.
- Use normal commits.
- Run each prompt the [live-engine](https://github.com/p10ns11y/plugins/tree/main/live-engine) way: the prompt is the one live working set, stay in focus mode, add no extra specialists, check claims and run the verification command before anything you cannot undo (merge, delete, publish), then compact before the next prompt.

**Failing-spec queue.** A known flaw or a missing behaviour goes in as a spec marked expected-to-fail (`test.fails` in Vitest). Each PR turns one such spec green and removes its mark. Liturgy checks every machine and the queued specs against the hand-written intent oracle (D15). So a new flaw turns a spec red, where it can be seen.

**Order.** Start from a clean `main`, which holds this pack and the current docs it cites (D19). Prove the spine from SDK to agents first (P0, D4). Then tokens, state, screens, handoff, agents and polish.

```mermaid
flowchart TB
  P0["P0 Thin slice: SDK + UI SDK + WebMCP + MCP"] --> P1["P1 Design system"]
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

## P0 Thin slice

- **Goal:** Prove that the SDK core, the UI SDK, WebMCP and MCP give the same result.
- **Context:** The SDK core is the only path to state; the app and every agent surface are adapters over it (D3). A thin slice tests that spine before any feature work, so later prompts build on a proven base (D4). The slice also serves as the starter template for all three builds. The build starts from a clean `main`, so there is no old code to carry over: write every part new. The old code on the [`prototype` branch](https://github.com/p10ns11y/visualizer/tree/prototype) is reference material to read, not code to reuse.
- **Inputs:** [5. Mechanics](05-mechanics.md), Layers and SDK surface.
- **Build:**
  - A pnpm workspace with `packages/sdk` (core), `packages/ui` (UI SDK), `packages/cli` (bin `visualizer`, package `@p10ns11y/visualizer`) and `apps/web`.
  - A tiny app with one sheet and one sticky note: `createVisualizer()`, `canvas.sheet("app").add(note)` and `handoff()` in the core.
  - A React component over the core, built on ui-sdk.
  - WebMCP `snapshot` and `act`, registered through `@ui-sdk/react/agent`.
  - `visualizer start mcp`, exposing `sheet_add` and `handoff` over stdio.
- **Done when:** adding the note through the UI, through WebMCP and through an MCP client gives byte-identical `handoff()` output.
- **Starter skeleton** (every later prompt grows this tree; add nothing outside it):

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

- **Goal:** Set up the tokens in the new workspace so every screen uses one source of colour, type and motion.
- **Context:** The look is fixed: tokens first, then components, then screens (O5). ui-sdk gives behaviour and shadcn gives the look (D13). Building tokens before screens stops each screen from inventing its own colours. The layout proportions are open decisions with recommendations: the desktop split is golden ratio, canvas about 62% and sidebar about 38%, with a sidebar minimum of about 320 px (D29).
- **Inputs:** [6. Design system](06-design-system.md); the token names and values in [6](06-design-system.md) and `docs/design/TOKENS.md`. The prototype's [`packages/core/src/view/tokens.ts`](https://github.com/p10ns11y/visualizer/blob/prototype/packages/core/src/view/tokens.ts) and [`scripts/check-tokens.mjs`](https://github.com/p10ns11y/visualizer/blob/prototype/scripts/check-tokens.mjs) are reference reading, not code to reuse.
- **Build:**
  - Write `tokens.ts` and its generator from the token tables in [6](06-design-system.md).
  - Map Tailwind and shadcn variables onto the token names.
  - Add the token lint and the contrast tests.
  - Support light, dark and the Settings override.
- **Done when:** AC-12 and AC-13 pass.
- **Verify:** `pnpm test && pnpm check:tokens`

## P2 State core

- **Goal:** Build the state machine and the checks that keep it honest.
- **Context:** XState v6 owns the flow state (D1). `startPhase` is a pure function derived from context, so it cannot drift after a restore (D2). Liturgy stays, re-grounded so it catches real design flaws (D15, O6). Model-based tests read paths from the machine itself (D18).
- **Inputs:** [5. Mechanics](05-mechanics.md), State; the state model in [5](05-mechanics.md). The prototype's `startPhase`, `persist/session.ts` and `flow/intent-oracle.ts` in [`packages/core`](https://github.com/p10ns11y/visualizer/tree/prototype/packages/core) are reference reading, not code to reuse.
- **Build:**
  - `boardMachine` on the latest XState v6 beta, with the regions flow, assist and acp, and no mode region.
  - `startPhase`, and a `Context` with `sheets`.
  - Versioned session storage.
  - The hand-written intent oracle.
  - Liturgy re-grounded: it reads every machine through the XState graph export and checks the failing-spec queue against the oracle.
  - The #39 flaw (reset drops the chosen choice) seeded as an expected-to-fail spec.
- **Done when:** every state is reachable, there is no deadlock, every transition is covered, the oracle equals each machine, and AC-16 and AC-19 pass (liturgy fails on the seeded flaw).
- **Verify:** `pnpm test && pnpm test:mbt && pnpm verify:formal && pnpm liturgy`

## P3 Start board

- **Goal:** Show the empty board a person sees first.
- **Context:** The product is canvas first: the prompt lands on a near-empty board, and free text never picks a type (O1). A quiet first paint keeps the person focused on one input and six cards.
- **Inputs:** [3. Feature specs](03-feature-specs.md) F1 and F10; the App sheet in [4. Sheets](04-sheets.md); the empty-canvas recommendation (D23).
- **Build:** The empty board, six starter cards with the Web group, the docked input with Dictate and Attach, Settings, and the 240 ms chrome fade.
- **Done when:** AC-01 and AC-02 pass.
- **Verify:** `pnpm test && pnpm test:e2e -- start`

## P4 Canvas and sheets

- **Goal:** Give the person a canvas and sheets to show the idea.
- **Context:** People show layout, flow and system shape that words miss, so the canvas carries the idea (see [1. Problem](01-problem.md)). Excalidraw is the canvas engine, in the light theme with exact token colours (D12). On a phone the user can review the canvas, approve, and make small tweaks; building on the full canvas, multi-select and fine edits are desktop-only in v1 (D28). The desktop split is golden ratio, canvas about 62% and sidebar about 38% (D29).
- **Inputs:** F2 and F3; the four sheet diagrams in [4. Sheets](04-sheets.md).
- **Build:**
  - The Excalidraw canvas.
  - Corner pill tabs: App, System, Connections, +.
  - Pen, arrows, sticky notes and text.
  - Keyboard paths for every tool.
  - The App sheet starts from the picked type's wireframe.
- **Done when:** every item can be added, moved and removed by keyboard, and sheets round-trip through a reload.
- **Verify:** `pnpm test && pnpm test:e2e -- canvas`

## P5 Sidebar, questions, decision cards

- **Goal:** Turn the idea into hinted questions and settled decisions.
- **Context:** Extraction finds the gaps and asks about them one at a time, so the person is guided without reading instructions (O1). The question set is an open decision with a recommendation (D24); the sidebar on the first question is D22. The desktop split and the sidebar width are D29; the limited mobile scope is D28: on a phone the user can answer the questions, review and approve, and make small tweaks.
- **Inputs:** F4 and F5. The prototype's [`packages/core`](https://github.com/p10ns11y/visualizer/tree/prototype/packages/core) `ask/*` and `decide/*` are reference reading, not code to reuse.
- **Build:**
  - The folding sidebar, with SDK, MCP and ACP entries.
  - The questions who, hold and reach, one at a time.
  - The gap rules.
  - Decision records, with agent suggestions and Confirm.
- **Done when:** AC-03 and AC-04 pass, and agent picks stay `by: agent` until Confirm (AC-07 is checked in P7).
- **Verify:** `pnpm test && pnpm test:e2e -- decide`

## P6 Handoff

- **Goal:** Export a deterministic handoff that any implementer can build from.
- **Context:** The handoff is the product's output: the same inputs give the same bytes (O2). Export uses no model and no network (D14). A neutral fixture, written new, keeps public fixtures free of internal names.
- **Inputs:** F6. The prototype's `handoff/*` modules and fixtures in [`packages/core`](https://github.com/p10ns11y/visualizer/tree/prototype/packages/core) are reference reading, not code to reuse.
- **Build:** Write the neutral fixture in `docs/handoff/fixtures/`, with no internal team or bot names. The handoff export with the optional `sheets` key, Copy, Download and the skeleton file; a committed SHA-256 per fixture.
- **Done when:** AC-05 and AC-06 pass.
- **Verify:** `pnpm test:handoff`

## P7 Agent surfaces, CLI, `-p`

- **Goal:** Let agents and scripts do everything a person can do, through the same SDK operations.
- **Context:** Agents reach every human action: WebMCP in the browser, SDK or MCP outside it (O3). One npm package whose CLI is also the MCP server keeps the install to one command with no key (D5, O4). Browser and MCP sessions stay separate in v1 (D11).
- **Inputs:** F8; the CLI table and the `-p` sequence in [5. Mechanics](05-mechanics.md).
- **Build:**
  - The full WebMCP tool set, with the allow list.
  - The MCP tools table.
  - `start`, `start sdk`, `start mcp`, `mcp init --client`.
  - `-p` with `--pick` and `--answer`.
- **Done when:** AC-07, AC-08, AC-09 and AC-10 pass.
- **Verify:** `pnpm test:contract && pnpm test:cli`

## P7a A2UI and AG-UI

- **Goal:** Let agents describe UI surfaces that the Visualizer renders and acts on.
- **Context:** A2UI and AG-UI are core: agents describe surfaces from the catalog, so every agent-described surface goes through the bridge and the SDK. [`packages/surface-registry`](https://github.com/p10ns11y/visualizer/tree/prototype/packages/surface-registry) on the prototype branch is the catalog seed (decision 005, Accepted): reference reading for the build, which recreates it from that reference and A2UI v0.9.1. adaptate validates every boundary (D17). The renderer (D20) and the catalog version (D27) are open; each build evaluates them and reports back.
- **Inputs:** [5. Mechanics](05-mechanics.md), A2UI and AG-UI; D17, D20, D27; the prototype's [`packages/surface-registry`](https://github.com/p10ns11y/visualizer/tree/prototype/packages/surface-registry) as reference reading.
- **Build:**
  - The AG-UI bridge in `packages/sdk/src/bridge/`: the ACP client and the browser agent adapter translate their streams into AG-UI events.
  - A2UI surface JSON validated with adaptate (`parse` and the stream validators).
  - Recreate `packages/surface-registry` from the prototype reference and A2UI v0.9.1, with its `catalog.json` export (catalog version per D27, default v0.9.1).
  - A renderer per D20 that draws shadcn components with our tokens, in the sidebar or on the canvas.
  - Actions go through SDK operations (D3).
  - Unknown or invalid components are rejected with `UNKNOWN_NAME` or `INVALID_PROPS` and logged.
- **Done when:** AC-20 passes.
- **Verify:** `pnpm test -- a2ui && pnpm test:contract`

## P8 ACP and Connections status

- **Goal:** Let a person hand the work to their own harness, and see live status per node.
- **Context:** ACP lets an agent use its own harness (O3), and it starts from the local process (D8). Live status in v1 is Vercel only, read-only, so the Visualizer stores no provider keys (D9).
- **Inputs:** F8 and F9; the ACP sequence in [5. Mechanics](05-mechanics.md); `@agentclientprotocol/sdk`.
- **Build:**
  - The harness list from local config; spawn on pick.
  - The System sheet sent as context.
  - Read-only Vercel status per node on the Connections sheet.
  - Decision help as agent suggestions.
- **Done when:** AC-11 passes, and status never writes to a provider.
- **Verify:** `pnpm test -- acp`

## P9 Lean e2e, accessibility, budgets, docs

- **Goal:** Guard the critical paths with a small test set, and bring the docs in line.
- **Context:** A small, high-quality test set guards the critical paths, and liturgy catches design flaws in CI (O6). Accessibility and reduced motion are part of the shipped design (O5). Check the limited mobile scope at 390 px (D28, AC-21) and the desktop split (D29, AC-22).
- **Inputs:** [2. Outcomes and acceptance](02-outcomes-and-acceptance.md).
- **Build:**
  - Propose `data-lcv` marks in a table first. Keep only the critical paths: start to pick, canvas edit, decide, handoff, agent run, reload.
  - Axe, keyboard, reduced-motion and time-to-value checks.
  - Update README and the docs to match.
- **Done when:** AC-14, AC-15, AC-17 and AC-18 pass, and every AC above is green.
- **Verify:** `pnpm test:e2e && pnpm docs:mermaid && pnpm build`

Next: [7b. Harness design briefs](07b-harness-design-briefs.md).
