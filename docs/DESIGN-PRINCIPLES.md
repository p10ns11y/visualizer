# Design principles

These are the durable rules used to make decisions in the Visualizer. When a new ask conflicts with a rule here, the rule wins unless the rule itself is changed on purpose. [Project goals](PROJECT-GOALS.md) say how success is measured, and [empirical research](EMPIRICAL-RESEARCH.md) says how to check a new ask against both.

The repository docs and CI checks are the source of truth. Skills are optional shortcuts that point back to these docs.

Inspired by Lauren ([@poteto](https://x.com/poteto/status/2137630422595231887)).

## Base Principle

The codebase itself enforces design consistency. Even with zero skills installed, a harness that blindly copies existing repository patterns must produce correct, consistent UI.

Why: skills and prompts are optional, so consistency has to come from single-source primitives, layered CSS, and mechanical CI checks such as `pnpm check:ui-architecture`.

## Native-first order

Choose, in this order: (1) native HTML semantics, (2) modern CSS (Tailwind v4, shadcn), (3) `ui-sdk` for higher-level accessible behavior, (4) JavaScript only when it is the best solution for the interface.

Why: native elements already carry keyboard, focus, and screen-reader behavior, and a JavaScript copy of that behavior is easy to get wrong.

## One source for UI primitives

UI primitives live only in `apps/web/src/components/ui/` (shadcn `ui-sdk-nova` style, wrapping `ui-sdk` behavior) and are re-exported through `apps/web/src/ui/index.ts` (`@/ui`). Feature code imports from `@/ui`. `apps/web/src/index.css` keeps every style rule inside `@layer` blocks, with zero unlayered overrides.

Why: one source means a fix or a style change lands everywhere at once. `pnpm check:ui-architecture` checks the import boundary, unlayered CSS, raw controls, and raw hex values.

## UI design law

Build slowly, like construction, with no hacks that have to be torn down later. Geometry, symmetry, ratios, and purposeful micro-interactions matter; nothing is added for flash. Weigh space and layout shift for every placement. Classify each element as static (always visible) or dynamic (revealed only when needed).

Why: a screen built this way stays stable and readable as features are added.

## Calm interface

Show one primary surface and at most one secondary panel. Keep top chrome to about 6–7% of the viewport height. Do not show issue-number pills or a voice dock all the time. The agent panel, proposal controls, pins, inspect layers (flow, trace, sandbox), handoff, and voice mount only while they are needed and unmount afterwards, driven by the XState flow and by WebMCP or `ui-sdk` agent actions.

Why: the audit of the two UI spikes on 28 Dec 2026 found that permanent side panels and stacked bars cut the usable work area to as little as 44% of the screen (see [empirical research](EMPIRICAL-RESEARCH.md)).

## One real runtime

Keep the real `apps/web/src/App.tsx` runtime, the `ui-sdk` agent wiring in `apps/web/src/lib/agent.ts`, and the WebMCP bridge in `apps/web/src/lib/webmcp.ts` mounted. Never fork a parallel shell app.

Why: people and SI agents change the same board through the same events, and a separate shell loses that wiring. `pnpm check:ui-architecture` fails when this wiring is dropped.

## OSS boundary

Private packages such as `@p10ns11y/layout-prover` and `@p10ns11y/layout-prover-core` never block outside users. They are optional and used only in maintainer CI (skipped for fork pull requests) and local maintainer runs. They are never listed in a public `package.json`, and no `.npmrc` that needs authentication is committed.

Why: anyone must be able to install, build, and try this public repository without access to private packages.

## Security and privacy

No personal data and no back doors in any build. The runner accepts requests only from loopback hosts and origins (`packages/runner/src/guard.ts`). Open folder reads and handoff writes go through `createSandboxBoundary`.

Why: the runner reads and writes local project folders, so it must not be reachable from outside the machine or write outside its root.

## Liturgy records

The Liturgy records in `docs/liturgy/` (`board-intent.json` and `board-graph.snapshot.json`) change only in a change that is about them, with the reason stated in the pull request.

Why: they record the intended board behavior that Liturgy Guard checks against.

## Documentation stays current

Every pull request updates `README.md`, the relevant docs, and screenshots, and removes docs that became stale when a feature changed or was removed.

Why: stale docs mislead the next person or agent that copies existing patterns.
