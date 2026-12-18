# 7b. Harness design briefs

Three harnesses build from this pack: a Grok Build cloud agent, Claude and Gemini. We compare the results and remix them.

The Visualizer is the testing ground for the shared UI foundation (see [6](06-design-system.md)). The three builds are competing design experiments on that foundation, so they explore different UI, UX and component ideas within the same fixed base. Each reports findings back to the shared library, the way the adaptate findings table in the prototype's [`packages/surface-registry/docs/DESIGN.md`](https://github.com/p10ns11y/visualizer/blob/prototype/packages/surface-registry/docs/DESIGN.md) does. Plans, links and the files that carry them are listed once in [6. Design system](06-design-system.md).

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

## Fixed base

These are given. A build follows them as written.

- The basic design system tokens ([6](06-design-system.md)): colour, gems, type, spacing, radius, motion and their rules.
- The canvas-first flow and the state model ([5](05-mechanics.md)).
- A2UI and AG-UI are core: agents describe surfaces from the catalog, so the agent-facing layer goes through the bridge and the SDK ([5](05-mechanics.md), A2UI and AG-UI).
- The acceptance criteria ([2](02-outcomes-and-acceptance.md)).
- The shared stack: XState v6, the SDK core, ui-sdk, shadcn, WebMCP, A2UI and AG-UI, and adaptate (`@adaptate/core` and `@adaptate/utils` 3.0.0) for every boundary parse and streamed agent output.

## Open on purpose

UI, UX and components are left open so each harness thinks for itself. No component or layout is prescribed here.

- Design the UI, UX and components as one whole system on shadcn plus ui-sdk. shadcn is not installed in the repo yet; it is planned in the docs. Community renderers map A2UI onto shadcn, and `packages/surface-registry` is the catalog contract. The build recreates it from the prototype's [`packages/surface-registry`](https://github.com/p10ns11y/visualizer/tree/prototype/packages/surface-registry) (reference reading) and A2UI v0.9.1.
- Show the design end to end with the canvas-first flow, the A2UI and AG-UI layer and the mechanics in [5](05-mechanics.md): input to canvas, hinted questions, agents acting, decision help and handoff.

## Options each build evaluates

These are choices to weigh, not decisions. Each build tries them and reports back.

- **Qwen-SVG on the canvas:** evaluate whether agents should write editable SVG onto the Excalidraw canvas instead of opaque images, using [Qwen-SVG](https://github.com/QwenLM/Qwen-SVG) ([announcement](https://x.com/Alibaba_Qwen/status/2130971078004724007), [blog](https://qwen.ai/blog?id=qwen-svg), [tech report](https://github.com/QwenLM/Qwen-SVG/blob/main/Qwen-SVG-tech-report.pdf)). It generates images, motion and audio as readable code. Optional; it prescribes nothing.
- **A2UI-to-shadcn renderer:** each build evaluates `a2ui-shadcn`, `@anycms/a2ui-react-shadcn`, `@a2ui-sdk/react`, or a thin renderer of our own, and reports back (D20).
- **Open decisions D21 to D29** ([8](08-decisions.md), "Open decisions: recommended, builder may differ"): each build takes the recommendation, or picks another option, or proposes a stronger one. If it does not take the recommendation, it records the choice plus its evidence (a test, a measurement, a walkthrough clip, or a cited reference) in its hand-back.

## What each harness hands back

| Item                                                                                                                           | Why the comparison needs it                                     |
| :----------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------- |
| A short design rationale: principles, hierarchy, density, how the canvas and sidebar share the screen                          | Compares the thinking, not only the pixels                      |
| The component inventory as an A2UI catalog extending surface-registry, each entry mapped to shadcn and ui-sdk parts            | Lets the remix pick components across builds                    |
| Screens or recordings of each `startPhase` and flow state, light and dark, wide and narrow                                     | Side-by-side visual comparison                                  |
| One agent-described surface rendered from the catalog, and one decision-help round                                             | Proves the A2UI and AG-UI integration                           |
| The acceptance results (AC-01 to AC-22) and the P0 contract test                                                               | Same bar for all three                                          |
| A list of token gaps found, proposed as additions, not as overrides                                                            | Keeps one design system across the remix                        |
| A gem mapping table: which gem each feature, transition, machine state and phase uses ([6](06-design-system.md) Gems)          | Compares how builds colour the flow, without a fixed step order |
| A verdict on the two options above: Qwen-SVG editable SVG on the canvas, and the A2UI-to-shadcn renderer tried                 | Feeds D20 and the canvas decision                               |
| For each of D21 to D29: the option taken; if not the recommendation, the evidence                                              | Lets the comparison line the builds up on the decision rows     |
| The alias table and gap-rule table used, and the shared neutral fixture output, committed next to the handoff hashes           | Keeps handoff bytes comparable                                  |
| A findings table for the shared library (shadcn + ui-sdk, A2UI and AG-UI, adaptate): what worked, what broke, proposed changes | Feeds the shared foundation                                     |

Next: [8. Decisions and drops](08-decisions.md).
