# 7b. Harness design briefs

Three harnesses build from this pack: a Grok Build cloud agent, Claude and Gemini. The results are compared and remixed.

```mermaid
flowchart LR
  PACK["This pack: tokens, flow, mechanics, acceptance"] --> G["Grok Build"]
  PACK --> C["Claude"]
  PACK --> M["Gemini"]
  G --> R["Compare creativity and coherence"]
  C --> R
  M --> R
  R --> X["Remix"]
```

## Given, not open

- The basic design system tokens ([6](06-design-system.md)): colour, gems, type, spacing, radius, motion and their rules.
- The canvas-first flow, the state model and the A2UI and AG-UI core layer ([5](05-mechanics.md)).
- The acceptance criteria ([2](02-outcomes-and-acceptance.md)).
- The shared stack every harness uses: XState v6, the SDK core, ui-sdk, shadcn, WebMCP, A2UI and AG-UI, and adaptate (`@adaptate/core` and `@adaptate/utils` 3.0.0) for every boundary parse and streamed agent output.

## Open on purpose

UI, UX and components are left open so each harness thinks independently. Nothing here prescribes a component or a layout.

- Design the UI, UX and components as one whole system on shadcn plus ui-sdk. shadcn is not installed in the repo yet; it is planned in the docs. Community renderers map A2UI onto shadcn, and `packages/surface-registry` is the catalog contract.
- Show how the design works end to end with the canvas-first flow, the A2UI and AG-UI layer, and the mechanics in [5](05-mechanics.md): input to canvas, hinted questions, agents acting, decision help, and handoff.

## What each harness hands back

| Item | Why it is needed for the comparison |
| :--- | :--- |
| A short design rationale: principles, hierarchy, density, how the canvas and sidebar share the screen | Compares the thinking, not only the pixels |
| The component inventory as an A2UI catalog extending surface-registry, each entry mapped to shadcn and ui-sdk parts | Lets the remix pick components across builds |
| Screens or recordings of each `startPhase` and flow state, light and dark, wide and narrow | Side-by-side visual comparison |
| One agent-described surface rendered from the catalog, and one decision-help round | Proves the A2UI and AG-UI integration |
| The acceptance results (AC-01 to AC-18) and the P0 contract test | Same bar for all three |
| A list of token gaps found, proposed as additions, never as overrides | Keeps one design system across the remix |

Next: [8. Decisions and drops](08-decisions.md).
