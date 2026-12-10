# Visualizer v0 taste spec

> Rebuild: [docs/handoff/06-design-system.md](../handoff/06-design-system.md) is the current reference. Where this file disagrees with it or with `tokens.ts`, those win.

For the implementer. Revised 28 Nov 2026, 22:20 (Europe/Stockholm): paper palette, twelve named gems, gem-tinted motion rather than star glyphs, one question at a time on narrow. Tokens, primitives and the transition choreography live in [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md); the PR order is in [BUILD-PLAN.md](BUILD-PLAN.md); sources are in [refs/README.md](refs/README.md).

The asking layout is wide and narrow (390 px, one question at a time). Editing and choosing tools use that same narrow column: the mockup scales into the leftover height, and the move hint and the tool controls stay on the screen. The last-gap picture is a peridot wash. The gem picture is a swatch of all twelve. Those pictures are not stored in this repo.

## Direction

A warm paper workbench. The live preview is the focal point; a pale blue-green tint carries the rest; teal is for the primary action and the selected state only. Twelve muted jewels carry meaning in marks, washes, glows and a few rising chips.

| Trait | Rule |
|-------|------|
| Canvas | Paper `#F3EDE4`, cards `#FFF9F0`, inset panels `#F6F0E5`, 1 px warm border `#E3D9C9`, very soft shadow |
| Signature colour | Tint `#E2EEE7`: quiet chips, tags, metric tiles |
| Teal `#0F5C50` | Start, selected chip outline and text, focus ring. Never a fill on more than one control per screen |
| Gems | Twelve named jewels (sapphire, emerald, amethyst, topaz, pearl, garnet, aquamarine, peridot, citrine, ruby, onyx, rose quartz). Mid, light and glow of each, and the meaning each one carries, are in DESIGN-SYSTEM §1.3. Citrine is the former gold, now one gem among the others |
| Type | Serif display (Newsreader) for the product name and question labels on narrow; sans (Inter) for UI; mono (JetBrains Mono) for ids, counts, tool names and tracked uppercase micro-labels |
| Corners | Large and soft: chips pill, cards 16 px, frames 20 px |

## Focal point per stage

| Stage | Focal point | Quiet |
|-------|-------------|-------|
| asking, nothing answered | The first question | Preview frame already present, faint silhouette |
| asking, answered | The live preview | Questions stay readable |
| editing | The selected node in the preview | Rail recedes |
| choosing tools | The tool chips | Preview one step quieter |
| building | The real parts on the grid. See [BUILDING-STAGE.md](BUILDING-STAGE.md) | No percent and no inert control |
| done | The finished preview and the handoff action | Questions collapsed |

While editing or choosing tools is still loading, one quiet line sits in that stage box. The box keeps its size. There is no spinner.

## Questions

| Viewport | Layout |
|----------|--------|
| Wide | All four questions in the left rail card, as chips. Prompt in sans 15 px, chips 36 px high |
| Narrow (≤720 px) | **One question at a time.** Its label and chips sit on one line; the line scrolls sideways when it does not fit and never wraps. The label is sticky at the left, a soft fade marks the cut edge, chips are 44 px high with scroll-snap. A sticky bottom bar holds **Prev**, a step indicator (`1/4` with four pips) and **Next**, each 44 px, with arrow keys and horizontal swipe |

Chip states: rest (card fill, `#5E8782` border), hover (tint), press (scale 0.98), selected (tint fill, 1.5 px teal border, teal text and a dot, so selection is not colour-only; a bloom in the gem the build mapped to the current state), disabled (muted, warm border), focus (2 px teal ring, 2 px offset). A pressed tool chip uses that same selected state. Keyboard: arrows move, Home/End jump, Enter and Space select; on narrow, arrows past the end go to the next question.

## Preview frame

| `what` | Frame | Content (specific and varied) |
|--------|-------|-------------------------------|
| website | Browser: dots, mono URL pill | Nav, serif heading, paragraph, one action |
| web app | Browser | Inbox rows with mono tag, sender, time; find field; Open |
| saas | Browser | Side list, usage tile, billing panel |
| game | Play field: score and time in the chrome | Field with a few sprites; Play |
| three | Viewport with a thin toolbar | Scene caption, Orbit |
| mobile | Phone, centred (max 11 rem wide on wide) | Three named tabs with a real screen |

Empty: the frame is present with a faint silhouette and the caption "Waiting for a first answer." Narrow: the frame sits directly under the control row, above the question line, and takes the leftover height; rows truncate with an ellipsis, they do not wrap. A wire-board label stays on one line, and the full text stays visible. Advanced mode adds one control labeled later. Opening it shows the picked tools and whether a model id is set. A change of `what` plays `previewMorph` with a rose-quartz wash. The first answer plays `previewFirstLife` with a citrine glow.

## Gap cards

Tint card, 16 px corners, peridot border, mono `OPEN` label in peridot, title, one-line reason from the rule that opened it ("Users — sign-in is still open."). Wide: a row under the frame. Narrow: under the question line as a horizontal scroll-snap row with an `OPEN DECISIONS  3` header; each card shows one line of reason. Settling a card plays `gapResolve` (peridot wash); settling the last one plays `gapClear` (see Delight); no empty "0 gaps" plaque.

