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

## Five Stages in One Continuous Surface

```mermaid
flowchart LR
  s1["1. Start<br/>One prompt box"] --> s2["2. Understanding<br/>SI restates goal & plan"]
  s2 --> s3["3. Shaping<br/>Live architecture, flow & design choices"]
  s3 --> s4["4. Building<br/>App files written & verified in place"]
  s4 --> s5["5. Running<br/>Live local app, change bar & finish"]
```

- **At every stage:** one plain-English status line, the 5-step path with the current step marked, and at most one primary teal action.
- **Work continues on its own; the person may step in anytime** (pause, pick a choice, switch design direction, or type a steering note / change).
- **Dimensions, Structure view, History & rewind, and Generated files** stay one click away inside **Explore**, and **Return to &lt;stage&gt;** brings you straight back to your exact place.
- **Real SI over ACP is required:** `packages/runner/src/journey.ts` drives real ACP turns (plan, architecture/flow/candidate designs, build, and live edits). If no signed-in local harness can connect, the journey stops cleanly and explains why — it never falls back to simulated SI or hardcoded templates.
- **Agent side:** symmetric MCP (`journey_start`, `journey_state`, `journey_act`) and WebMCP (`board_journey_start`, `board_journey_state`, `board_journey_act`) tools expose current stage, status line, path, and available next actions so an agent can drive the same journey. Irreversible export approval always waits for the person in the app.
