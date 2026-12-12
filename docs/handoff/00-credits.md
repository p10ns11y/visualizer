# 0. Credits

Who we borrowed from, and for what. One line each. The full link list is in [References](README.md#references).

| Borrowed from | Link | For what |
| :--- | :--- | :--- |
| agentic-sprint skill | <https://github.com/p10ns11y/plugins/blob/main/bot/agentic-sprint/SKILL.md> | The short pre-build pass that stress-tests this handoff (map, sketch, decision list), adapted from a five-day design sprint with the owner as Decider |
| *Sprint* by Jake Knapp, with John Zeratsky and Braden Kowitz | <https://jakeknapp.com/sprint>; book photo: pending | The five-day sprint shape the agentic-sprint method adapts |
| live-engine | <https://github.com/p10ns11y/plugins/tree/main/live-engine> | How each build prompt runs: one live working set, verify before anything irreversible |
| adaptate | <https://github.com/p10ns11y/adaptate>, <https://adaptate-site.vercel.app> | Validation at every boundary and on streamed agent output |
| A2UI | <https://a2ui.open.bot/start>, <https://a2ui.org/specification/v1.0-a2ui/>, <https://a2ui.org/specification/v0.9.1-basic-catalog-implementation-guide/> | Agent-described surfaces and the catalog contract seeded from `surface-registry` |
| AG-UI | <https://github.com/ag-ui-protocol/ag-ui>, <https://docs.ag-ui.com> | The agent-to-UI event stream that carries A2UI messages |
| shadcn/ui | <https://ui.shadcn.com> | The component look, and the npx CLI-as-MCP-server distribution pattern |
| ui-sdk | <https://ui-sdk.dev>, <https://github.com/vercel-labs/ui> | Component behaviour and agent operation of the UI |
| json-render | <https://json-render.dev/docs/a2ui>, <https://json-render.dev/docs/registry> | A registry-backed renderer model for agent-described UI |
| A2UI shadcn renderer options | <https://www.npmjs.com/package/a2ui-shadcn>, <https://www.npmjs.com/package/@anycms/a2ui-react-shadcn>, <https://a2ui-sdk.js.org/> | Candidates each build evaluates for rendering A2UI through shadcn (D20) |
| Chopin, GitHub Next | <https://githubnext.com/projects/chopin/>, <https://github.com/githubnext/chopin>, [architecture](https://github.com/githubnext/chopin/blob/main/docs/architecture.md) | The spec tool we compare against in problem and origin |
| Qwen-SVG (Qwen) | <https://x.com/Alibaba_Qwen/status/2130971078004724007>, <https://qwen.ai/blog?id=qwen-svg>, <https://github.com/QwenLM/Qwen-SVG>, [tech report](https://github.com/QwenLM/Qwen-SVG/blob/main/Qwen-SVG-tech-report.pdf) | Optional: agents writing editable SVG onto the canvas instead of opaque images |
| Ensembly | <https://github.com/thecuriousts/ensembly> | Distribution by giving a partner's harness a setup prompt |
| XState v6 | <https://github.com/statelyai/xstate> | Flow state and model-based test paths |
| ui-sdk example patterns: choice cards, held Start (pinned `8285d34`) | <https://github.com/vercel-labs/ui/blob/8285d3442736d1a6d26a31c2f34d5672a5e254be/examples/components/radio/react/choice-card.tsx>, <https://github.com/vercel-labs/ui/blob/8285d3442736d1a6d26a31c2f34d5672a5e254be/examples/components/button/react/focusable-when-disabled.tsx>, <https://ui-sdk.dev/docs/react/components/radio#choice-card> | Option cards and a Start button that stays reachable while disabled; see root [CREDITS.md](../../CREDITS.md) |
| Vercel deployment API | <https://vercel.com/docs/rest-api/deployments/get-a-deployment-by-id-or-url> | The read-only status the Connections sheet shows in v1 |
| Gems theme inspiration: "Ullam Urugudhaiya" from *Etharkkum Thunindhavan* (music: D. Imman; Sun Pictures) | [video](https://www.youtube.com/watch?v=MKc6VIlTlMI) | The inspiration for the gems theme ([6. Design system](06-design-system.md) Gems) |
| Design references folder | [`docs/design/refs/README.md`](https://github.com/p10ns11y/visualizer/tree/main/docs/design/refs) | The external example source for the design |

The external examples from the design references folder, with that README's own notes, are in [References](README.md#references). Pattern credits for the ui-sdk examples are in the root [CREDITS.md](../../CREDITS.md).