## Log strip

One strip, 42 px wide / 34 px narrow, inset fill, mono 11.5 px. On a wide window the row stays that height and the newest line sits fully inside it; older lines move aside. A width change keeps that line inside the row. Each entry starts with an 8 px faceted chip and `YOU` or `AGENT`; the chip is garnet for you and aquamarine for the agent. Narrow shows the newest entry only; the rest are one tap away.

## Layouts

```text
Wide 1280×800                                   Narrow 390×844
┌──────────────────────────────────────────┐    ┌────────────────────┐
│ Visualizer ◆ ASKING·SIMPLE  [Start][…][⚙]│    │ Visualizer ◆ASKING │
├───────────┬──────────────────────────────┤    │ [Start][Pause][…]  │
│ QUESTIONS │ LIVE MOCKUP · WEB APP        │    │ LIVE MOCKUP        │
│ 4 chips   │ ┌ preview frame (fills) ───┐ │    │ ┌ preview frame ─┐ │
│ groups    │ └──────────────────────────┘ │    │ └────────────────┘ │
│           │ [gap][gap][gap]              │    │ What are…? [chip→  │
├───────────┴──────────────────────────────┤    │ OPEN DECISIONS  3  │
│ log strip                                │    │ [gap card →]       │
└──────────────────────────────────────────┘    │ ◆ YOU answered …   │
                                                │ [Prev] 1/4 [Next] ◀ sticky
                                                └────────────────────┘
```

The stage mark (`◆` above) is a 10 px faceted chip in the gem the build mapped to the current state.

## Micro-interactions

Durations and easings come from the motion tokens in DESIGN-SYSTEM. Everything stays under about 300 ms except stage changes (380 ms). Reduced motion is mapped in DESIGN-SYSTEM Part 2. Gem colour on a transition is the meaning of that transition, not a random accent.

| Preset | Trigger | Response | Duration |
|--------|---------|----------|----------|
| `chipHover` | Pointer over a chip | Fill to tint, lift 1 px | 160 ms |
| `chipPress` | Pointer down, Enter, Space | Scale 0.98 | 120 ms |
| `chipSelect` | Selection changes (human or agent) | Paints in the same frame; the tint pill settles in; a bloom in the gem the build mapped to the current state fades | 220 ms |
| `stepSlide` | Next/Prev, arrow past the end, swipe (narrow) | The question line slides 24 px and cross-fades, with a quiet stage-gem wash | 220 ms |
| `previewMorph` | `what` changes | Frame chrome holds; inner content cross-fades with a rose-quartz wash, new tree lays in | 280 ms |
| `previewFirstLife` | First answer | Silhouette fills with content, scale 0.98 → 1; citrine glow and three chips | 280 ms |
| `gapEnter` / `gapLeave` | A decision opens / closes | 8 px rise + fade / 4 px lift + fade | 220 / 180 ms |
| `gapResolve` | A decision is settled | Card fills with peridot-light for 120 ms, then scale 1 → 0.96 and fade | 200 ms |
| `gapClear` | Open count reaches zero | Last resolve, row collapses, peridot hairline and glow on the frame; five peridot chips | 280 ms |
| `controlState` | Enabled / disabled / current; paused | Fill and opacity settle; paused frame takes a quiet onyx wash | 220 ms |
| `stageForward`, `stageJump`, `stageReset` | START / STOP / RESET | Shared chrome holds, body cross-fades and slides 12 px; the view-transition edge is the destination gem (ruby on Stop) | 380 ms |
| `editSelect` / `editMove` | Select / drag a node | Teal ring / transform-only follow, then a short settle with an emerald glow | 160 ms / 200 ms |
| `sheetIn` / `sheetOut` | Settings opens / closes | Backdrop fades; sheet slides up (narrow) or in from the top right (wide) | 280 / 220 ms |
| `logArrive` | New event | 6 px rise + fade; stack shifts; actor chip already in garnet or aquamarine | 180 ms |
| `agentTouch` | Agent `act` on a control | Aquamarine wash + 2 px ring for 600 ms, one 10 px aquamarine chip | 160 in, 600 hold, 160 out |

## Delight

Three moments and one agent chip. Motion, not glyphs: a gem-tinted glow, a short wash, and a few hexagonal faceted chips in that gem's mid and light, which scale in, rise, and fade over about 600 ms. Three to five chips per burst, one for the agent. They draw on a `pointer-events: none` layer and animate transform and opacity only. There are no 4-point stars.

| Moment | Gem | What happens |
|--------|-----|--------------|
| First answer (`previewFirstLife`) | Citrine | The frame fills with content; a citrine glow; a burst of 3 chips at the frame's top edge |
| Last gap closed (`gapClear`) | Peridot | The closing card settles in a peridot wash, a peridot hairline and glow on the frame, a burst of 5 chips rises from the card |
| Done | Pearl | Start/Pause/Stop settle into Reset; a pearl glow and 4 chips at the finished frame; a teal tick in the chrome for 1 s |
| Agent touch | Aquamarine | One 10 px faceted chip on the touched control's corner, plus the wash and ring |

