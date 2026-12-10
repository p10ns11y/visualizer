# Building stage

> Rebuild: [docs/handoff/06-design-system.md](../handoff/06-design-system.md) is the current reference. Where this file disagrees with it or with `tokens.ts`, those win.

For the implementer. 3 Dec 2026. The plate is the design that already exists. Tokens and the stage transition stay in [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md) and [TASTE-SPEC.md](TASTE-SPEC.md).

## References

| Source | Take |
|--------|------|
| [GitHub Actions graph](https://docs.github.com/en/actions/how-tos/monitor-workflows/use-the-visualization-graph) | Each node is a real job. The icon is that job's status. |
| [Vercel deployment state](https://vercel.com/docs/rest-api/deployments/get-a-deployment-by-id-or-url) | `BUILDING` and `READY` are states. The log is the build, not a percent. |
| [Turborepo task graph](https://turborepo.dev/docs/core-concepts/package-and-task-graph) | Nodes are real tasks. A task with no script is not drawn as work. |
| [Progress indicators](https://developer.apple.com/design/human-interface-guidelines/progress-indicators) | A filled track is for a known duration. An invented percent is deceptive. |

## Plate

```text
1280 × 800, live                              390 × 844, paused
┌────────────────────────────────────────┐    ┌────────────────────┐
│ ◆ BUILDING · SIMPLE                    │    │ ◆ BUILDING PAUSED  │
│ ┌ grid ──────────────────────────────┐ │    │ ┌ grid ──────────┐ │
│ │ 4 PARTS                            │ │    │ │ 4 PARTS        │ │
│ │ Harbour notes                      │ │    │ │ onyx wash      │ │
│ │ ◆ Site          ◆ Notes from the…  │ │    │ │ ◆ Site         │ │
│ │ ◆ Read  32, 96  ◆ A short journal  │ │    │ │ ◆ Read  32, 96 │ │
│ │ TOOLS  TypeScript                  │ │    │ │ TOOLS TypeScript│ │
│ └────────────────────────────────────┘ │    │ └────────────────┘ │
│ log                                    │    │ log                │
└────────────────────────────────────────┘    └────────────────────┘
```

The count, the labels, the place, the page, and the tool come from the current answers, design, and tool picks. A part that still sits at home omits the place. No template yet: one line, "Nothing chosen yet", and no invented cells.

## States

| State | What the plate shows |
|-------|----------------------|
| Live | Topaz tick on each real part. Card stays on paper. |
| Paused | The same parts. Ticks and the card wash use onyx. |
| Resumed | Pause ends. The plate is live again. |
| Done | The plate is gone. The export is the done view. |

Start, Pause, and Stop stay in the control bar. The old Build control is gone: its click sent no event. There is no percent and no spinner.

The ticks do not animate. Under reduced motion the plate stays still, and `animation` and `transition` on the tick and the card are none. A stage change keeps the existing transition.
