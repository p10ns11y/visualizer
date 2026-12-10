# 0. Credits

Who we borrowed from, and for what. One line each. The [References](README.md#references) block keeps the full link list.

| Borrowed from | Link | For what |
| :--- | :--- | :--- |
| Agentic-sprint method (Peramanathan's own skill, not public) | No link | The short pre-build pass that stress-tests this handoff: map, sketch, decision list |
| *Sprint* by Jake Knapp, with John Zeratsky and Braden Kowitz | Book; Book photo: pending, Peramanathan to re-send | The five-block sprint shape the agentic-sprint method adapts |
| live-engine | <https://github.com/p10ns11y/plugins/tree/main/live-engine> | How each build prompt runs: one live working set, verify before anything irreversible |
| adaptate | <https://github.com/p10ns11y/adaptate>, <https://adaptate-site.vercel.app> | Validation at every boundary and on streamed agent output |
| A2UI | <https://a2ui.open.bot/start>, <https://a2ui.org/specification/v1.0-a2ui/>, <https://a2ui.org/specification/v0.9.1-basic-catalog-implementation-guide/> | Agent-described surfaces and the catalog contract seeded from `surface-registry` |
| AG-UI | No link recorded in the repo | The agent-to-UI event stream that carries A2UI messages |
| shadcn/ui | No link recorded in the repo | The component look, and the npx CLI-as-MCP-server distribution pattern |
| ui-sdk | <https://ui-sdk.dev>, <https://github.com/vercel-labs/ui> | Component behaviour and agent operation of the UI |
| json-render | <https://json-render.dev/docs/a2ui>, <https://json-render.dev/docs/registry> | A registry-backed renderer model for agent-described UI |
| A2UI shadcn renderer options | <https://www.npmjs.com/package/a2ui-shadcn>, <https://www.npmjs.com/package/@anycms/a2ui-react-shadcn>, <https://a2ui-sdk.js.org/> | Candidates each build evaluates for rendering A2UI through shadcn (D20) |
| Chopin, GitHub Next | <https://githubnext.com/projects/chopin/>, <https://github.com/githubnext/chopin>, [architecture](https://github.com/githubnext/chopin/blob/main/docs/architecture.md) | The spec tool we compare against in problem and origin |
| Qwen-SVG (Qwen) | <https://x.com/Alibaba_Qwen/status/2130971078004724007>, <https://qwen.ai/blog?id=qwen-svg>, <https://github.com/QwenLM/Qwen-SVG>, [tech report](https://github.com/QwenLM/Qwen-SVG/blob/main/Qwen-SVG-tech-report.pdf) | Optional: agents writing editable SVG onto the canvas instead of opaque images |
| Ensembly | <https://github.com/thecuriousts/ensembly> | Distribution by giving a partner's harness a setup prompt |
| XState v6 | <https://github.com/statelyai/xstate> | Flow state and model-based test paths |
| Vercel deployment API | <https://vercel.com/docs/rest-api/deployments/get-a-deployment-by-id-or-url> | The read-only status the Connections sheet shows in v1 |
| Design references folder | [`docs/design/refs/README.md`](https://github.com/p10ns11y/visualizer/tree/main/docs/design/refs) | The external example source for the pruning pass and the design |

## Examples in the design references folder

Notes are that README's own.

| Example | Link | Borrowed for |
| :--- | :--- | :--- |
| ui-sdk.dev home | <https://ui-sdk.dev> | Micro-labels, hairline boxes, numbered diagram callouts; behaviors as live controls |
| ui-sdk.dev docs | <https://ui-sdk.dev/docs> | Three-column docs shell, tracked mono section labels, "Copy Prompt" blocks |
| ui-sdk.dev agents | <https://ui-sdk.dev/docs/agents> | Agent pages beside Permissions, Observe Changes, History and Undo, WebMCP |
| History and Undo | <https://ui-sdk.dev/docs/agents/connect-an-agent/history-and-undo> | Agent-only undo and value-change history with `source` |
| Observe Changes | <https://ui-sdk.dev/docs/agents/connect-an-agent/observe-changes> | Human/agent source marks in the log |
| React Tabs | <https://ui-sdk.dev/docs/react/components/tabs> | Preview / Code switch with reset; keyboard checklist per component |
| UI SDK home, "Operate" block | <https://github.com/vercel-labs/ui/blob/d55a1d82/apps/docs/components/home-operate.tsx> | Paced agent steps with an active ring |
| Agent benchmark screen | <https://github.com/vercel-labs/ui/blob/main/benchmarks/agent/README.md> | An agent driving a settings screen in 2 calls |
| uisdk-ideas (kapishdima) | <https://github.com/kapishdima/uisdk-ideas> | Tinting agent-changed fields, one Undo per agent run, confirm and secret marks |
| v0 | <https://v0.dev> | Question-led start, starter chips, a real page inside a frame |
| Framer site generator | <https://www.framer.com/> | Left rail, live viewport frame, agent activity beside the work |
| Linear | <https://linear.app> | Density, scarce colour, rounded product frame |
| Bolt | <https://bolt.new> | One accent on the primary action; kind chips |
| Lovable | <https://lovable.dev> | Soft elevation under one focal surface |
| Figma | <https://www.figma.com> | Listed, not used |
| Arc | <https://arc.net> | Listed, not used |

