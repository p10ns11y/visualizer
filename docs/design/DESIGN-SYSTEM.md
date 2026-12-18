# Visualizer design system and interactive flow

> Code paths named in this file, such as `packages/core` and `apps/web`, are on the [`prototype` branch](https://github.com/p10ns11y/visualizer/tree/prototype). They are reference reading, not code to reuse: the build starts from a clean `main`.

> Rebuild: [docs/handoff/06-design-system.md](../handoff/06-design-system.md) is the current reference. Where this file disagrees with it or with `tokens.ts`, those win.

For the implementer. 28 Nov 2026, 22:20 (Europe/Stockholm), against main `a86b576`. Taste and layouts: [TASTE-SPEC.md (prototype)](https://github.com/p10ns11y/visualizer/blob/prototype/docs/design/TASTE-SPEC.md). PR order: [BUILD-PLAN.md (prototype)](https://github.com/p10ns11y/visualizer/blob/prototype/docs/design/BUILD-PLAN.md). Sources: [refs/README.md](refs/README.md). Gem swatches are the twelve token colours.

Guidance used: the `modern-web-guidance` guides `motion`, `same-document-transitions`, `animate-element-entry-exit`, `animate-to-intrinsic-sizes`, `carousel`, `dialog`, `scrollability-affordance-hints` and `performance` ([package](https://www.npmjs.com/package/modern-web-guidance)), the [ui-sdk.dev](https://ui-sdk.dev/docs) docs, the [React 19.3 release](https://react.dev/blog/2026/09/09/react-19-3) and [Motion's docs](https://motion.dev/docs). Browser support notes come from those guides.

---

# Part 1. Design system

## 1.1 Where tokens live

```mermaid
flowchart LR
  T["packages/core/src/view/tokens.ts<br/>typed values + names"] --> C["apps/web/src/tokens.css<br/>:root custom properties"]
  T --> J["apps/web/src/motion/*<br/>WAAPI + burst helper read the same numbers"]
  C --> P["primitives: data-slot + data-* hooks"]
  X["unit test: names in tokens.ts == names in tokens.css"] --> T
  X --> C
```

CSS custom properties are the source for styling; the typed export exists so JavaScript (bursts, FLIP, tests) reads the same numbers. One test fails the build if the two name sets differ.

## 1.2 Colour

One signature colour (tint), one action colour (teal), warm neutrals, and twelve named gems. Ratios are WCAG 2.2 contrast ([text, 4.5:1](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html); [controls, 3:1](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)).

| Token           | Hex       | Role                                                       | Check                                                                                   |
| --------------- | --------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `--paper`       | `#F3EDE4` | Page                                                       |                                                                                         |
| `--card`        | `#FFF9F0` | Cards, frame, rail, bottom bar                             |                                                                                         |
| `--inset`       | `#F6F0E5` | Inset panels, rows, log strip                              |                                                                                         |
| `--tint`        | `#E2EEE7` | Signature: quiet chips, tags, metric tiles                 |                                                                                         |
| `--tint-strong` | `#CFE3DA` | Hover and pressed on tint                                  |                                                                                         |
| `--teal`        | `#0F5C50` | Primary action fill, selected outline and text, focus ring | white on teal 7.87; teal on card 7.52; on paper 6.77; on tint 6.61; on tint-strong 5.87 |
| `--teal-hover`  | `#0B4A40` | Primary hover                                              | white 10.16                                                                             |
| `--line-ui`     | `#5E8782` | Border of interactive controls                             | 3.81 on card, 3.43 on paper, 3.35 on tint                                               |
| `--teal-line`   | `#A4C3C0` | Connectors and dividers (decorative)                       | 1.80: never the only cue                                                                |
| `--warm-line`   | `#E3D9C9` | 1 px card and frame border (decorative)                    |                                                                                         |
| `--ink`         | `#1F1B16` | Text                                                       | on paper 14.71; card 16.35; tint 14.36; tint-strong 12.76                               |
| `--muted`       | `#5E574C` | Secondary text, micro-labels                               | paper 6.13; card 6.82; tint 5.99; inset 6.29; tint-strong 5.32                          |
| `--disabled`    | `#8A8376` | Disabled text (exempt)                                     | 3.59 on card                                                                            |

Rules: teal fills one control per screen (Start). Selected is tint fill + 1.5 px teal outline + dot, never colour alone. Gem mid is never a text or control fill.

## 1.3 Gem palette

Twelve jewel tones, slightly muted so they sit on paper. Each gem has mid (sprite, pip, border, halo source), light (wash that may hold text) and glow (`rgba(mid, 0.32)`). The twelve colours are the gem tokens: twelve jewel tones, used as a palette only; each build maps them to its own features, transitions, states and phases.

| Gem         | Mid       | Light     | Glow                    | Meaning             | Where it shows                                                                                |
| ----------- | --------- | --------- | ----------------------- | ------------------- | --------------------------------------------------------------------------------------------- |
| Sapphire    | `#3A5680` | `#CAD4E2` | `rgba(58,86,128,.32)`   | Build's own mapping | Stage-mark pip, view-transition edge, chip bloom and step slide                               |
| Emerald     | `#2A6840` | `#C9E3D3` | `rgba(42,104,64,.32)`   | Build's own mapping | View-transition edge, settle glow after an edit move                                          |
| Amethyst    | `#6A4A78` | `#DACDDF` | `rgba(106,74,120,.32)`  | Build's own mapping | View-transition edge, tool-chip bloom                                                         |
| Topaz       | `#8F5A22` | `#E7D7C6` | `rgba(143,90,34,.32)`   | Build's own mapping | View-transition edge, progress-tick glow                                                      |
| Pearl       | `#7E756A` | `#E4DCCF` | `rgba(126,117,106,.32)` | Build's own mapping | View-transition edge, done flourish (sprites and glow)                                        |
| Garnet      | `#6E3336` | `#E2CBCC` | `rgba(110,51,54,.32)`   | Actor: you          | Log mark for YOU                                                                              |
| Aquamarine  | `#1E6A72` | `#C6E3E6` | `rgba(30,106,114,.32)`  | Actor: agent        | Log mark for AGENT, agent-touch wash, ring and one sprite                                     |
| Peridot     | `#5F702C` | `#DDE3C9` | `rgba(95,112,44,.32)`   | Open decision       | Gap-card border, resolve wash, last-gap glow and sprites                                      |
| Citrine     | `#8F7A18` | `#E9E2C4` | `rgba(143,122,24,.32)`  | First answer        | `previewFirstLife` glow and sprites. Citrine is the former gold, now one gem among the twelve |
| Ruby        | `#9A3A48` | `#E4C9CD` | `rgba(154,58,72,.32)`   | Stop and error      | Stop flourish, `stageJump` edge, error wash                                                   |
| Onyx        | `#3A3530` | `#D6D3CE` | `rgba(58,53,48,.32)`    | Paused              | Quiet frame wash while paused                                                                 |
| Rose quartz | `#9A606C` | `#DFCDD1` | `rgba(154,96,108,.32)`  | Template change     | `previewMorph` wash when `what` changes                                                       |

Token names: `--gem-sapphire`, `--gem-sapphire-light`, `--gem-sapphire-glow`, and the same pattern for every gem (rose quartz light and glow are `--gem-rose-quartz-light` and `--gem-rose-quartz-glow`).

Contrast (computed from the values above):

| Check                     | Result                                         |
| ------------------------- | ---------------------------------------------- |
| Ink on every light wash   | 11.03–13.16, all above 4.5:1                   |
| Muted on every light wash | 4.60–5.48, all above 4.5:1                     |
| Mid against paper         | 3.63–10.42, all above 3:1 (graphic)            |
| Mid against card          | 4.04–11.58, all above 3:1                      |
| Citrine mid on paper      | 3.63, the closest call; never used behind type |

Glow recipe (do not animate the shadow itself; animate the layer's opacity): `0 0 0 1px` mid at 0.55, `0 0 38px 4px` the glow token.

## 1.4 Type

| Token            | Family         | Size / line                            | Weight        | Use                                          |
| ---------------- | -------------- | -------------------------------------- | ------------- | -------------------------------------------- |
| `--font-display` | Newsreader     | 1.5 rem / 1 (1.375 rem narrow)         | 500           | Product name                                 |
| `--font-ui`      | Inter          | 0.8125–0.9375 rem / 1.3                | 400, 500, 600 | Chips, buttons, prompts, rows                |
| `--font-mono`    | JetBrains Mono | 0.65625–0.72 rem                       | 400, 500      | Ids, counts, URL pill, log, tags             |
| `.micro`         | JetBrains Mono | 0.656 rem, tracking 0.14 em, uppercase | 500           | `LIVE MOCKUP`, `QUESTIONS`, `OPEN DECISIONS` |

Fallbacks: `Georgia, serif`; `ui-sans-serif, system-ui, sans-serif`; `ui-monospace, monospace`. Self-host Latin woff2 only, `font-display: swap`: Newsreader 500 (24 kB), Inter 400/500/600 (24 kB each), JetBrains Mono 400/500 (21–22 kB each), about 160 kB in total, all OFL-1.1 via `@fontsource`. Preload only Inter 500 and Newsreader 500.

## 1.5 Space, radius, elevation

| Token                                 | Values                                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `--space-1…7`                         | 4, 8, 12, 16, 20, 24, 32 px                                                                       |
| Screen padding                        | 24 px wide, 12 px narrow                                                                          |
| `--r-chip` / `--r-card` / `--r-frame` | 999 px / 16 px / 20 px                                                                            |
| `--shadow-soft`                       | `0 10px 30px rgba(74,58,34,.07)` plus a 1 px white inner highlight, on frame, rail and sheet only |
| `--shadow-bar`                        | `0 -8px 24px rgba(74,58,34,.06)`, sticky step bar                                                 |

## 1.6 Motion tokens

| Token           | Value                                                  | Use                                                                                                                                                                                 |
| --------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--ease-out`    | `cubic-bezier(0.16, 1, 0.3, 1)`                        | Enter, hover, log, sheet                                                                                                                                                            |
| `--ease-settle` | `linear(0, 0.42 12%, 0.86 28%, 1.04 44%, 0.99 60%, 1)` | Drag settle and chip pill: a spring-shaped curve with no library ([`linear()`, Baseline since 2023-12-11](https://developer.mozilla.org/en-US/docs/Web/CSS/easing-function/linear)) |
| `--dur-press`   | 120 ms                                                 | Press, focus ring                                                                                                                                                                   |
| `--dur-move`    | 220 ms                                                 | Select, gap, log, control state, step slide, gem bloom                                                                                                                              |
| `--dur-morph`   | 280 ms                                                 | Preview morph, sheet in                                                                                                                                                             |
| `--dur-stage`   | 240 ms                                                 | Stage change (value in `tokens.ts`)                                                                                                                                                 |
| `--dur-reduce`  | 80 ms                                                  | Opacity or colour only under reduced motion                                                                                                                                         |

## 1.7 Gem motion (sprites, glows, blooms)

"Sparkle" here means motion: short, gem-tinted blooms, washes, view-transition edges and a few rising chips. It does not mean a star glyph or an emoji. Sprites are small hexagonal faceted chips, filled with the moment's mid and light, with a darkened mid edge. No 4-point stars.

| Token              | Value                                                                                                                |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `burst.count`      | `firstAnswer` 3 (citrine), `lastGapClosed` 5 (peridot), `done` 4 (pearl), `agentTouch` 1 (aquamarine). Never above 5 |
| `burst.size` px    | `firstAnswer` 20/14/10; `lastGapClosed` 34/26/22/22/18; `done` 28/20/16/12; `agentTouch` 10                          |
| `burst.durationMs` | 600 (agent sprite 500); stagger 40 ms; easing `--ease-out`                                                           |
| `burst.shape`      | Hexagonal faceted chip (6 triangular facets). One inline SVG per sprite, colours from the gem tokens.                |
| `burst.reduced`    | One static chip in the moment's gem, opacity only, 400 ms                                                            |
| `burst.glow`       | The moment's glow token, opacity 0 → 1 → 0 across 600 ms, on a pseudo-element. Never animate `box-shadow`            |
| Triggers           | `previewFirstLife` (citrine), `gapClear` (peridot), done (pearl), `agentTouch` (aquamarine). Nothing else            |
| Frequency          | Once per moment per run; the set clears on RESET. Skipped when the tab is hidden                                     |

Blooms and washes (CSS, not sprites), always the gem of the meaning:

| Motion                                      | Gem                                               | Effect                                                                                                          |
| ------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `chipSelect`, `stepSlide`                   | The gem the build mapped to the current state     | A radial wash scales 0.6 → 1.15 and fades, 220 ms, `opacity` and `transform` only                               |
| `gapResolve`, `gapClear`                    | Peridot                                           | The card fills with `--gem-peridot-light` and the frame takes a peridot hairline and glow; then the card leaves |
| `stageForward` / `stageDone` / `stageReset` | The gem the build mapped to the destination state | View-transition group edge is tinted with that gem's glow                                                       |
| `stageJump`                                 | Ruby                                              | Same, ruby edge                                                                                                 |
| `previewMorph`                              | Rose quartz                                       | Inner wash while `what` changes                                                                                 |
| `previewFirstLife`                          | Citrine                                           | Frame glow + 3 chips                                                                                            |
| `controlState` (paused)                     | Onyx                                              | Quiet frame wash, no chips                                                                                      |
| `agentTouch`                                | Aquamarine                                        | Wash, 2 px ring, one 10 px chip                                                                                 |
| `logArrive`                                 | Garnet or aquamarine, from `source`               | The mark is a 8 px faceted chip in the actor gem                                                                |

```ts
// apps/web/src/motion/burst.ts — transform and opacity only; no library
export function burst(layer: HTMLElement, from: DOMRect, moment: Moment): void {
  if (document.hidden || fired.has(moment)) return;
  fired.add(moment); // cleared on RESET
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const gem = gemFor(moment); // citrine, peridot, pearl, aquamarine
  const n = reduce ? 1 : burstTokens.count[moment];
  for (let i = 0; i < n; i++) {
    const el = chip(layer, gem, burstTokens.size[moment][i], placeAt(from, i)); // left/top set once
    const [dx, dy] = drift(i);
    el.animate(
      reduce
        ? [{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }]
        : [
            { transform: `translate(${dx}px,${dy}px) scale(0) rotate(-12deg)`, opacity: 0 },
            { transform: `translate(${dx}px,${dy - 8}px) scale(1) rotate(0deg)`, opacity: 1, offset: 0.35 },
            { transform: `translate(${dx}px,${dy - 18}px) scale(0.7) rotate(10deg)`, opacity: 0 },
          ],
      { duration: reduce ? 400 : 600, delay: i * 40, easing: "cubic-bezier(0.16,1,0.3,1)", fill: "both" },
    ).finished.then(() => el.remove());
  }
}
```

The layer is `position: fixed; inset: 0; pointer-events: none; z-index` below dialogs, `aria-hidden="true"`.

## 1.8 Primitives on `@ui-sdk/react`

ui-sdk is a library of behaviors; parts render unstyled with a `data-slot` and state attributes (`data-selected`, `data-highlighted`, `data-disabled`, `data-open`, `aria-pressed`), and parts that come and go get `data-starting-style` and `data-ending-style` ([Style a Component](https://ui-sdk.dev/docs/core/kernel/style-a-component)). We follow that: **one stylesheet per `data-slot`, state in attributes, no state in class names.** Only things an agent must read or act on become primitives; frames and cards stay plain components. Every control has an accessible name (ui-sdk's bridge matches labels, [docs](https://ui-sdk.dev/docs/agents/connect-an-agent)).

| Primitive                 | Built from                                                                    | `data-slot`        | Notes                                                                                                                                                                                                                                                                                 |
| ------------------------- | ----------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `QuestionChoices` (group) | ui-sdk `RadioGroup`, `Radio`, and `RadioIndicator` on `label[data-slot=card]` | `card`             | 44 px targets. Arrows and Space are the native radio keys (no Home, End, or Enter). Selected uses a 2 px teal border, an inset ring, and the indicator, not colour alone. In my words opens `NoteField`.                                                                              |
| `QuestionStepper`         | Plain component driving `step` state + `scroll-snap` line                     | `question-stepper` | Prev/Next, `n/N`, pips; arrow past the end, swipe; exposes `step` to `snapshot`                                                                                                                                                                                                       |
| `PreviewFrame`            | Plain component, container query on its own width                             | `preview-frame`    | Variants browser, phone, game, scene; states empty, loading, filled, error, paused (onyx wash)                                                                                                                                                                                        |
| `GapCard`                 | Plain component (`gap-card.tsx` exists)                                       | `gap-card`         | open, resolving, leaving; peridot border                                                                                                                                                                                                                                              |
| `ControlBar`              | ui-sdk `button` + `toolbar`                                                   | `control-bar`      | Start, Pause, Stop, Settings; Reset after done. Start uses `focusableWhenDisabled` and `aria-describedby` until What is answered                                                                                                                                                      |
| `NoteField`               | ui-sdk `Field`, `FieldLabel`, and `Textarea` (`autoResize`)                   | `note-field`       | Open when the choice is own. Scrolls into view (`block: nearest`; instant under reduced motion). No max length                                                                                                                                                                        |
| `SessionStatus`           | Plain component, `role="status"`, `aria-live="polite"`                        | `session-status`   | Fixed, no layout space: bottom-left above 720 px, under the toolbar at 720 px and below, so it covers no control. Session cleared. with Undo (44 px), nine seconds, held on hover or keyboard focus, ends on Escape or the first answer; Not saved in this browser when a write fails |
| `LogStrip`                | Plain list, `aria-live="polite"` off by default                               | `log-strip`        | Actor mark is a faceted chip: garnet or aquamarine                                                                                                                                                                                                                                    |
| `SettingsSheet`           | ui-sdk `dialog`                                                               | `settings-sheet`   | Narrow: bottom sheet; wide: top-right panel                                                                                                                                                                                                                                           |
| `AgentTouchIndicator`     | Overlay driven by `agent.subscribe`                                           | `agent-touch`      | Aquamarine wash, ring, one chip; `pointer-events: none`                                                                                                                                                                                                                               |
| `GemLayer`                | Fixed overlay + helper above                                                  | `gem-layer`        | Nothing at rest                                                                                                                                                                                                                                                                       |

## 1.9 States per primitive

`·` means the state does not apply. Agent-touched is the same for all controls: aquamarine wash fading to rest over 600 ms, 2 px aquamarine ring, one 10 px aquamarine chip, set from `data-agent-touch` for 760 ms.

| Primitive       | Rest                                       | Hover                             | Press                       | Focus                                        | Selected                                                 | Disabled                                           |
| --------------- | ------------------------------------------ | --------------------------------- | --------------------------- | -------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------- |
| QuestionChoices | card fill, warm border                     | tint fill                         | scale 0.98                  | 2 px teal ring, 2 px offset                  | 2 px teal border, inset ring, bold text, radio indicator | muted text, warm border                            |
| QuestionStepper | label + chips on one line                  | ·                                 | Prev/Next scale 0.98        | ring on Prev, Next, line                     | pip filled teal                                          | Prev disabled at step 1, Next at last (text muted) |
| PreviewFrame    | card, warm border, soft shadow             | ·                                 | ·                           | ring when it has focusable nodes             | selected node: teal ring (edit)                          | loading: inner opacity pulse; paused: onyx wash    |
| GapCard         | tint, peridot border, `OPEN` in peridot    | `--gem-peridot-light`             | scale 0.99 (edit hook only) | ring                                         | resolved: peridot wash 120 ms then leaves                | ·                                                  |
| ControlBar      | Start teal fill; others card + `--line-ui` | Start `--teal-hover`; others tint | scale 0.98                  | ring                                         | current (Pause while paused): tint + teal outline        | muted text, warm border                            |
| LogStrip        | inset, mono, actor chip                    | ·                                 | ·                           | focusable for scroll                         | newest row ink                                           | ·                                                  |
| SettingsSheet   | closed                                     | ·                                 | ·                           | focus moves into the sheet, returns on close | ·                                                        | ·                                                  |

---

# Part 2. Interactive and reactive UX flow

## 2.1 Choreography, driven from machine state

`flowMachine` is a parallel machine: `stage` (asking, editing, choosingTools, building, done) with `live`/`paused` motion, and `mode` (simple, advanced). Events: `START`, `PAUSE`, `STOP`, `TOGGLE_MODE`, `RESET`. RESET targets asking inside the stage region, so the mode region stays. Question steps, template switches, gap resolves and edit moves are **not** machine events; they are `Answers` and `Design` changes, so the table treats them as derived changes.

```mermaid
stateDiagram-v2
  [*] --> asking
  asking --> editing: START / stageForward (emerald edge)
  editing --> choosingTools: START / stageForward (amethyst edge)
  choosingTools --> building: START / stageForward (topaz edge)
  building --> done: START / stageDone (pearl edge + chips)
  asking --> done: STOP / stageJump (ruby edge)
  editing --> done: STOP / stageJump
  choosingTools --> done: STOP / stageJump
  building --> done: STOP / stageJump
  done --> asking: RESET / stageReset (sapphire edge)
  asking --> asking: PAUSE, START (resume) / controlState (onyx)
```

```mermaid
flowchart LR
  M["flowMachine snapshot + Answers + Design"] --> I["transitionFor(prev, next)<br/>pure, in packages/core, tested over all 11 state ids"]
  I --> N["named transition + gem"]
  N --> A["data-attrs + CSS transitions<br/>(micro, blooms, washes)"]
  N --> V["React 19.3 ViewTransition<br/>(stage, template, page open)"]
  N --> W["WAAPI helper<br/>(edit move, gem bursts)"]
  A --> R["rendered frame"]
  V --> R
  W --> R
```

`transitionFor(prev, next): { name, direction, gem } | null` is a pure function beside `viewFor`; one unit test enumerates every `flowStateIds` pair (and the MBT run asserts it never returns a name for an illegal pair). Components never decide animation on their own; they apply the name and the gem.

| Trigger                                                             | Name                   | Gem                  | Enter                                                                                                     | Exit                                        | Shared element                                                        | Mechanism                                                       | Duration, easing               | Interrupt rule |
| ------------------------------------------------------------------- | ---------------------- | -------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------ | -------------- |
| START asking→editing, editing→choosingTools, choosingTools→building | `stageForward`         | Destination stage    | Body fades in, from 12 px right; group edge in the gem glow                                               | Body fades out, 12 px left                  | Title, control bar, preview frame, log strip (`view-transition-name`) | `<ViewTransition>`                                              | 380 ms, `--ease-out`           | R2             |
| START building→done                                                 | `stageDone`            | Pearl                | As `stageForward`; handoff card rises 8 px                                                                | As above                                    | Same                                                                  | `<ViewTransition>` + pearl burst                                | 380 ms                         | R2             |
| STOP from any stage                                                 | `stageJump`            | Ruby                 | Fade only (no slide); ruby edge                                                                           | Fade                                        | Same                                                                  | `<ViewTransition>`                                              | 380 ms                         | R2             |
| RESET done→asking                                                   | `stageReset`           | Sapphire             | Slide from the left; sapphire edge                                                                        | Slide right                                 | Same                                                                  | `<ViewTransition>`                                              | 380 ms                         | R2             |
| START while paused / PAUSE                                          | `controlState`         | Onyx while paused    | Fill and opacity settle; frame takes a quiet onyx wash                                                    |                                             |                                                                       | CSS on `data-motion`                                            | 220 ms                         | R1             |
| TOGGLE_MODE (Settings)                                              | `modeToggle`           | ·                    | `later` panel enters with `@starting-style`; height by `interpolate-size` where supported, jump elsewhere | Reverse                                     |                                                                       | CSS                                                             | 220 ms                         | R1             |
| Answer a question                                                   | `chipSelect`           | Current stage        | Pill settles on the chip, same frame; a gem bloom fades on the chip                                       |                                             | Selected pill (`anchor` via CSS)                                      | CSS on `data-selected`                                          | 220 ms, `--ease-settle`        | R1             |
| Step Next/Prev (narrow)                                             | `stepSlide`            | Current stage        | New line slides 24 px and fades in, with a quiet gem wash                                                 | Old fades out                               | Step pips                                                             | CSS transform on the line                                       | 220 ms                         | R1             |
| `what` changes                                                      | `previewMorph`         | Rose quartz          | New content lays in; rose-quartz inner wash                                                               | Old cross-fades out                         | Frame chrome (`preview-frame` name)                                   | `<ViewTransition>` update                                       | 280 ms                         | R2             |
| First answer                                                        | `previewFirstLife`     | Citrine              | Silhouette fills, 0.98 → 1; citrine glow                                                                  |                                             |                                                                       | CSS + citrine burst                                             | 280 ms                         | R1             |
| Gap opens / closes                                                  | `gapEnter`, `gapLeave` | Peridot              | 8 px rise + fade                                                                                          | 4 px lift + fade                            |                                                                       | `@starting-style`, `data-ending-style`                          | 220 / 180 ms                   | R1             |
| Gap settled                                                         | `gapResolve`           | Peridot              |                                                                                                           | Peridot light wash 120 ms, scale 0.96, fade |                                                                       | CSS                                                             | 200 ms                         | R1             |
| Last gap settled                                                    | `gapClear`             | Peridot              | Peridot hairline and glow on the frame                                                                    | Row collapses                               |                                                                       | CSS + peridot burst                                             | 280 ms                         | R1             |
| Select a preview node (editing)                                     | `editSelect`           | ·                    | Teal ring                                                                                                 |                                             |                                                                       | CSS on `data-selected`                                          | 160 ms                         | R1             |
| Drag a node (editing)                                               | `editMove`             | Emerald on settle    | Node follows the pointer (transform)                                                                      |                                             | Node                                                                  | pointer events; FLIP on release with WAAPI; emerald settle glow | settle 200 ms, `--ease-settle` | R3             |
| Open a page stub                                                    | `pageOpen`             | Rose quartz          | Stub grows from the node                                                                                  | Reverse                                     | Node → stub (name per node)                                           | `<ViewTransition>` share                                        | 280 ms                         | R2             |
| Choose a tool                                                       | `chipSelect`           | Amethyst             | As above, amethyst bloom                                                                                  |                                             |                                                                       | CSS                                                             | 220 ms                         | R1             |
| Settings open / close                                               | `sheetIn`, `sheetOut`  | ·                    | Backdrop fades; sheet slides up (narrow) or in (wide)                                                     | Reverse                                     |                                                                       | `<dialog>` + `@starting-style`                                  | 280 / 220 ms                   | R1             |
| Log entry                                                           | `logArrive`            | Garnet or aquamarine | 6 px rise + fade; actor chip already in its gem                                                           |                                             |                                                                       | `@starting-style`                                               | 180 ms                         | R1             |
| Agent `act`                                                         | `agentTouch`           | Aquamarine           | Wash + ring + one chip on the target                                                                      | Fade                                        |                                                                       | CSS on `data-agent-touch` + one burst                           | 160 / 600 / 160 ms             | R1             |
| Copy handoff                                                        | `copyAck`              | Pearl                | Label swaps with a 160 ms pearl-light flash                                                               |                                             |                                                                       | CSS                                                             | 160 ms                         | R1             |

Interrupt rules:

| Rule                                        | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1, CSS transitions                         | The browser retargets from the current value. No code                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| R2, view transitions                        | One in flight. A new START/STOP/RESET/`what` change while it runs is batched by React and animates from the current state to the latest ([React ViewTransition](https://react.dev/reference/react/ViewTransition)). Never call `flushSync` in a handler: it makes React skip the transition. After `finished`, move focus to the new stage heading (`tabindex="-1"`), as the [guide](https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API) and `same-document-transitions` require |
| R3, pointer-driven                          | `pointerdown` cancels any settle (`animation.cancel()`), commits the current transform, and the drag wins                                                                                                                                                                                                                                                                                                                                                                                          |
| R4, agent changes during a human transition | Applied to state immediately; the animation joins through R1/R2 batching. The touch mark waits for `finished` if a view transition is running                                                                                                                                                                                                                                                                                                                                                      |
| R5, gem bursts                              | Never block input; ignored if the same moment already fired this run                                                                                                                                                                                                                                                                                                                                                                                                                               |

## 2.2 Tools per job

| Job                                                         | Tool                                                                                                                            | Why (source)                                                                                                                                                                                                           |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hover, press, focus, selected, disabled                     | CSS transitions on `data-*` / `aria-*`, tokens as custom properties                                                             | ui-sdk exposes state as attributes; compositor-friendly `opacity` and `transform` ([motion guide](https://www.npmjs.com/package/modern-web-guidance))                                                                  |
| Gem blooms and washes                                       | CSS pseudo-elements, opacity and transform, colour from gem tokens                                                              | Same as above; no particle library                                                                                                                                                                                     |
| Enter and exit of gap cards, log rows, `later` panel, sheet | `@starting-style` + `transition-behavior: allow-discrete`; ui-sdk `data-starting-style` / `data-ending-style` for mounted parts | [Baseline since 2024-08-06](https://developer.mozilla.org/en-US/docs/Web/CSS/@starting-style). Firefox parses `allow-discrete` but does not transition `display`, so keep the visual exit state separate from `hidden` |
| Row collapse height                                         | `interpolate-size: allow-keywords` as a progressive enhancement                                                                 | Chrome and Edge 129+ only; others jump (guide `animate-to-intrinsic-sizes`)                                                                                                                                            |
| Stage, template and page-open changes                       | View Transitions via React 19.3 `<ViewTransition>`, group edge tinted with the named gem                                        | Stable in [React 19.3](https://react.dev/blog/2026/09/09/react-19-3); Baseline newly available since 2025-10-14 ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API))                          |
| Sideways question line                                      | `overflow-x: auto`, `scroll-snap-type`, edge fade by mask                                                                       | Baseline; guide `scrollability-affordance-hints` draws fades with a mask                                                                                                                                               |
| Settings sheet                                              | `<dialog>` (ui-sdk `dialog`) + `@starting-style`                                                                                | Guides `dialog`, `animate-to-from-top-layer`                                                                                                                                                                           |
| Frame content that depends on frame width                   | Container queries                                                                                                               | Guide `responsive-design`                                                                                                                                                                                              |
| Edit move                                                   | Pointer events, transform only, FLIP on release (WAAPI), emerald settle glow                                                    | No layout thrash: batch reads, then writes (`performance` guide)                                                                                                                                                       |
| Drag settle, chip pill                                      | `linear()` easing                                                                                                               | Spring-shaped, no library                                                                                                                                                                                              |
| Gem bursts                                                  | WAAPI helper (≈25 lines)                                                                                                        | See 1.7                                                                                                                                                                                                                |
| A JS spring library                                         | None in the baseline                                                                                                            | Only if a frame trace shows `linear()` is not enough. Motion's `useAnimate` mini is 3.3 kB and WAAPI-only ([bundle guide](https://motion.dev/docs/react-reduce-bundle-size))                                           |

### Motion for React against the platform

Scores 1 to 5, 5 best. Platform = CSS + React 19.3 `<ViewTransition>` + WAAPI. Motion = `m` + `LazyMotion` + `domMax` (layout and drag).

| Criterion            | Platform                                                                                                                                                            | Motion for React                                                                                     | Evidence                                                                                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bundle size          | 5 (0 kB)                                                                                                                                                            | 2 (about 5 kB first paint plus 38 kB for `domMax`; the `motion` component alone is 43 kB)            | [Motion bundle guide](https://motion.dev/docs/react-reduce-bundle-size); main chunk is already 626 kB                                              |
| Interruptibility     | 3 (CSS retargets; view transitions run one at a time and queued updates batch)                                                                                      | 5 (layout animations are interruptible and do not block pointer events, per Motion's own comparison) | [React](https://react.dev/reference/react/ViewTransition), [Motion layout docs](https://motion.dev/docs/react-layout-animations) (a vendor source) |
| Reduced motion       | 4 (media query per effect, plus view-transition pseudo-elements)                                                                                                    | 5 (`MotionConfig reducedMotion="user"` removes transform and layout, keeps opacity and colour)       | [Motion accessibility](https://motion.dev/docs/react-accessibility)                                                                                |
| SSR and first paint  | 5 (ui-sdk attributes and CSS variables are in the server HTML, so states paint before hydration)                                                                    | 4 (works; initial styles inline, layout motion is client-side)                                       | [Style a Component](https://ui-sdk.dev/docs/core/kernel/style-a-component)                                                                         |
| Agent-driven changes | 4 (state attributes animate whatever the source; view transitions only animate updates inside `startTransition`, so one `commit()` helper wraps every state setter) | 4 (any render animates)                                                                              | [React](https://react.dev/blog/2026/09/09/react-19-3), [Observe Changes](https://ui-sdk.dev/docs/agents/connect-an-agent/observe-changes)          |
| Total                | **21**                                                                                                                                                              | **20**                                                                                               |                                                                                                                                                    |

**Recommendation: platform CSS plus React 19.3 `<ViewTransition>` plus a small WAAPI helper, with no animation library in v0.** The margin is small. It is decided by bundle weight, by matching how ui-sdk already exposes state (attributes and CSS), and by keeping the weak spot (one view transition at a time) to two families of change, stage and template, at 380 / 280 ms. Revisit if the D3 frame traces show stutter on `previewMorph` or `editMove`; the first fallback is `useAnimate` mini (3.3 kB), not full Motion.

Prerequisite: bump `react` and `react-dom` from `^19.1.1` to 19.3 and re-run the ui-sdk beta.19 peer check; do it in the PR that adds `<ViewTransition>`. If ui-sdk does not accept 19.3, stop and report; do not patch around it.

## 2.3 Reactiveness

| Budget                                                | Value                                                          | How it is measured                                                                                                           |
| ----------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Visual acknowledgement of any input (press, key, tap) | ≤ 100 ms at 1× and at 6× CPU throttle                          | Playwright event timestamp to next frame. Stricter than the 200 ms "good" INP line ([web.dev](https://web.dev/articles/inp)) |
| Frame work during any transition                      | ≤ 16.7 ms per frame at 1×; no frame over 50 ms at 6×           | rAF deltas + trace, per transition                                                                                           |
| JavaScript tasks                                      | None over 50 ms; split and `scheduler.yield()` with a fallback | `performance` guide                                                                                                          |
| Layout                                                | No read/write interleaving in handlers                         | `performance` guide                                                                                                          |

| Pattern            | Rule                                                                                                                                                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Optimistic select  | The chip's `data-selected` is an urgent update and paints in the same frame (teal selected state plus the stage-gem bloom); template, gaps and preview follow inside `startTransition`                                             |
| Placeholder        | While a morph is pending longer than 100 ms, the frame shows its silhouette and rows pulse (opacity 0.7–1); the old content stays until the new tree is ready                                                                      |
| 6× throttle        | Every transition still ends in its final state and keeps the 100 ms acknowledgement; decoration (bursts, glow) is skipped first                                                                                                    |
| Agent-made changes | Agent pace ×1.25 (cap 320 ms) plus `agentTouch` in aquamarine. The bridge reports `source: "agent"` ([Observe Changes](https://ui-sdk.dev/docs/agents/connect-an-agent/observe-changes)); the log mark and the pacing both read it |

## 2.4 Reduced-motion mapping

Rule: when reduced motion is on, remove movement and keep the explanation of state. Keep the final state ([motion guide](https://www.npmjs.com/package/modern-web-guidance)); nothing flashes more than three times a second ([WCAG 2.3.1](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html)). Gem colour remains, as a wash or a static chip, so meaning is not lost.

| Name                                                               | Full motion                                       | Reduced                                                            |
| ------------------------------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------ |
| `chipHover`, `controlState`, `editSelect`                          | Colour, 1 px lift                                 | Colour only, 80 ms                                                 |
| `chipPress`                                                        | Scale 0.98                                        | None                                                               |
| `chipSelect`                                                       | Settle curve + gem bloom                          | Colour (teal selected + a static gem-light wash), 80 ms            |
| `stepSlide`                                                        | 24 px slide + fade + gem wash                     | Fade, 80 ms                                                        |
| `stageForward`, `stageDone`, `stageJump`, `stageReset`, `pageOpen` | 380 / 280 ms view transition with gem-tinted edge | Cross-fade 80 ms in the destination gem-light; group animation 0 s |
| `previewMorph`, `previewFirstLife`                                 | Layout morph + rose-quartz or citrine glow        | Cross-fade 80 ms in that gem-light                                 |
| `gapEnter`, `gapLeave`, `gapResolve`, `gapClear`, `logArrive`      | Rise, scale, collapse, peridot wash               | Fade 80 ms in peridot-light; collapse is instant                   |
| `sheetIn`, `sheetOut`                                              | Slide                                             | Fade 80 ms                                                         |
| `editMove`                                                         | Follows pointer, settle spring, emerald glow      | Follows pointer, no settle                                         |
| `agentTouch`                                                       | Aquamarine wash, ring, one chip over 600 ms       | Static aquamarine ring for 400 ms, no chip travel                  |
| Gem bursts                                                         | 3–5 faceted chips, 600 ms                         | One static chip in the moment's gem, 400 ms, then fade             |
| Loading pulse                                                      | Opacity pulse                                     | Static tint                                                        |
| Paused                                                             | Onyx wash settles                                 | Instant onyx-light                                                 |

```css
@media (prefers-reduced-motion: reduce) {
  ::view-transition-group(*) {
    animation-duration: 0s;
  }
  ::view-transition-old(*),
  ::view-transition-new(*) {
    animation-duration: var(--dur-reduce);
  }
  [data-slot] {
    transition-duration: var(--dur-reduce);
  }
}
```

Use `@media (prefers-reduced-motion: no-preference)` for effects that do not exist at all when reduced (chip travel, pulse), per the guide.

## 2.5 Verification

| Check                      | Tool                                                                                                                                                                                                              | Pass when                                                                                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transition matrix          | Playwright, Chromium: stage (5) × mode (2) × viewport (1280×800, 390×844); transitions START ×4, STOP ×4, RESET, TOGGLE_MODE, answer, `what` switch (6 templates), gap resolve ×3, edit move, Settings open/close | End state equals `snapshot()`; focus on the stage heading after a stage change; no overlap or clip at either viewport; correct transition name and gem applied |
| Frame budget in CI         | A `design-motion` job: rAF deltas and a trace per transition, at 1× and at 6× via CDP [`Emulation.setCPUThrottlingRate`](https://chromedevtools.github.io/devtools-protocol/tot/Emulation/)                       | Budgets in 2.3; rerun once on failure, fail on the second                                                                                                      |
| Animation property audit   | `document.getAnimations()` during each transition                                                                                                                                                                 | Only `transform`, `opacity`, colour (and `translate`, `scale`, `rotate`) animate; no `width`, `height`, `top`, `left`, `box-shadow`, `filter`                  |
| Reduced-motion screenshots | [`page.emulateMedia({ reducedMotion: "reduce" })`](https://playwright.dev/docs/api/class-page#page-emulate-media), per stage, wide and narrow                                                                     | No transform or layout animation; a burst shows one static faceted chip in the moment's gem; screenshots saved                                                 |
| Accessibility              | [`@axe-core/playwright`](https://playwright.dev/docs/accessibility-testing) with WCAG A and AA tags: asking empty and filled, Settings open, editing, done, both viewports                                        | No violations; contrast and 44 px targets checked by explicit tests; gem-light behind text still meets 4.5:1                                                   |
| Keyboard flow              | Playwright: arrows through a question, Home/End, Enter, step across questions, Esc closes Settings, focus ring visible                                                                                            | All pass                                                                                                                                                       |
| Narrow stepper             | Playwright touch: swipe next/prev, sideways scroll without wrap, sticky bar stays in view                                                                                                                         | Pass                                                                                                                                                           |
| Agent path                 | `act` through the bridge                                                                                                                                                                                          | Same motion as a click, slightly slower; aquamarine touch mark visible; log entry `AGENT` with an aquamarine chip                                              |
| Screenshots                | Wide and narrow per stage, plus empty, web app + users, game, and the gem swatch                                                                                                                                  | Saved to `docs/evidence/dNN/`                                                                                                                                  |
| Watchable recordings       | Playwright [`recordVideo`](https://playwright.dev/docs/videos) with action annotations, one short clip per stage (asking, editing, choosingTools, building, done), wide and narrow                                | `.webm` files in `docs/evidence/dNN/` and as CI artifacts, so a reviewer can watch each stage                                                                  |
| Glyph audit                | Visual check of delight frames                                                                                                                                                                                    | No 4-point star glyphs; chips are hexagonal and in the named gem                                                                                               |
| Design review              | Checklist in TASTE-SPEC: a design review may block a merge on any item                                                                                                                                            |                                                                                                                                                                |
