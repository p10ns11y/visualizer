# Continuous Five-Stage Real-SI Journey (`spike/journey-agy-30`)

> Draft spike against `canary`. Built on `laptop-1` by `agy`, grounded in `#270` (Vision), `#263` (Leonardo), and `#146` (Backlog).

## How to Run Locally

```bash
pnpm install
pnpm build

# Run the automated end-to-end real-SI proof (requires a signed-in local ACP harness such as opencode, grok, claude, or gemini):
node scripts/prove-journey-e2e.mjs

# Or launch Visualizer interactively in your browser:
node packages/cli/dist/bin.js start --port 4317
```

## Untested Proof Prompt

```text
A community repair cafe intake desk where visitors log broken items like toasters and bikes, match with volunteer fixers, and track repair outcomes
```

## Five Stages & Real-SI Journey Architecture

Generated from [journey-architecture.archify-lite.json](journey-architecture.archify-lite.json) (`archify-lite` v1 IR, `<= 6 KB`) via `packages/sdk/src/archify-lite.ts`:

![Visualizer Five-Stage Real-SI Journey Architecture](img/journey-architecture.svg)

Stages unfolded in one continuous surface: **1. Start** (one prompt box) → **2. Understanding** (SI restates goal & plan) → **3. Shaping** (live `archify-lite` architecture, flow & design choices) → **4. Building** (app files written & verified in place) → **5. Running** (live local app, change bar & finish).

- **At every stage:** one plain-English status line, the 5-step path with the current step marked, and at most one primary teal action.
- **Work continues on its own; the person may step in anytime** (pause, pick a choice, switch design direction, or type a steering note / change).
- **Dimensions, Structure view, History & rewind, and Generated files** stay one click away inside **Explore**, and **Return to &lt;stage&gt;** brings you straight back to your exact place.
- **Real SI over ACP is required:** `packages/runner/src/journey.ts` drives real ACP turns (plan, architecture/flow/candidate designs, build, and live edits). If no signed-in local harness can connect, the journey stops cleanly and explains why — it never falls back to simulated SI or hardcoded templates.
- **Agent side:** symmetric MCP (`journey_start`, `journey_state`, `journey_act`) and WebMCP (`board_journey_start`, `board_journey_state`, `board_journey_act`) tools expose current stage, status line, path, and available next actions so an agent can drive the same journey. Irreversible export approval always waits for the person in the app.
