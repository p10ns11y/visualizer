# Visualizer

![Odysseus draws the bow from a bronze ship with an astronaut beside him; the arrow enters a black hole and threads the eyes of twelve bronze axes along a curved path that loops through the interior, then leaves as a golden trail to a treasure chest; Penelope weaves at a loom showing the cosmos, with Argos asleep and ghostly figures behind.](docs/assets/tagline-hero.jpg)

In interstellar vastness, with Odyssean grit, it finishes the task swiftly and with agility, like the arrow that strikes precisely through every axe's eye.

<sub>Odyssean grit. One arrow through every axe.</sub>

The Visualizer is the layer before the build. A person, or an SI agent, sketches an idea on a canvas instead of writing walls of text — diagrams, freehand strokes, system design, and UI layouts — and hands off a deterministic spec that any coding agent can build from.

![Design canvas — Kiln & Co. landing.elyx on the Elyx 2x Retina screen (Light) with Semantic Passport and the Saved cue](docs/screenshots/design-elyx-light-1280.png)

Desktop gallery: [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md). Already have a project? **Open folder** on the start screen connects a local folder: its `.elyx` designs, an opt-in dev-server Preview, and an inferred System Design ([docs/RUNNER.md](docs/RUNNER.md#open-folder)). Once handed off, **Export handoff** downloads one bundle for any harness, and **Start in agent** sends it to the Local agent with no copy-paste, then **Update handoff** sends only what changed ([two-flow handoff](docs/RUNNER.md#two-flow-handoff)).

## Quick Start

```bash
npm install --global @elyx-design/cli@1.0.3
pnpm install
pnpm dev
pnpm start
```

Install, preflight, and runtime notes: [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md).

To review one branch or commit without disturbing a running `pnpm dev`, run `pnpm review:ref <ref>` (for example `pnpm review:ref origin/main`). It serves that ref from a temporary detached worktree; with no ref, or with `--current`, it serves the current checkout. It builds the app and serves it with the real runner routes on `127.0.0.1` and a free port that is never 4317, 4318, or 4319, with a fresh temporary `VISUALIZER_DATA_DIR`, so `~/.visualizer` is not touched. At startup it prints the served branch, commit, port, URL, and temporary data dir. `--dev` uses the Vite dev server instead, `--port <n>` picks a port, and `--dry-run` prints the plan without starting anything. Ctrl+C stops the server and removes the temporary data dir and worktree.

Browser agents can use the board through WebMCP. On startup the app loads `@w3c/webmcp-polyfill` only when the browser has no native `document.modelContext` or `navigator.modelContext` and the page is a secure context (`localhost` or `https`), so browsers with native WebMCP keep it and other browsers still get `document.modelContext`.

## Documentation

| Path                                                                          | What it covers                                                                                                            |
| :---------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------ |
| [docs/AGENT-SKILLS.md](docs/AGENT-SKILLS.md)                                  | How agent skills and checks are written. Skills hold only rules that no check covers                                      |
| [docs/DESIGN-PRINCIPLES.md](docs/DESIGN-PRINCIPLES.md)                        | Shared memory: rules that `DESIGN.md` does not state. Taste lives in `.agents/skills/design-principles`                   |
| [docs/PROJECT-GOALS.md](docs/PROJECT-GOALS.md)                                | Shared memory: each Visualizer goal and the check that proves it. Uncovered goals live in `.agents/skills/project-goals`  |
| [.agents/skills/design-principles](.agents/skills/design-principles/SKILL.md) | Product taste for the Visualizer. Points to pstack and to `DESIGN.md`                                                     |
| [docs/EMPIRICAL-RESEARCH.md](docs/EMPIRICAL-RESEARCH.md)                      | Shared memory: findings from running the Visualizer, with dates                                                           |
| [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md)                            | Install, preflight, machine store, drawers, and Agent connect                                                             |
| [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md)                                    | Desktop gallery at 1280 px, System export menu, Open folder, and Local agent at 5 widths                                  |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)                                  | Packages, surfaces, Preview chrome & Sources, statecharts, and thesis diagrams                                            |
| [docs/RUNNER.md](docs/RUNNER.md)                                              | Harnesses, sandbox & preview hardening, Open folder, Agent connect, MCP, WebMCP, AG-UI                                    |
| [docs/VOICE-AND-ROUTING.md](docs/VOICE-AND-ROUTING.md)                        | VoiceDock engines and Deterministic / Decide / LLM routing                                                                |
| [docs/ELYX.md](docs/ELYX.md)                                                  | Elyx Design canvas, Code Components, and SI workflows                                                                     |
| [docs/VERIFICATION.md](docs/VERIFICATION.md)                                  | UI architecture guard, check, build, preflight, Elyx, UI, WebMCP end-to-end, and Mermaid commands                         |
| [DESIGN.md](DESIGN.md)                                                        | Layered CSS cascade, tokens, typography voices, `@/ui` swap boundary, viewport checks, geometry-kernel RoleContract locks |
| [AGENTS.md](AGENTS.md)                                                        | Contributor and coding-agent rules, statechart and PR enforcement                                                         |
| [docs/handoff/README.md](docs/handoff/README.md)                              | Handoff pack: specs, mechanics, build prompts, decisions                                                                  |
| [docs/GAPS.md](docs/GAPS.md)                                                  | Open defaults and tracked product gaps                                                                                    |
| [docs/CREDITS.md](docs/CREDITS.md)                                            | Archify, Elyx, MiniZinc, and Gecode attribution                                                                           |
| [docs/STAGE-LAYOUT.md](docs/STAGE-LAYOUT.md)                                  | Constraint-solved stage layout table, Gecode pin, and Pumpkin-compatible MiniZinc subset                                  |
| [Interactive Docs Hub](https://p10ns11y.github.io/visualizer/)                | Architecture, dataflow, sequence, statecharts, explainer, and story                                                       |

## Web audit

`pnpm audit:web` runs a full web audit of the production `apps/web` build, or of a live URL passed with `--url`. Artifacts land in `audit-artifacts/`.

The headline check is the CDP Memory Leak Audit. It warms up the app, forces garbage collection twice, records baseline heap metrics, and captures a V8 heap snapshot. It then repeats interaction cycles (Settings theme changes and the Open folder panel, returning to the start screen each time), forces garbage collection after every cycle, and captures a second heap snapshot. The report compares detached DOM nodes, post-GC JS heap size, DOM nodes, and event listeners, and lists the constructors that grew the most.

Verdicts: FAIL if the detached DOM delta is greater than 10, or the post-GC heap grows monotonically by more than 5 MB and more than 15%, or the event listener delta is greater than 25. WARN marks smaller positive trends. PASS means none of those trends appeared.

The same run also records Lighthouse desktop and mobile scores (Performance, Accessibility, Best Practices, SEO, LCP, CLS, TBT), a CDP performance trace (long tasks over 50 ms, layout shifts), a V8 CPU profile, and CSS/JS coverage. `--strict` exits non-zero when the memory verdict is FAIL or when Performance or Accessibility is below 90 or CLS is above 0.05.

`.github/workflows/web-audit.yml` runs this audit on manual dispatch and every Monday at 06:00 UTC. Dispatch accepts an optional `url` and a `strict` flag (default true). The job summary gets `audit-summary.md`, and `audit-artifacts/` is uploaded for 30 days.

## Layout checks

`visualizer start mcp` exposes the read-only `stage_layout` tool for one committed stage and viewport row. WebMCP `board_stage_layout` refuses `resolve`; re-solving stays on `visualizer start mcp`. `pnpm gen:stage-layout` regenerates the committed `stage-layout.json` table with MiniZinc and Gecode, using the measured header and dock heights. The board reads that table as a mount hint; CSS grid and reserved boxes still fit when a row is missing. Predicted answers prefill the questions, and `board_hand_off` still waits for the person to confirm. Each solve passes `--time-limit` and is killed on a wall-clock timeout. `pnpm check:stage-layout` fails when that table drifts, when the solver is not Gecode, when the MiniZinc model leaves the Pumpkin-compatible subset, or when a required component id is unknown. See [docs/STAGE-LAYOUT.md](docs/STAGE-LAYOUT.md).

`pnpm verify:layout` serves the built `apps/web/dist` and measures real Chromium bounding boxes at 320, 360, 390, 768, 1024, and 1280 px wide, at 844x390 landscape, and at 1280x800 with 200% zoom. It reports horizontal overflow, clipped text, controls clipped by a container or the viewport, and mobile touch targets under 44 px. Build first with `pnpm --filter @p10ns11y/web build`. By default it reports findings and exits 0, because the current UI has known findings on short and zoomed viewports; `pnpm verify:layout --strict` exits 1 when it finds any.

When the private `layout-prover` CLI is on `PATH`, or `LAYOUT_PROVER_BIN` points at it, the same command also runs `layout-prover verify --spec` on every file in `layout-specs/`, a continuous interval proof of the shell across 280..3840 px. External contributors do not need that CLI or any GitHub Packages access: without it, the command prints a skip note and finishes with the public DOM checks. No private package is listed in `package.json`, and the repository has no `.npmrc` that asks for a token.

The maintainer-only `.github/workflows/layout-prover.yml` workflow installs `@p10ns11y/layout-prover@0.1.0` into a temporary directory on the runner and runs both checks. It also proves every `stage-layout.json` row fits with no overlap, and that the table has exactly the stage × viewport rows from the manifest. It runs only for branches of `p10ns11y/visualizer`; pull requests from forks skip it.

## Credits

Attribution: [docs/CREDITS.md](docs/CREDITS.md).
