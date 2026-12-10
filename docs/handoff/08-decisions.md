# 8. Decisions and drops

## Decisions and why

A2UI/AG-UI is core and non-negotiable; builds choose only the renderer and catalog version (D27), never whether A2UI is in.

**RB** marks a reversible best guess: one follow-up change can overturn it.

| Id | Decision | Why |
| :--- | :--- | :--- |
| D1 | XState v6 (latest beta at build time; the repo is on `6.0.0-beta.6`) owns the flow state | Original reason: the product lock already required XState as the flow engine; v6 beta followed the v6 authoring contract (`docs/TECH-CHOICES.md`, "XState v6 upgrade"). Alternatives: not recorded ("other state-machine libraries were not compared"); v5 `latest` and v6 beta were compared on 28 Nov ("Flow graph"). Outcome: the flow handled the complexity well |
| D2 | `startPhase` is a pure function, not a machine | PR #88 deleted `startMachine`; a derived phase cannot drift after a restore |
| D3 | The SDK core is the only path to state; the app, UI SDK, WebMCP, MCP, ACP and `-p` are adapters | One source of truth; every agent path inherits the same behaviour; all application code in one place |
| D4 | P0 is a thin slice proving SDK, UI SDK, WebMCP and MCP together | Get the spine right before any feature, so no work is wasted |
| D5 | One npm package whose CLI is also the MCP server, run with `npx` | Same pattern as `npx shadcn@latest mcp`; local, no key |
| D6 | Package `@p10ns11y/visualizer`, command `visualizer` (RB) | `visualizer` on npm is taken (v3.1.0) |
| D7 | Config is one local file; no API key | The SDK is a designed API layer, not a hosted service |
| D8 | ACP starts only from the local process; the harness may be local or reachable | Hosting ACP is hard because it spawns a harness |
| D9 | Live status in v1: Vercel only; the SI bot over ACP stays read-only (RB) | Smallest useful slice; no provider keys in the Visualizer |
| D10 | No mode switch in v1 (RB) | Advanced mode is parked; subtract first |
| D11 | Browser and MCP sessions stay separate in v1 (RB) | Avoids a sync layer; WebMCP covers agents in the browser |
| D12 | Canvas engine: Excalidraw, light theme with exact token colours | Fixed in the token plan (§2.11) |
| D13 | ui-sdk for behaviour, shadcn for the look, Tailwind ban lifted | Owner decision, 9 Dec 2026 |
| D14 | Export stays model-free and network-free; the handoff gains an optional `sheets` key (RB) | Determinism; default bytes unchanged |
| D15 | Liturgy stays and is re-grounded to be useful: it reads every machine through the XState graph export and the failing-spec queue against the hand-written oracle, must fail on a seeded known flaw (#39), and is a required check (AC-19; `J_liturgy` is required on protected `main` since 10 Dec). Superseded 10 Dec: "keep only with three fixes, otherwise drop" | Owner decision, 10 Dec; it has to catch real design flaws in CI, not sound-check one fixed machine. `main` is protected: `verify`, `check` and `J_liturgy` are required (10 Dec) |
| D16 | Hosted tier later: stateless, deterministic, CPU-only, no login, a few free runs per machine | No model calls means no identity to protect |
| D17 | adaptate 3.0.0 validates every boundary: A2UI and AG-UI messages, catalog props, SDK inputs, tool arguments, streamed agent output | Already in use in `shell.ts` and `surface-registry`; one Result type everywhere |
| D18 | Model-based tests: `getSimplePaths` and `getAdjacencyMap` from `xstate/graph` via `pnpm test:mbt`, plus `pnpm verify:formal` | Paths come from the machine itself, so every transition is covered without a frozen list; the runner calls the real transition functions; `@xstate/test` with fast-check was compared and not added (`docs/TECH-CHOICES.md`, "Flow graph", "Model-based testing and adaptate", "Formal verification") |
| D19 | Build from a clean `main`. `main` holds this pack and the current docs it cites. The old prototype code is kept on the [`prototype` branch](https://github.com/p10ns11y/visualizer/tree/prototype) as reference reading, not code to reuse. Liturgy stays required and is re-grounded in the build; surface-registry stays the starting A2UI catalog, recreated from the prototype reference and A2UI v0.9.1 | His call on 10 Dec: move the current code to the prototype branch and clean `main`, so the harness starts without any influence from the old code |
| D20 | Each of the three builds evaluates the A2UI-to-shadcn renderers (`a2ui-shadcn`, `@anycms/a2ui-react-shadcn`, `@a2ui-sdk/react`, or a thin one of our own) and reports back | Decision process, 10 Dec; no renderer chosen yet |

## What we dropped and why

| Dropped | Why |
| :--- | :--- |
| Question stepper, step trail, control bar as the main surface | The canvas-first board replaces them (#79 code impact rows 6 and 18) |
| Seven fleet-routing cards | Removed in #83; free text never sets "In my words" |
| `startMachine` | Replaced by `startPhase` in #88 |
| Simple and advanced mode region | Advanced mode is parked (D10) |
| "Structure it" model call (#79 S9) and linked prompt tokens (S8) | Parked with advanced mode; no endpoint, no browser secret |
| Headless MCP over Streamable HTTP with a write token (decision 004) | Replaced by stdio MCP from the npm CLI (D5) |
| Ensembly shared log, Neo4j memory, Chopin adapter (decisions 001–003) | Not part of the rebuild scope |
| Per-PR screenshot evidence in git | CI artifacts instead; 801 files under `docs/evidence` |
| Broad Playwright matrix | A lean critical-path set with `data-lcv` marks |

`packages/surface-registry` stays as the starting A2UI component catalog (A2UI v0.9.1). The prototype's copy on the [`prototype` branch](https://github.com/p10ns11y/visualizer/tree/prototype/packages/surface-registry) is reference reading; the build recreates it from that reference and A2UI v0.9.1; an A2UI 1.0 catalog plus `SkillGenerator` from `@a2ui/agent` can extend it. Decision 005 stays Accepted: only its sample fleet map is retired. CopilotKit and its Gemini runtime are skipped.

## Open decisions: recommended, builder may differ

Owner's call, 10 Dec: every open decision carries a recommendation, and the builder may choose it or take a different strong option by showing evidence.

**Rule.** Each build takes the recommendation, or picks another option, or proposes a stronger one. If it does not take the recommendation, it records the choice plus its evidence (a test, a measurement, a walkthrough clip, or a cited reference) in its hand-back. The hand-backs are then compared on these decision rows.

**Extraction.** To keep the handoff bytes comparable, each build ships the alias table and gap-rule table it used, plus the output of the shared neutral fixture, committed next to its handoff hashes.

| Id | Decision | Options | Recommended default | Why | Evidence needed to differ |
| :--- | :--- | :--- | :--- | :--- | :--- |
| D21 | Extraction source | (a) a committed alias table and gap-rule table in `packages/sdk`, tested on one neutral fixture; (b) rules per type written in code; (c) a model call | (a) | Local and deterministic; the same prompt gives the same questions and the same handoff bytes (O2) | Same neutral fixture through both builds, with byte-identical questions and handoff, plus the shipped tables |
| D22 | Sidebar on the first question | (a) opens on pick; (b) stays closed with a badge on the toggle; (c) opens only from the toggle | (a) | The picked phase says "first question in the sidebar"; opening it shows that question without a hunt | A walkthrough clip of first pick to first answer showing fewer steps or less confusion |
| D23 | Empty canvas | (a) blank board, starter cards and the docked input; (b) placeholder wireframe; (c) example sketch | (a) | Matches AC-01 first paint; nothing suggests a type before the person picks one | A first-paint capture and a time-to-first-pick measurement against (a) |
| D24 | Question set | (a) a fixed table per type (who, hold, reach); (b) generated from gap rules | (a) | Fixed wording keeps questions and handoff bytes the same across builds | The per-type table shipped, and a fixture showing the generated questions match or beat the fixed ones |
| D25 | Errors | (a) inline message for file rejection; a CLI message and a toast when the port is taken; (b) sidebar log; (c) silent | (a) | The message appears where the action happened | A test or clip showing the person notices and fixes the error as well as with (a) |
| D26 | Missing config | (a) built-in defaults (127.0.0.1:4317, no harnesses); (b) require `visualizer.config.json` | (a) | One command starts with no setup and no key (O4) | A smoke test showing the start still needs no key and no manual file |
| D27 | A2UI catalog version | (a) v0.9.1, as seeded in `surface-registry`; (b) v1.0 | (a) | The seed already follows the v0.9.1 basic catalog props | A catalog diff and one rendered agent-described surface showing what v1.0 adds |
| D28 | Mobile scope | (a) limited mobile: on a phone the user can answer the questions, review the canvas and the handoff, approve, and make small tweaks, including the Annotate-style tweak loop after the first build; building on the full canvas, multi-select and fine edits are desktop-only in v1; (b) full mobile canvas; (c) no mobile | (a) | Tweaks and short flows fit a phone, and a full phone canvas would double the cost of v1 | A phone walkthrough clip or test showing a full phone canvas, or no mobile, serves the review and tweak flow as well as (a), with the cost counted |
| D29 | Desktop layout | (a) a golden-ratio default split: canvas about 62%, sidebar about 38%; the sidebar has a minimum width of about 320 px and a maximum width on wide screens; both panes can be resized; (b) an equal split; (c) a fixed sidebar width | (a) | The canvas leads, and the first view is calm and balanced. The golden ratio is a design rule of thumb, not a proven usability gain; the minimum widths matter more than the exact ratio | A measurement or walkthrough clip of the first view showing another split reads as calmer, with the sidebar still at least about 320 px |

## Liturgy verdict

Why it was built: a deterministic T1 runtime under the flow graph that matches the machine and flags seeded faults (duplicate event, dead end, unreachable state, missing view, wrong target, dropped transition), then checks against an independent intent oracle (PR #14, `docs/evidence/liturgy-eval-1.md`, PR #30). Was #79 shaped around it: yes, on record. #79 resolved R-09 ("a new pre-handoff stage would break Liturgy views, oracle, choreography and fixtures") with no new stage and a separate `startMachine`, and OD-05 defaulted to not reading `startMachine` in Liturgy.

Partly worked; did not scale.

```mermaid
flowchart LR
  L["148 CI runs, 28 Nov to 9 Dec: 141 pass, 7 fail"] --> F["All 7 failures were setup or lockfile; 0 transition findings"]
  L --> S["Coverage frozen at flowMachine, 18 states and 60 edges, since 3 Dec"]
  C["Code roughly tripled"] -.-> S
  R["startMachine kept outside it, then removed"] -.-> S
  N["Not a required check until 10 Dec: no branch protection"] -.-> L
```

| Evidence | Meaning |
| :--- | :--- |
| #30 | Its oracle was copied from the machine, so a wrong machine passed; rewritten as hand-written intent edges |
| #39 | Reset dropped the chosen mode and liturgy passed, because the oracle had the same mistake |
| #29, #54 | Pause and Back bugs lay outside what it checks |
| #85, #88 | The new start logic was built beside it, never checked by it |

D15 keeps liturgy and re-grounds it: every machine through the graph export, the failing-spec queue against the hand-written oracle, a seeded #39 flaw that must turn it red, and a required check (AC-19).

## Open questions

- Renderer: not chosen yet; each build evaluates the options (D20).

## Settled on 10 Dec

- Branch protection on `main` is on: `verify`, `check` and `J_liturgy` are required (D15).
- Instrument Sans: fonts stay Newsreader, Inter and JetBrains Mono.

Next: [9. Voice coverage](09-voice-coverage.md).