Never at rest, never on every click, at most once per moment per run. Reduced motion: one static chip in the moment's gem for about 400 ms, then it fades. Meaning marks that stay at rest (stage pip, actor chip, gap border) are not bursts.

## Nuance

| Topic | Rule |
|-------|------|
| Empty | Present frame, faint silhouette, no coaching copy, no reviewer notes |
| Loading | Only the inner preview pulses (opacity 0.7–1, 1.2 s) and only when a morph takes over 100 ms; stops under reduced motion |
| Error | Inline next to the control, danger text `#A33A2E` at caption size; a brief ruby-light wash |
| Focus | 2 px teal ring, 2 px offset, on every control; visible on paper, card and tint |
| Keyboard | Tab between question group, preview, controls, Settings, log; arrows, Home, End, Enter, Space inside a group; Esc closes Settings |
| Touch | 44×44 px minimum on narrow, including icon-only Settings and the Prev/Next bar |
| Copy | Second person, short, concrete; log uses the real event names |
| Contrast | WCAG AA: values in DESIGN-SYSTEM. Gem mid is never behind text; ink and muted sit on gem-light |

## Agent experience

| Surface | Rule |
|---------|------|
| `snapshot` / `query` | Named, stable keys only (`stage`, `mode`, `motion`, `question` and `step`, `answers`, `gaps[]`, `selectedId`, `settingsOpen`, `log[]` with `actor`) |
| `act` | Same code path and same motion as a pointer; then `agentTouch` in aquamarine; logged with `actor: "agent"` |
| Indicator | Aquamarine wash, 2 px ring, one chip; no caption overlay |
| Log | `YOU` (garnet) vs `AGENT` (aquamarine) mark on every entry |
| Pacing | Agent-made changes animate 25 % slower (capped at 320 ms) so a person can follow |

## Before and after (apps/web/src at main `a86b576`)

| File | Before | After |
|------|--------|-------|
| `styles.css` | Cream page, Palatino, ink outlines on every pill, no tokens, no focus ring, 27 px chips | Paper tokens, gem tokens, type scale, tint, 44 px narrow targets, focus ring, wide and narrow layouts as drawn |
| `App.tsx` | Title, stage line and four pills stacked; log headed "Event log" | One control bar, micro-label stage with a gem pip, log strip with actor chips, sticky step bar on narrow |
| `ask-view.tsx` | Radio-style labels; all questions at once on narrow | `QuestionChip` and `QuestionStepper`; one question per step on narrow |
| `wire-board.tsx`, `ask/templates.ts` | Loose outline controls (Inbox, Find, Open) | Realistic frame content per `what` |
| `gap-card.tsx` | Outline pill | Tint card with a peridot border and a reason line |
| `view.tsx`, `stage-mark.tsx` | No shared-element names | `<ViewTransition>` names on chrome that persists; gem-tinted group edge |
| `settings-dialog.tsx` | Instant panel | Tokenised sheet with enter/exit |
| `agent.ts`, `allow.ts` | Snapshot, act, query exist | Stable named snapshot; `actor` on log; aquamarine `agentTouch` |
| New `tokens.css`, `packages/core/src/view/tokens.ts`, `apps/web/src/ui/*`, `apps/web/src/motion/*` | | See BUILD-PLAN |

## Acceptance checks (a design review can block the merge)

1. Paper shell, not dark or cream-Palatino. Teal is on Start and the selected state only. Gem mid is never a text or control fill. Citrine is not a second brand colour.
2. Wide 1280×800 and narrow 390×844: nothing overlaps or clips; the preview fills the main area; no dead band.
3. Narrow: preview directly under the control row; one question per step on one non-wrapping line that scrolls sideways; sticky Prev/Next with step indicator, all targets ≥ 44 px; keyboard and swipe work. Editing and choosing tools keep the mockup and those controls inside the 390 px window.
4. Questions are chips; selection is visible without colour (dot and 1.5 px outline).
5. Each `what` preview is a realistic frame with specific, varied content; no reviewer-facing text.
6. Gap cards are tint cards with a peridot border, a reason line, and an update on every answer.
7. Log strip marks `YOU` in garnet and `AGENT` in aquamarine.
8. Contrast meets WCAG AA for text and for control borders (3:1). Ink and muted on every gem-light wash meet 4.5:1.
9. Reduced motion: no transform or layout motion; a burst becomes one static faceted chip in the moment's gem for ~400 ms; gem colour still explains state.
10. Gem bursts appear only at the three moments and the agent chip; never at rest or on a plain click. No 4-point star glyphs.
11. An agent `act` is visible (aquamarine wash, ring, one chip) and logged as `AGENT`.
12. Motion uses transform and opacity only; stage change is within 380 ms and interruptible by the rule in DESIGN-SYSTEM; the named gem of each transition is the one in §1.3.
