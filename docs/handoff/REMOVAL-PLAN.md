# Pruning plan

The rebuild starts with a pruning pass, P0a in [7](07-build-prompts.md). The default is to delete all of the current app source. The keep list below names what stays; everything else goes on the deletion list, one row per path with a reason.

His call on 10 Dec kept the liturgy layer and set pruning as the first build step. The default is still to delete the app source. The docs, diagrams, references and decisions stay, and so do the links to external examples, so the builder can refer to them when rebuilding.

Nothing is deleted in this change. The pruning pass deletes nothing until the owner's go, and then deletes in one normal commit.

```mermaid
flowchart TB
  P["Every path in the repo"] --> K{"On the keep list?"}
  K -->|"yes"| KEEP["Keep: docs/, external example links, liturgy layer, packages/surface-registry, repo config for CI and docs tooling"]
  K -->|"no"| D["Deletion list: one row per path, with a reason"]
  D --> G{"Owner's go"}
  G -->|"yes"| X["Delete in one normal commit"]
  G -->|"no"| W["Wait: nothing is deleted"]
  X --> R["Rebuild from this pack, using the external examples as reference"]
```

## How the builder decides

This is the one copy of the external example links. [README](README.md#references) and [credits](00-credits.md) link here.

The ui-sdk, vercel-labs/ui and other examples below are reference for the rebuild. They help the builder see how a feature can look and behave. They are not a reason to keep old code: the keep list decides what stays, and the rest goes on the deletion list. Deletion waits for the owner's go.

| Example | Link | What it shows |
| :--- | :--- | :--- |
| Chopin, GitHub Next (the spec tool we compare against) | <https://githubnext.com/projects/chopin/>, <https://github.com/githubnext/chopin>, [architecture](https://github.com/githubnext/chopin/blob/main/docs/architecture.md) | Prompt to spec and plan; we go further to a gap-free handoff |
| A2UI start | <https://a2ui.open.bot/start> | A2UI 1.0 setup: catalog, renderer, `SkillGenerator` |
| A2UI spec and basic catalog | <https://a2ui.org/specification/v1.0-a2ui/>, <https://a2ui.org/specification/v0.9.1-basic-catalog-implementation-guide/> | Message shapes and the catalog props `surface-registry` already follows |
| json-render A2UI notes | <https://json-render.dev/docs/a2ui>, <https://json-render.dev/docs/registry> | A registry-backed renderer for agent-described UI |
| shadcn A2UI renderers (options) | <https://www.npmjs.com/package/a2ui-shadcn>, <https://www.npmjs.com/package/@anycms/a2ui-react-shadcn>, <https://a2ui-sdk.js.org/> | Rendering A2UI through shadcn components |
| vercel-labs/ui (ui-sdk source) | <https://github.com/vercel-labs/ui> | Behaviour primitives and agent operation of the UI; see the design references below |
| adaptate | <https://github.com/p10ns11y/adaptate>, <https://adaptate-site.vercel.app> | Boundary parsing and stream validation |
| live-engine | <https://github.com/p10ns11y/plugins/tree/main/live-engine> | How each build prompt runs |
| Qwen-SVG (Qwen) | <https://x.com/Alibaba_Qwen/status/2130971078004724007>, <https://qwen.ai/blog?id=qwen-svg>, <https://github.com/QwenLM/Qwen-SVG>, [tech report](https://github.com/QwenLM/Qwen-SVG/blob/main/Qwen-SVG-tech-report.pdf) | Generates images, motion and audio as readable, editable code: shapes as `<path>`, text as `<text>`, motion as transforms, audio as cosine coefficients decoded in the browser |
| Ensembly (setup-prompt distribution) | <https://github.com/thecuriousts/ensembly> | Partners install by giving their harness a setup prompt |
| Vercel deployment status | <https://vercel.com/docs/rest-api/deployments/get-a-deployment-by-id-or-url> | The read-only status the Connections sheet shows in v1 |
| Vercel bot example (name uncertain) | Link not found | Not used for any decision until a link is confirmed; not tied to vercel-labs/ui |

Design and example references, from [`docs/design/refs/README.md`](https://github.com/p10ns11y/visualizer/tree/main/docs/design/refs) (notes are that README's own). They are reference for the rebuild, not a reason to keep old code.

| Reference | Link | Note from the refs README |
| :--- | :--- | :--- |
| ui-sdk.dev home | <https://ui-sdk.dev> | Large grotesque headline, hairline boxes, `/wait-what` callout, numbered diagram callouts; behaviors shown as live controls (Color Picker, Tabs, Toolbar, Timeline). Owns micro-labels, hairlines, numbered callouts |
| ui-sdk.dev docs | <https://ui-sdk.dev/docs> | Three-column docs shell, tracked mono section labels, "Copy Prompt" blocks |
| ui-sdk.dev agents | <https://ui-sdk.dev/docs/agents> | Agent pages sit beside Permissions, Observe Changes, History and Undo, WebMCP |
| History and Undo | <https://ui-sdk.dev/docs/agents/connect-an-agent/history-and-undo> | `createHistory(agent)` records value changes with `source`; `undoSource("agent")` reverts only the agent; `elementOf(ref)` points at a control |
| Observe Changes | <https://ui-sdk.dev/docs/agents/connect-an-agent/observe-changes> | `agent.subscribe` reports `source` (mouse, keyboard, agent, programmatic) for the log's human/agent mark |
| React Tabs | <https://ui-sdk.dev/docs/react/components/tabs> | Preview / Code switch with a reset control; "Keyboard navigation" checklist per component |
| UI SDK home, "Operate" block | <https://github.com/vercel-labs/ui/blob/d55a1d82/apps/docs/components/home-operate.tsx> | Paced agent steps: set the active ring, wait about 650 ms, then `act`; list changed labels afterwards |
| Agent benchmark screen | <https://github.com/vercel-labs/ui/blob/main/benchmarks/agent/README.md> | Settings screen with tabs, a confirm dialog and an accordion that an agent drives in 2 calls |
| uisdk-ideas (kapishdima) | <https://github.com/kapishdima/uisdk-ideas> | Every field the agent changed is tinted and the header says "Changed by the agent"; one Undo for the whole agent run; `data-agent-confirm` asks first; `data-agent-secret` fields are never read back |
| v0 | <https://v0.dev> | Question-led start, starter chips, a real page inside a frame |
| Framer site generator | <https://www.framer.com/> | Left rail + live viewport frame; agent activity beside the work; one saturated action (the Framer site itself: not used) |
| Linear | <https://linear.app> | Density, scarce colour, rounded product frame |
| Bolt | <https://bolt.new> | One accent on the primary action; kind chips |
| Lovable | <https://lovable.dev> | Soft elevation under one focal surface |
| Figma | <https://www.figma.com> | Not used (marketing hero, cookie dialog) |
| Arc | <https://arc.net> | Not used (farewell page) |

## Keep list

| Path | Why it stays |
| :--- | :--- |
| `docs/**` | All docs: this pack (`docs/handoff/`), `docs/decisions/` (including 005 and 007, both Accepted), `docs/design/` with `docs/design/refs/README.md` (the example source), `docs/diagrams/`, `docs/evidence/`, and `docs/TECH-CHOICES.md` as the provenance log |
| Root docs: `README.md`, `CREDITS.md`, `AGENTS.md`, `agent-patterns/*.md` | Documentation at the repo root |
| External example links | The tables above, kept so the builder can refer to them when rebuilding |
| `packages/liturgy/**` | The liturgy layer, kept and re-grounded to be useful (D15) |
| `scripts/export-liturgy-flow.ts` | Liturgy script: the `J_liturgy_eval` job runs it |
| `.github/workflows/liturgy.yml` | The liturgy CI job |
| `rust-toolchain.toml` | Pins the Rust version the liturgy job builds with |
| `packages/surface-registry/**` | The starting A2UI catalog; decision 005 (Accepted) names it. A2UI/AG-UI is core |
| `.gitignore` | Repo config |
| `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` | Repo config that CI and the docs tooling run on |
| `.github/workflows/*.yml` | CI workflows, including the mermaid check in `ci.yml` |
| `scripts/verify-mermaid.ts` | The mermaid check (`pnpm docs:mermaid`) |

Note on liturgy: `scripts/export-liturgy-flow.ts` imports the old machine from `packages/core` (`flow/machine.ts`, `flow/intent-oracle.ts` and others). Before `packages/core` is deleted, point that script at the new machine, or move the files it reads into `packages/liturgy`. The deletion commit also updates the CI steps that run app tests (`typecheck`, `test`, `test:critical-flows`, `test:mbt`, `verify:formal`, `build`, the design and ttv jobs), so CI stays green on the kept parts.

## First change in the pass

Add the neutral fixture first, in `docs/handoff/fixtures/`, so it survives the deletion. The old fixtures, `packages/core/src/handoff/fixtures/hard-problem.json` and `hard-problem-full.json`, and `docs/evidence/ci-guards/hard-problem*.json` (`.json` and `.sha256`), contain internal team and bot names a public repo should not carry. The `packages/core` copies go with `packages/core`. The `docs/evidence` copies are inside `docs/`, which stays; list them for the owner and remove them only on his go.

## Deletion list

Default: delete. Each path below is current app source or tooling for it. Delete all of them in one normal commit after the owner's go.

| Path | Files | Reason |
| :--- | ---: | :--- |
| `packages/core/**` | 76 | Current app source: flow, start, ask, decide, handoff, persistence, view and tokens. Includes the old fixtures `src/handoff/fixtures/hard-problem*.json` (internal names) |
| `apps/web/**` | 93 | Current app: screens, UI components, motion and lint of the old flow |
| `tests/design/**` | 32 | Playwright tests of the current app's screens |
| `playwright.config.ts` | 1 | Runs `tests/design` |
| `tsconfig.base.json`, `tsconfig.design.json` | 2 | TypeScript config of the current app and its design tests |
| `eslint.config.js` | 1 | Lint config of the current app |
| `scripts/write-tokens.ts`, `scripts/check-tokens.mjs`, `scripts/check-tokens.allow.json`, `scripts/check-tokens.fixtures/**` | 18 | Token generator and lint tied to `packages/core` and `apps/web`; the token values are recorded in `docs/design/TOKENS.md` |
| `scripts/test-mbt.ts` | 1 | Model-based tests of the old machine in `packages/core`; the rebuild writes its own from the XState graph export (D18) |
| `scripts/verify-formal.ts` | 1 | Formal check of the old machine in `packages/core` |
| `scripts/verify-visualizer.mjs`, `scripts/vendor-paths.ts` | 2 | Tied to the old machine and app layout |
| `scripts/ttv/**` | 3 | Time-to-value check of the current app |
| `scripts/handoff/check-determinism.mjs` | 1 | Handoff check of the current app |
| `scripts/capture-d1.mjs`, `scripts/capture-d2.mjs`, `scripts/capture-screenshots.mjs` | 3 | One-off evidence capture of the old screens |
| `scripts/check-dogfood.sh`, `scripts/check-dogfood-test.sh` | 2 | PR Dogfood check tied to the old workflow |
| `scripts/check-pr-body.sh`, `scripts/check-pr-body-test.sh` | 2 | PR body check tied to the old workflow |
| `scripts/fetch-ref.sh` | 1 | Helper for the old workflow |
| `.cursor/skills/verify-visualizer/**`, `.cursor/skills/formal-verify-visualizer/**` | 4 | Skills that describe the old screens and machine |
| `.agents/skills/ui-sdk/**`, `skills-lock.json` | 10 | Installed ui-sdk skill for the current app; the ui-sdk examples are linked above |
| `specs/README.md` | 1 | S5 step-navigation specs belong to the old stepper |
| `repos/.gitkeep` | 1 | Empty placeholder for read-only reference trees |
| `.vscode/settings.json` | 1 | Editor settings that hide `repos/` |

