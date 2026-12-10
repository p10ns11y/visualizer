# Pruning plan

The rebuild does not start from a clean slate. Its first step, P0a in [7](07-build-prompts.md), is a pruning pass: the builder deletes just enough from the existing repo (outdated calls, duplicates, dead code) and only then starts building. This supersedes the earlier "delete everything except docs, diagrams and decisions" plan (owner decision, 10 Dec). Nothing is deleted in this change, and the pruning pass deletes nothing until the owner's go.

```mermaid
flowchart LR
  C["Candidate path"] --> E{"Shown as needed by a preserved example link?"}
  E -->|yes| K["Keep"]
  E -->|no| N{"Needed by the new design (this pack)?"}
  N -->|yes| K
  N -->|no| D["Deletion candidate: listed with a reason"]
  D --> G{"Owner's go"}
  G -->|yes| X["Delete in one normal commit"]
  G -->|no| K
```

## How the builder decides

This is the one copy of the external example links. [README](README.md#references) and [credits](00-credits.md) link here.

Check each candidate against the preserved external example links below, first the ui-sdk and vercel-labs/ui examples. Code those examples show as needed stays. Code they do not represent, and that the new design does not need, is a deletion candidate. Deletion still waits for the owner's go.

| Example | Link | What it shows as needed |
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

Design and example references, from [`docs/design/refs/README.md`](https://github.com/p10ns11y/visualizer/tree/main/docs/design/refs) (notes are that README's own). The ui-sdk and vercel-labs/ui examples are the main keep-or-delete reference for the pruning pass.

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

## Kept, not candidates

This pack; `packages/liturgy/**` (re-grounded in P2, see D15 in [8](08-decisions.md)); `packages/surface-registry/**` (seed of the A2UI catalog); `docs/diagrams/gems-reference.png`, `docs/diagrams/gems.png`, `docs/design/TOKENS.md`, `docs/design/refs/README.md` (the example source), `docs/design/TOKEN-LAYER-PLAN.md` and `docs/design/DESIGN-SYSTEM.md` (cited by this pack: D12, F3, [6](06-design-system.md), [7b](07b-harness-design-briefs.md)), `docs/decisions/005-dynamic-ui-catalog.md` and `docs/decisions/007-local-library-refs.md` (both Accepted), `CREDITS.md`, `agent-patterns/*`, `.agents/skills/ui-sdk/**`, `skills-lock.json`; the keepers that move into the P0 tree: `packages/core/src/view/tokens.ts`, `scripts/write-tokens.ts`, `scripts/check-tokens.mjs` with its allow list and fixtures, `packages/core/src/start/{phase,schema}.ts`, `packages/core/src/persist/session.ts`, `packages/core/src/flow/intent-oracle.ts`, `packages/core/src/handoff/{export,skeleton,walk,paths}.ts`, `apps/web/src/allow.ts`, `apps/web/src/agent.ts`; and `scripts/check-pr-body.sh`, `scripts/check-pr-body-test.sh`, `scripts/fetch-ref.sh`, `scripts/test-mbt.ts`, `scripts/verify-formal.ts`, `scripts/verify-mermaid.ts`, `scripts/handoff/check-determinism.mjs`, `scripts/ttv/**`.

## First change in the pass

Add the neutral fixture first. The old fixtures, `packages/core/src/handoff/fixtures/hard-problem.json` and `hard-problem-full.json`, and `docs/evidence/ci-guards/hard-problem*.json` (`.json` and `.sha256`), are deletion candidates, deleted only after the owner's go. They contain internal team and bot names a public repo should not carry. The committed digests change when they are replaced.

## Deletion candidates

| Path | Files | Reason |
| :--- | ---: | :--- |
| `docs/evidence/**` | 801 | Per-PR screenshots and logs; CI artifacts replace them |
| Inside `apps/web/**` (93 files) | some | Dead screens of the old flow: question stepper, step trail, control bar as main surface, fleet-routing cards; keepers above stay |
| Inside `packages/core/**` (76 files) | some | Outdated calls and duplicates of the stage model and the removed `startMachine`; keepers above stay |
| `tests/design/**` | 32 | Replaced by the lean `data-lcv` set (P9) |
| `.cursor/skills/verify-visualizer/**`, `.cursor/skills/formal-verify-visualizer/**` | 4 | Describe the old screens and machine; regenerate after P9 |
| `specs/README.md` | 1 | S5 step-navigation specs belong to the old stepper |
| `scripts/capture-d1.mjs`, `scripts/capture-d2.mjs`, `scripts/capture-screenshots.mjs` | 3 | One-off evidence capture |
| `scripts/export-liturgy-flow.ts`, `scripts/verify-visualizer.mjs`, `scripts/vendor-paths.ts` | 3 | Tied to the old machine and app layout; liturgy reads the XState graph export instead (P2) |
| `scripts/check-dogfood.sh`, `scripts/check-dogfood-test.sh` | 2 | Keep if the Dogfood rule stays |
| `docs/ARCHITECTURE-LAYERS.md`, `docs/CRITICAL-FLOWS.md`, `docs/TEST-SUITE.md` | 3 | Duplicates of [5](05-mechanics.md), [3](03-feature-specs.md) and [7](07-build-prompts.md); rewrite after P9 rather than delete if still useful |
| `docs/decisions/001` to `004`, `006` | 5 | Parked or superseded, see [8](08-decisions.md); keep any an example link still needs |
| `docs/design/BUILD-PLAN.md`, `TASTE-SPEC.md`, `BUILDING-STAGE.md` | 3 | Plans for the old screens; [6](06-design-system.md) carries what still holds |
| `docs/diagrams/asking-handoff.svg`, `fallback-tiers.svg`, `shared-state.svg` | 3 | Old flow diagrams |
| `docs/diagrams/design-tokens.{mmd,png,svg}` | 3 | Regenerate from `tokens.ts` |
| `packages/core/src/handoff/fixtures/hard-problem*.json` | 2 | Internal names; neutral fixture replaces them (after the go) |

`docs/TECH-CHOICES.md` stays as the provenance log; new entries append to it.
