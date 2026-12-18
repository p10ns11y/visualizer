# Design references (28 Nov 2026, Europe/Stockholm)

Refero and Mobbin both refused research at 19:41 (Refero `NO_SUBSCRIPTION`, Mobbin paid plan). The images below are captures of official pages, taken the same evening. Files sit next to this README.

## Reference lock (revised 21:38)

| Slot                                       | Source                                                                                                                                                                         | What it owns                                                                                                                                                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Palette and type                           | owner's paper reference (21:37)                                                                                                                                                | Warm paper canvas, `#fff9f0` cards, pale blue-green tint as the signature colour, deep teal for the primary action and selected state, serif display + clean sans + mono micro-labels, soft large corners |
| Structure                                  | [Framer site generator](https://www.framer.com/)                                                                                                                               | Left rail + live viewport frame; agent activity beside the work                                                                                                                                           |
| Questions and framed content               | [v0](https://v0.dev)                                                                                                                                                           | Question-led start, starter chips, a real page inside a frame                                                                                                                                             |
| Micro-labels, hairlines, numbered callouts | [ui-sdk.dev](https://ui-sdk.dev)                                                                                                                                               | Tracked mono labels (`OVERVIEW`, `ON THIS PAGE`), hairline borders, numbered callouts on diagrams                                                                                                         |
| Agent visibility                           | [kapishdima/uisdk-ideas](https://github.com/kapishdima/uisdk-ideas), [home-operate.tsx](https://github.com/vercel-labs/ui/blob/d55a1d82/apps/docs/components/home-operate.tsx) | Tint on every control the agent changed, "Changed by the agent", paced agent steps with an active ring                                                                                                    |
| Reject                                     | the earlier dark shell and amber accent; empty outline boxes; a second brand colour                                                                                            |                                                                                                                                                                                                           |

Citrine is one of twelve named gems (DESIGN-SYSTEM §1.3). Gem mid is never a UI fill; gems colour marks, washes, glows and a few hexagonal chips at named moments. Teal stays the primary action and the selected state.

## Product captures

| Product               | Source                  | File       | Take from it                                      |
| --------------------- | ----------------------- | ---------- | ------------------------------------------------- |
| Framer site generator | https://www.framer.com/ | not stored | Rail + canvas + agent pane; one saturated action  |
| v0                    | https://v0.dev          | not stored | Question-led start; chips; real content in frames |
| Linear                | https://linear.app      | not stored | Density, scarce colour, rounded product frame     |
| Bolt                  | https://bolt.new        | not stored | One accent on the primary action; kind chips      |
| Lovable               | https://lovable.dev     | not stored | Soft elevation under one focal surface            |
| Framer (site)         | https://www.framer.com  | not stored | Not used                                          |
| Figma                 | https://www.figma.com   | not stored | Not used (marketing hero, cookie dialog)          |
| Arc                   | https://arc.net         | not stored | Not used (farewell page)                          |

## ui-sdk.dev captures

The captures are not stored in this repo.

| Page                                          | Take from it                                                                                                                                                                      |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| https://ui-sdk.dev                            | Large grotesque headline, hairline boxes, `/wait-what` callout, numbered diagram callouts; the home page shows behaviors as live controls (Color Picker, Tabs, Toolbar, Timeline) |
| https://ui-sdk.dev/docs                       | Three-column docs shell, tracked mono section labels, "Copy Prompt" blocks                                                                                                        |
| https://ui-sdk.dev/docs/agents                | Agent pages sit beside Permissions, Observe Changes, History and Undo, WebMCP                                                                                                     |
| https://ui-sdk.dev/docs/react/components/tabs | Preview / Code switch with a reset control; "Keyboard navigation" checklist per component                                                                                         |

## Other people's work built on ui-sdk

| Work                         | Link                                                                                  | Borrow                                                                                                                                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| uisdk-ideas (kapishdima)     | https://github.com/kapishdima/uisdk-ideas                                             | Every field the agent changed is tinted and the header says "Changed by the agent"; one Undo for the whole agent run; `data-agent-confirm` asks first; `data-agent-secret` fields are never read back |
| UI SDK home, "Operate" block | https://github.com/vercel-labs/ui/blob/d55a1d82/apps/docs/components/home-operate.tsx | Paced agent steps: set the active ring, wait about 650 ms, then `act`; list changed labels afterwards                                                                                                 |
| Agent benchmark screen       | https://github.com/vercel-labs/ui/blob/main/benchmarks/agent/README.md                | Settings screen with tabs, a confirm dialog and an accordion that an agent drives in 2 calls                                                                                                          |
| History and Undo             | https://ui-sdk.dev/docs/agents/connect-an-agent/history-and-undo                      | `createHistory(agent)` records value changes with `source`; `undoSource("agent")` reverts only the agent; `elementOf(ref)` points at a control                                                        |
| Observe Changes              | https://ui-sdk.dev/docs/agents/connect-an-agent/observe-changes                       | `agent.subscribe` reports `source` (mouse, keyboard, agent, programmatic) for the log's human/agent mark                                                                                              |

A search of GitHub and the web at 21:40 found no other public project built on ui-sdk; both community items above are small.
