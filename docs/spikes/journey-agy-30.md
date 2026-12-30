# Continuous Multidimensional Journey Spike (`spike/journey-agy-30`)

> Draft spike against `canary`. Built on `laptop-1` by `agy` over `#259` and `#277`, grounded in `#270` (Vision), `#263` (Leonardo), and `#146` (Backlog).

## How to Run Locally

```bash
pnpm install
pnpm build
# Run the automated end-to-end proof (starts local server, runs the fixed prompt, verifies live app & artifacts, stops all servers):
node scripts/prove-journey-e2e.mjs

# Or open Visualizer interactively in your browser:
node packages/cli/dist/bin.js start --port 4317
```

## Fixed Proof Prompt

```text
Build a neighborhood bakery pre-order web app with morning pickup slots, pastry inventory, and a kitchen ticket queue
```

## Journey Flow

```mermaid
flowchart LR
  p_in["One prompt on Start<br/>Zero upfront form"] --> p_infer["Layer 1 + Decision Model<br/>Infer setup & open unknowns"]
  p_infer --> p_arch["System Architecture & Flow<br/>Archify-Lite + Pretext SVG"]
  p_infer --> p_cand["Candidate Designs<br/>2 static HTML mocks (#120)"]
  p_arch --> p_build["Sandboxed App Build<br/>createSandboxBoundary"]
  p_cand --> p_build
  p_build --> p_live["Live Loopback App<br/>http://127.0.0.1:port + 9 artifacts"]
  p_live --> p_travel["Leonardo Dimensions<br/>Past / Present / Future + Solid / Skeletal"]
  p_travel -->|"edits & rewind"| p_build
  p_live -->|"irreversible only"| p_sign["Human Approval Checkpoint"]
```

## What Is Real vs. What Is Simulated

| Area                                               | Status                  | Details                                                                                                                                                                                                                                                                                                                                                               |
| :------------------------------------------------- | :---------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **One-prompt immediate start**                     | **Real**                | Typing any prompt on Start Screen infers type & setup synchronously (`predictBoardAnswers`), enters the workspace immediately with the prompt pinned, and launches `POST /runner/journey/start` without an upfront questionnaire.                                                                                                                                     |
| **Sandboxed runnable application**                 | **Real**                | `packages/runner/src/journey.ts` writes `package.json`, `server.mjs`, `config.json`, `data.json`, and `public/index.html` strictly inside `createSandboxBoundary(<dataDir>/journey-apps/<slug>)`, spawns `node server.mjs` on `127.0.0.1:0`, and verifies `GET /health`.                                                                                              |
| **Live app interaction & persistence**             | **Real**                | Placing an order in the embedded `Live App` iframe calls `POST /api/orders`, decrements stock, persists to `data.json`, navigates to `/kitchen` (updating the live browser address bar via `visualizer:route`), and advances ticket status via `PATCH /api/orders/:id`.                                                                                               |
| **Real generated artifacts on disk**               | **Real**                | 9 inspectable and downloadable files written through the sandbox boundary: `server.mjs`, `index.html`, `package.json`, `architecture.mmd`, `system-spec.json`, `flow-graph.json`, `design-candidates.json`, `decisions.jsonl`, and `handoff.json`.                                                                                                                    |
| **Edits & Past rewind mutating live work**         | **Real**                | Resolving a contextual unknown, switching candidate design (`Warm Counter Editorial` <-> `Compact Ops Grid`), editing the System diagram, typing a prompt edit in `BoardDock`, or clicking **Rewind here** in **Past** rewrites disk config/code and immediately updates the running app API and UI while preserving submitted orders.                                |
| **Multidimensional travel & Solid/Skeletal lens**  | **Real**                | Declarative N-dimensional kernel (`packages/sdk/src/dimensions.ts` + XState `dimensionTravelMachine` registered in `scripts/machine-registry.ts`): `Time` (`past`/`present`/`future`), `Layer`, `Certainty`, `Cost`, `Risk`, declarative **Add custom axis**, named bookmarks, jump history, and zero-shift **Solid (`solidus`) / Skeletal (`vacuus`)** toggle.       |
| **A2UI over AG-UI + WebMCP**                       | **Real**                | Runner emits validated `A2UI_SURFACE` envelopes over `GET /runner/events` SSE; `SurfaceView` renders them and dispatches actions to `POST /runner/action`; all 21 WebMCP tools register (19 baseline + `board_dimension_travel`, `board_journey_status`).                                                                                                             |
| **Irreversible action sign-off**                   | **Real**                | Reversible build/edit steps run immediately; irreversible actions (such as exporting outside the sandbox) pause in `pending` state until explicitly allowed or declined by the person (`data-agent-confirm` + L5 evidence row).                                                                                                                                       |
| **SI synthesis when no ACP harness is connected**  | **Simulated (labeled)** | When no local ACP harness (`grok`, `claude`, `gemini`) is actively connected, the journey runs locally at zero spend via deterministic domain synthesis + local decision rules and labels itself **`Simulated SI`** in the dimension bar, flow graph nodes, and decision log. Connecting a real ACP harness in the Local agent panel upgrades `siMode` to `live-acp`. |
| **Multiplayer crew, adaptive audio, and WebXR/VR** | **Not built yet**       | Deferred beyond this local solo journey; `#263` layers remain cleanly separated so theme packs, audio stems, and multiplayer sync plug into the scene kernel without rewriting it.                                                                                                                                                                                    |

## Conflicts Flagged Against Vision `#270`

1. **Wave 1b `AC-02` upfront type-pick requirement (`#146`) vs. Vision `#270`:** The earlier `AC-02` contract forced every custom prompt to stop on Start Screen and wait for a manual `[role="radio"]` type pick before opening the workspace. This conflicts directly with `#270` and Journey #1 ("From one prompt, work starts immediately. No upfront questionnaire."). This spike resolves the conflict by inferring the type and entering the workspace immediately while keeping type/answers overridable in context.
2. **Design empty state (`H7`) vs. unfolding candidate designs (`#119`, `#120`):** On `main`, custom prompts showed an empty "No Design screen yet" card because `exampleBind.ts` only mapped six hardcoded `.elyx` screens. This spike keeps `.elyx` binding intact for worked examples and opened folders while rendering live static HTML candidate designs (`#120`) for prompt-driven journeys.
3. **CLI `serveWeb` child-process lifecycle:** `packages/cli/src/bin.ts` previously did not wire `SIGTERM`/`SIGINT` to `routes.close()`, leaving child preview/app servers orphaned on exit. This spike wires graceful shutdown so stopping Visualizer cleanly stops spawned loopback apps too.

## Where the Journey Stops Today

- The live app runs locally on `127.0.0.1:<ephemeral-port>` inside the isolated Visualizer data directory. Clicking **Allow irreversible action** on an outside-sandbox release export records a signed L5 decision/evidence row, but does not copy files to an external host directory or deploy to a remote host (keeping the build strictly local and zero-spend).
- Complex multi-file framework apps (e.g., Next.js/Vite projects requiring `pnpm install` from the network) require connecting a live ACP harness (`grok`, `claude`, or `gemini`) in the Local agent drawer; the zero-spend local builder intentionally generates clean, zero-dependency Node HTTP + HTML/CSS/JS apps so any prompt runs immediately offline.
