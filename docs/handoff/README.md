# Visualizer: single-shot handoff

**Credits:** [00-credits.md](00-credits.md): who we borrowed from and for what.

One pack to rebuild the Visualizer in one pass, starting with a pruning pass that deletes the current app source and keeps docs, the external example links, liturgy and `packages/surface-registry`. The same pack goes to three builders (ours, Claude, Gemini) and the results are remixed. Read top to bottom; each file ends where the next begins. Where this pack and an older doc disagree, this pack wins.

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
  V --> RP["Pruning plan"]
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
| — | [REMOVAL-PLAN.md](REMOVAL-PLAN.md) | The pruning pass: the keep list, the deletion list and the external example links |

**RB** marks a reversible best guess: a default the owner can overturn with one follow-up change. Everything else is read from this repo, issue #79, issue #89, or merged PRs #85, #88 and #90.

## Before the builds: a short sprint pass

Before the three builds start, a short agentic-sprint pass runs on the starting-screen handoff to stress-test it: 10–15 minutes, essence only (map, sketch, decision list; no interviews). It is a test of the skill's effectiveness and stays short. It closes the wording gaps: surface registry kept, "stage" now board chrome.

Credit: the sprint structure is adapted from *Sprint* by Jake Knapp, with John Zeratsky and Braden Kowitz. Book photo: pending.

## References

The external example links, with what each shows, are kept once, in the [pruning plan](REMOVAL-PLAN.md#how-the-builder-decides). Who we borrowed from, and for what, is in [00-credits.md](00-credits.md).

Repo history cited: [#14](https://github.com/p10ns11y/visualizer/pull/14), [#29](https://github.com/p10ns11y/visualizer/pull/29), [#30](https://github.com/p10ns11y/visualizer/pull/30), [#39](https://github.com/p10ns11y/visualizer/pull/39), [#54](https://github.com/p10ns11y/visualizer/pull/54), [#79](https://github.com/p10ns11y/visualizer/issues/79), [#85](https://github.com/p10ns11y/visualizer/pull/85), [#88](https://github.com/p10ns11y/visualizer/pull/88), [#89](https://github.com/p10ns11y/visualizer/issues/89), [#91](https://github.com/p10ns11y/visualizer/pull/91).
