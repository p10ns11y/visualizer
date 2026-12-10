# 9. Voice coverage

Every point from the owner review of 10 Dec 2026, the one voice source for this pack, mapped to where it lives. Nothing is left unmapped.

| # | Point | Where |
| :--- | :--- | :--- |
| 1 | Plan the rework thoroughly; dump all context first, fine-tune at the end | This pack; [README](README.md) |
| 2 | Origin: a fallback for when the usual SI assistant is out of reach (usage limits, lost access) | [1](01-problem.md) Origin |
| 3 | Mail and inbox checks can be done by hand; job applications already run on another harness with a browser agent; what remains is coding | [1](01-problem.md) Origin |
| 4 | Prompting is not enough to start a complex, creative product with many new tools | [1](01-problem.md) |
| 5 | Compared with GitHub Next's Chopin: spec and plan only, optional decision model | [1](01-problem.md) Origin; Chopin adapter in [8](08-decisions.md) drops |
| 6 | Ours is a deterministic handoff with every gap filled | [1](01-problem.md); F6 in [3](03-feature-specs.md); AC-05 |
| 7 | A first prompt would need pages of precise technical writing, like a lawyer's; ordinary prompting relies on iteration | [1](01-problem.md) Origin |
| 8 | Visualization captures the unexplainable: diagrams, freehand strokes, system design, UI and UX mockups | [1](01-problem.md); F2, F3; [4](04-sheets.md) |
| 9 | Figure everything out first, then hand over to the implementer, like the sprint book | [1](01-problem.md) Origin |
| 10 | XState for state | D1 in [8](08-decisions.md); [5](05-mechanics.md) |
| 11 | UI SDK for behaviour | D13; [6](06-design-system.md) Components |
| 12 | WebMCP for tools and components in the browser | F8; WebMCP tool table in [5](05-mechanics.md) |
| 13 | A2UI and AG-UI for dynamic elements, not used yet | In the build: A2UI and AG-UI in [5](05-mechanics.md), P7a, catalog seeded from `packages/surface-registry`, recreated from the prototype's [`packages/surface-registry`](https://github.com/p10ns11y/visualizer/tree/prototype/packages/surface-registry) (reference reading) and A2UI v0.9.1 |
| 14 | The self-improvement loop: the limited Visualizer used to improve itself | Liturgy verdict in [8](08-decisions.md); the build-prompt loop in [7](07-build-prompts.md) |
| 15 | Result: a strong technical foundation; flow and back-and-forth handled complexity neatly; the UI fell short | D1, D2 in [8](08-decisions.md); UI rebuilt in P1, P3–P5 |
| 16 | The liturgy checks state machine design flaws and runs in CI | Liturgy verdict in [8](08-decisions.md) |
| 17 | Issue #79's roadmap reached S2; not happy with the result | [1](01-problem.md) timeline; drops in [8](08-decisions.md) |
| 18 | Imagined end screenshots led to a design storm that locked the target look and behaviour | F1–F4; [4](04-sheets.md) (issue #89 frames) |
| 19 | Nuances found along the way; some things may be skipped | RB marks in [8](08-decisions.md); [3](03-feature-specs.md) Parked |
| 20 | Expose MCP tools and a server so other harnesses use it without opening the app | F8; MCP table in [5](05-mechanics.md); P7 |
| 21 | Agents can run the actual UI through UI SDK and WebMCP | Agents drive the UI in [5](05-mechanics.md); F8; AC-07 |
| 22 | People may use a model to hand off directly or for decision making | Handoff over ACP and decision help in [5](05-mechanics.md); F5 |
| 23 | ACP from the person's chosen harness (Grok, Claude, Gemini) | F8; ACP sequence in [5](05-mechanics.md); P8 |
| 24 | ACP need not be local: anywhere it is reachable | D8; AC-11 |
| 25 | One prompt mode, `-p`, with a prompt or a reference | F8; `-p` sequence in [5](05-mechanics.md); AC-09 |
| 26 | Three handoff doors: ACP, prompt mode, in-app decision help from a local harness | Flow, `-p`, ACP and decision help in [5](05-mechanics.md) |
| 27 | An SDK: the core of what the UI does, programmatically | D3; SDK surface in [5](05-mechanics.md) |
| 28 | Languages: JavaScript, Python or others | JavaScript in P0; Python deferred: [3](03-feature-specs.md) Parked |
| 29 | Calls such as `visualizer.prompt` and `visualizer.canvas` | SDK surface in [5](05-mechanics.md) |
| 30 | The app uses the SDK internally; UI SDK on top; tools exposed through WebMCP | D3; layers in [5](05-mechanics.md) |
| 31 | Prove SDK, MCP, UI SDK and WebMCP together in a small app first, so no tokens are wasted | D4; P0 |
| 32 | It must scale, with all application code in one place | D3; P0 starter skeleton |
| 33 | CLI: `visualizer start mcp`, `visualizer start sdk` | CLI in [5](05-mechanics.md); P7 |
| 34 | Or click to start inside the app | MCP Start button in [5](05-mechanics.md) Starting it locally; F4 |
| 35 | How the SDK server starts when there is no provider cloud or API key | Starting it locally and config in [5](05-mechanics.md); D7 |
| 36 | One command may bring up both MCP and SDK | `visualizer start` in [5](05-mechanics.md) |
| 37 | Deploy like Ensembly (a setup prompt partners run) or as a hosted service | Distribution in [5](05-mechanics.md); D5, D16 |
| 38 | Hosted needs no OAuth or login: deterministic, no LLM | Deferred: D16 |
| 39 | Hosted may not get ACP | D8; Distribution in [5](05-mechanics.md) |
| 40 | Hosted is stateless; the only cost is CPU | Deferred: D16 |
| 41 | Hosting cost within the free quota; a few free runs per machine | Deferred: D16 |
| 42 | Delete everything except docs, diagrams, references and technical choices | Done: when this branch is merged, `main` holds this pack and the current docs it cites. The old prototype code is kept on the [`prototype` branch](https://github.com/p10ns11y/visualizer/tree/prototype) as reference reading, not code to reuse. There is no pruning step in the build (D19) |
| 43 | Extract what worked technically; keep liturgy only if it worked and scaled as the Visualizer improved itself | Superseded 10 Dec: liturgy stays, re-grounded (D15, AC-19, P2) |
| 44 | Extract the technical decisions: what worked, what did not, frameworks and tools | [8](08-decisions.md) both tables |
| 45 | Produce end-state artifacts as if it shipped: design doc, design system, starter boilerplate or template | [3](03-feature-specs.md), [6](06-design-system.md), P0 starter skeleton |
| 46 | A Page with Canvas: prompts in execution order, the UI canvas, design system references | The Page mirrors this pack; [7](07-build-prompts.md), [6](06-design-system.md) |
| 47 | Internal system mechanics diagrams | [5](05-mechanics.md) |
| 48 | Canvas sheets: App, System, and freehand or context sheets | F2; [4](04-sheets.md) |
| 49 | Page order: problem, outcomes, acceptance criteria, feature specs, diagrams, design references from the actual Visualizer | README order; [6](06-design-system.md) uses the shipped tokens and gem sheets |
| 50 | The same Page or folder goes to Claude and Gemini too | [README](README.md) |
| 51 | Aim for a single-shot production application | [2](02-outcomes-and-acceptance.md); [7](07-build-prompts.md) |
| 52 | Clean, clear, coherent, correct, accurate, precise, no bloat | Whole pack |
| 53 | More diagrams; one clear top-to-bottom flow | Every section ends with a Next link; diagram-led |
| 54 | Three builds (ours, Claude, Gemini), then a remix | [README](README.md) |
| 55 | Clean slate; keep the references and documents but revise them: remove duplicates, outdated decisions and conflicts, latest decision wins | Done: `main` is a clean slate of the handoff pack and the current docs it cites; stale docs stay on the [`prototype` branch](https://github.com/p10ns11y/visualizer/tree/prototype). The external example links are in [References](README.md#references) |
| 56 | A single-shot doc, partner-ready today | This pack |
| 57 | Frontier standard | [2](02-outcomes-and-acceptance.md) acceptance criteria |

57 items: 53 placed in the build, 4 deferred (28 Python, 38, 40, 41), none dropped.

Later owner decisions and answers, 10 Dec, after the review (they win over items 42, 43 and 55):

| # | Point | Where |
| :--- | :--- | :--- |
| L1 | Build from a clean `main`, then build; the old prototype code is kept on the prototype branch as reference reading. Liturgy stays required and is re-grounded; surface-registry stays the starting A2UI catalog | D19; [`prototype` branch](https://github.com/p10ns11y/visualizer/tree/prototype) |
| L2 | Liturgy stays and must catch real design flaws in CI, with a failing-spec queue and a seeded known flaw | D15; AC-19; P2 |
| L3 | Mobile scope: limited mobile, not skipped. On a phone the user can answer the questions, review the canvas and the handoff, approve, and make small tweaks, including the Annotate-style tweak loop after the first build. Building on the full canvas, multi-select and fine edits are desktop-only in v1 | D28; AC-21; F3, F4 in [3](03-feature-specs.md) |
| L4 | Desktop layout: a golden-ratio default split, canvas about 62% and sidebar about 38%; sidebar minimum about 320 px and a maximum width on wide screens; both panes resizable | D29; AC-22; [6](06-design-system.md) Layout proportions |

The external example links are in [References](README.md#references).
