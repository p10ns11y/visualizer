# 1. Problem and origin

Prompting alone cannot carry a complex creative product. Words drop layout, flow, system shape and the decisions nobody thought to write down, so the implementer guesses and the result drifts.

The Visualizer is the layer before the build. A person (or an SI agent) shows the idea instead of describing it: diagrams, freehand strokes, system design and UI mockups on a canvas. The Visualizer finds the gaps, asks only the questions those gaps need, and hands a deterministic, gap-filled spec to any implementer the person picks.

```mermaid
flowchart LR
  W["Words only"] -->|"gaps, guesses"| I1["Implementer drifts"]
  C["Canvas: sketches, strokes, system design, mockups"] --> G["Gap check: questions and decision cards"]
  G --> H["Handoff JSON: deterministic, no open gaps"]
  H --> I2["Any implementer: model, harness or person"]
```

## Origin

It began as a fallback for when the usual SI assistant is out of reach (usage limits, lost access). Mail and inbox checks can be done by hand, and job applications already run as a flow on another harness with a browser agent, so what remained was coding. Coding with other harnesses showed the gap: prompting alone is not enough to start a complex, creative product with many new tools. A good first prompt would need pages of technical writing with a lawyer's precision; ordinary prompting expects people to iterate instead. GitHub Next's Chopin ([project](https://githubnext.com/projects/chopin/), [repo](https://github.com/githubnext/chopin)) turns a prompt into a detailed plan with an optional decision model, but stops at the spec. The Visualizer ends in a deterministic handoff with every gap filled: plan everything first, then hand it to the implementing model, as in a design sprint.


```mermaid
timeline
  title How the shape was reached
  28 Nov 2026 : Rebuild from bare v0 : few preset questions, live preview, free edit, deterministic build, user-chosen model
  7 Dec 2026 : UI and UX are engineering : state in XState, the UI SDK used fully, dogfood the Visualizer to build the Visualizer
  9 Dec 2026 : Progressive disclosure, issue 79 : nearly empty board, one multimodal input, questions only when needed
  9 Dec 2026 : SDK and MCP exposure : agents can use the Visualizer fully without the UI
  9 Dec 2026 : Multi-canvas sheets, issue 89 : App, System and freehand sheets
  10 Dec 2026 : Local-first runtime : one npm package, CLI doubles as the MCP server, no key
```

## What stays true from the first version

- The export makes no model call and no network call.
- The same answers give byte-identical handoff JSON.
- Tool permissions belong to the harness the person already uses; the Visualizer does not rebuild a permission layer.
- An agent can do every human action, and a human confirms every agent pick that lands in the handoff.

Next: [2. Outcomes and acceptance](02-outcomes-and-acceptance.md).
