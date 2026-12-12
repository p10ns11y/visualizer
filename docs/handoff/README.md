# Visualizer: single-shot handoff

**Credits:** [00-credits.md](00-credits.md): who we borrowed from and for what.

One pack to rebuild the Visualizer in one pass, starting from a clean `main`. `main` holds this pack and the current docs it cites. The old prototype code lives on the [`prototype` branch](https://github.com/p10ns11y/visualizer/tree/prototype), as reference material to read, not code to reuse. The same pack goes to three builders (ours, Claude, Gemini) and the results are remixed. Read top to bottom; each file ends where the next begins. Where this pack and an older doc disagree, this pack wins.

```mermaid
flowchart LR
  CR["0 Credits"] --> P["1 Problem"]
  P --> O["2 Outcomes and acceptance"]
  O --> F["3 Feature specs"]
  F --> S["4 Sheets"]
  S --> M["5 Mechanics"]
  M --> D["6 Design system"]
  D --> B["7 Build prompts"]
  B --> HB["7b Harness design briefs"]
  HB --> X["8 Decisions and drops"]
  X --> V["9 Voice coverage"]
```

| # | File | Answers |
| :--- | :--- | :--- |
| 0 | [00-credits.md](00-credits.md) | Who we borrowed from, and for what |
| 1 | [01-problem.md](01-problem.md) | Why the product exists |
| 2 | [02-outcomes-and-acceptance.md](02-outcomes-and-acceptance.md) | What done means, as checks |
| 3 | [03-feature-specs.md](03-feature-specs.md) | What each feature does |
| 4 | [04-sheets.md](04-sheets.md) | App, System, Connections and freehand sheets |
| 5 | [05-mechanics.md](05-mechanics.md) | State, SDK layers, MCP, ACP, `-p` |
| 6 | [06-design-system.md](06-design-system.md) | Tokens, gems, type, spacing, motion |
| 7 | [07-build-prompts.md](07-build-prompts.md) | Prompts in strict order |
| 7b | [07b-harness-design-briefs.md](07b-harness-design-briefs.md) | What each builder designs and hands back |
| 8 | [08-decisions.md](08-decisions.md) | Decisions, drops, the liturgy verdict |
| 9 | [09-voice-coverage.md](09-voice-coverage.md) | Every point from the owner review of 10 Dec, mapped |

**RB** marks a reversible best guess: a default the owner can overturn with one follow-up change. Everything else is read from this repo, issue #79, issue #89, or merged PRs #85, #88 and #90.

## Before the builds: a short sprint pass

Before the three builds start, a short [agentic-sprint](https://github.com/p10ns11y/plugins/blob/main/bot/agentic-sprint/SKILL.md) pass runs on the starting-screen handoff to stress-test it: 10–15 minutes, essence only (map, sketch, decision list; no interviews). It is a test of the skill's effectiveness and stays short. It closes the wording gaps: surface registry kept, "stage" now board chrome.

Credit: the sprint structure is adapted from *Sprint* by Jake Knapp, with John Zeratsky and Braden Kowitz. Book photo: pending.

## References

This is the one copy of the external example links. Who we borrowed from, and for what, is in [00-credits.md](00-credits.md).

The ui-sdk, vercel-labs/ui and other examples below are reference for the rebuild. They help the builder see how a feature can look and behave.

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
| Grok Build design mode, Annotate | <https://x.com/build/status/2115159585548021814> | Agents take visual prompts: edits to elements, drawing on the page, and review at several screen sizes. Use: tweaking features after the first build. The owner marks up the built Visualizer, and the agent turns the marks into changes. It is not part of the first-build flow. |
| Grok Build /visualize | <https://x.com/build/status/2105012114200887434> | Charts and diagrams drawn from data, shown inline in chat. Use: an example for showing data inline only. It does not shape the main prompt-to-canvas-to-handoff flow. |
| Comfy Agent (ComfyUI Desktop) | <https://x.com/ComfyUI/status/2130108060194808021>, <https://blog.comfy.org/p/comfy-agent-is-now-available-in-desktop> | Agent-driven editing in a node graph: the agent writes custom nodes and wires them into the graph, and it reads the local machine so workflows fit. Patterns to borrow: a one-click handoff of an error to the agent, which comes back with fix suggestions (in the Visualizer, a failed check becomes a fix prompt); a cost estimate before anything runs (here, tokens before a build or harness run); the agent takes new messages while it is still working; parallel runs, each with its own chat, for side-by-side harness comparison. |

Design and example references, from [`docs/design/refs/README.md`](https://github.com/p10ns11y/visualizer/tree/main/docs/design/refs) (notes are that README's own).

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

Repo history cited: [#14](https://github.com/p10ns11y/visualizer/pull/14), [#29](https://github.com/p10ns11y/visualizer/pull/29), [#30](https://github.com/p10ns11y/visualizer/pull/30), [#39](https://github.com/p10ns11y/visualizer/pull/39), [#54](https://github.com/p10ns11y/visualizer/pull/54), [#79](https://github.com/p10ns11y/visualizer/issues/79), [#85](https://github.com/p10ns11y/visualizer/pull/85), [#88](https://github.com/p10ns11y/visualizer/pull/88), [#89](https://github.com/p10ns11y/visualizer/issues/89), [#91](https://github.com/p10ns11y/visualizer/pull/91).
