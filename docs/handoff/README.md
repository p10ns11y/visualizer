# Visualizer: single-shot handoff

One pack to rebuild the Visualizer from a clean slate in one pass. The same pack goes to three builders (ours, Claude, Gemini) and the results are remixed. Read top to bottom; each file ends where the next begins. Where this pack and an older doc disagree, this pack wins.

```mermaid
flowchart LR
  P["1 Problem"] --> O["2 Outcomes and acceptance"]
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
| 1 | [01-problem.md](01-problem.md) | Why the product exists |
| 2 | [02-outcomes-and-acceptance.md](02-outcomes-and-acceptance.md) | What done means, as checks |
| 3 | [03-feature-specs.md](03-feature-specs.md) | What each feature does |
| 4 | [04-sheets.md](04-sheets.md) | App, System, Connections and freehand sheets |
| 5 | [05-mechanics.md](05-mechanics.md) | State, SDK layers, MCP, ACP, `-p` |
| 6 | [06-design-system.md](06-design-system.md) | Tokens, gems, type, spacing, motion |
| 7 | [07-build-prompts.md](07-build-prompts.md) | Prompts in strict order |
| 7b | [07b-harness-design-briefs.md](07b-harness-design-briefs.md) | What each builder designs and hands back |
| 8 | [08-decisions.md](08-decisions.md) | Decisions, drops, the liturgy verdict |
| 9 | [09-voice-coverage.md](09-voice-coverage.md) | Every point from the 10 Dec call, mapped |
| — | [REMOVAL-PLAN.md](REMOVAL-PLAN.md) | Files a clean-slate rebuild would not carry |

**Best guess** marks a reversible default that the owner can overturn with one follow-up change. Everything else is read from this repo, issue #79, issue #89, or merged PRs #85, #88 and #90.
