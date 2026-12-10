# Visualizer design and flow build plan

> Rebuild: [docs/handoff/06-design-system.md](../handoff/06-design-system.md) is the current reference. Where this file disagrees with it or with `tokens.ts`, those win.

For the implementer. Implements [TASTE-SPEC.md](TASTE-SPEC.md) and [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md) in three reviewable PRs (D1–D3) on top of main `a86b576` (v0 asking, edit and tools, handoff, and liturgy already merged). A design review covers each PR. 28 Nov 2026 (Europe/Stockholm). This replaces the earlier eight-PR split.

## Direction in four lines

| Topic | Decision |
|-------|----------|
| Look | Light paper palette, tint as the signature, teal for Start and selected only, twelve named gems for meaning. Tokens: [DESIGN-SYSTEM §1.2–1.3](DESIGN-SYSTEM.md#12-colour) |
| Flow | A pure `transitionFor(prev, next)` maps every machine and answer change to a named transition and a gem. [Choreography](DESIGN-SYSTEM.md#21-choreography-driven-from-machine-state) |
| Tools | Platform CSS on `data-*` states (including gem blooms and washes), React 19.3 `<ViewTransition>` for stage and template changes, WAAPI for edit moves and gem bursts. No animation library in v0. [Scorecard](DESIGN-SYSTEM.md#motion-for-react-against-the-platform) |
| Proof | Playwright transition matrix, frame budget at 1× and 6× throttle, reduced-motion screenshots, one watchable clip per stage. [Verification](DESIGN-SYSTEM.md#25-verification) |

```mermaid
flowchart LR
  D1[D1 tokens, gems, fonts, primitives] --> D2[D2 narrow stepper + verification]
  D2 --> D3[D3 motion, gem micro-interactions, agent pacing]
```

## PR breakdown

| PR | Title | Depends on | Size |
|----|-------|-----------|------|
| D1 | Tokens, gem palette, fonts and primitives, with realistic template data | main | L |
| D2 | Narrow stepper layout plus the verification harness | D1 | M |
| D3 | Motion system: CSS, View Transitions, gem micro-interactions and agent pacing | D2 | L |

Each PR ships before and after screenshots, wide 1280×800 and narrow 390×844. Do not start D1 until a design review confirms main `a86b576` is the base.

## D1. Tokens, gems, fonts, primitives and data

Static look only. No motion yet, other than native focus rings.

### Head

- Add `packages/core/src/view/tokens.ts` (typed colour, the twelve gems with mid/light/glow, type, space, radius, elevation, motion and burst values, SI units) and `apps/web/src/tokens.css` with the same names ([§1.1](DESIGN-SYSTEM.md#11-where-tokens-live)). One unit test fails if the two name sets differ.
- Contrast tests from the token values: the paper/teal ratios in [§1.2](DESIGN-SYSTEM.md#12-colour) and the gem ratios in [§1.3](DESIGN-SYSTEM.md#13-gem-palette).
- Self-host Newsreader, Inter and JetBrains Mono (`@fontsource`, OFL-1.1), Latin only, `font-display: swap`, preload two files.
- Restyle the existing shell: paper page, card rail and frame, tint chips, teal Start, 1 px warm borders, soft shadow, focus rings, 44 px narrow targets, control bar and log strip. Stage-mark pip in the gem the build mapped to the current state. Log marks are 8 px faceted chips in garnet (YOU) or aquamarine (AGENT). Gap cards use a peridot border. No bursts and no glows yet.
- Add `apps/web/src/ui/*` for the primitives in [§1.8](DESIGN-SYSTEM.md#18-primitives-on-ui-sdkreact): QuestionChip, PreviewFrame, GapCard, ControlBar, LogStrip, SettingsSheet, plus empty stubs for QuestionStepper, AgentTouchIndicator and GemLayer. `data-slot` plus state attributes; no state in class names.
- QuestionChip: start from `@ui-sdk/react` `radio`. **Verify in the PR** that Enter and Space select; if not, compose `createRovingFocus` + `createSelection` in one `definePrimitive`. Arrows, Home, End with tests.
- Rewire `ask-view.tsx`, `App.tsx`, `view.tsx`, `settings-dialog.tsx`. Keep the WebMCP `allow` list valid.
- Enrich `packages/core/src/ask/templates.ts` so every `what` has realistic frame content, still data.

### Tail

- Typecheck, test, critical-flows, mbt, formal, build green. Report the main chunk (626 kB at base) and the font weight (about 160 kB).
- Screenshots, wide and narrow, before (main) and after: empty asking, web app + users, game, Settings at 390 px, a focused chip, and the gem swatch (the twelve token colours).
- Design review: TASTE-SPEC checks on colour, type, one focal point, gem meaning marks at rest (pip, log, gap border). Rollback: revert the squash commit.

## D2. Narrow stepper and verification harness

### Head

- `QuestionStepper`: one question per step, label and chips on one line, sideways scroll with `scroll-snap`, edge fade by mask, no wrapping.
- Preview frame directly under the control row; gap cards as a horizontal row; log one line.
- Sticky Prev/Next bar: 44 px targets, `n/N` and pips, arrow keys, swipe. Wide layout unchanged. Match the narrow asking layout: one question at a time.
- Add Playwright (Chromium) with the matrix in [§2.5](DESIGN-SYSTEM.md#25-verification): stage × mode × viewport, reduced-motion screenshots via `emulateMedia`, `@axe-core/playwright`, keyboard and touch flows.
- Frame timing hooks: rAF deltas plus a trace, CPU throttle through CDP `Emulation.setCPUThrottlingRate`, a `design-motion` CI job (rerun once, fail on the second). The job records a no-motion baseline in this PR; D3 may not worsen it.
- `recordVideo` per stage, saved to `prNN/video/` and as CI artifacts.
- Repo today has vitest and jsdom only, so this PR also adds the browser install step to CI and keeps the existing local checks as they are.

### Tail

- Keyboard and touch tests green. Screenshots, wide and narrow, before and after, at 390×844 for every question step and the wide layout (wide should stay the same as D1).
- Design review: no wrapped chips, sticky bar never covers content. Report CI time added.

## D3. Motion, gem micro-interactions and agent pacing

The whole motion system in one PR: CSS micro-interactions, View Transitions, gem blooms, washes, bursts, agent pacing, and empty/loading/error polish.

### Head

- `packages/core/src/view/transition-for.ts`: pure `transitionFor(prev, next)` returns `{ name, direction, gem }`. Unit test over every `flowStateIds` pair; the MBT run checks it never returns a name for an illegal pair.
- Apply every CSS-only row of [§2.1](DESIGN-SYSTEM.md#21-choreography-driven-from-machine-state): chip select with `--ease-settle` and a stage-gem bloom, press and hover, `stepSlide`, peridot gap enter/resolve/leave/clear, `logArrive`, `controlState` (onyx when paused), `modeToggle`, sheet with `@starting-style`.
- `editMove`: transform while dragging, FLIP on release with WAAPI, `pointerdown` cancels a running settle (R3), emerald settle glow. `editSelect` on `data-selected`.
- Optimistic select: selection paints urgently; template, gaps and preview inside `startTransition`; placeholder only if a morph runs longer than 100 ms.
- Bump `react` and `react-dom` from `^19.1.1` to 19.3; re-run the ui-sdk `0.1.0-beta.19` peer and type checks. If ui-sdk does not accept 19.3, stop and report; do not patch around it.
- `<ViewTransition>` for `stageForward`, `stageDone`, `stageJump`, `stageReset`, `previewMorph`, `pageOpen`. Shared names: title, control bar, frame, log strip, and one name per node for page open. Class props carry the direction and the gem (tinted group edge).
- One `commit()` helper wraps every state setter in `startTransition` so human and agent changes behave the same. No `flushSync` in handlers (lint rule). After a stage change, focus moves to the new stage heading (R2).
- `GemLayer`, the hexagonal chip, the WAAPI `burst` helper and per-gem glow ([§1.7](DESIGN-SYSTEM.md#17-gem-motion-sprites-glows-blooms)) for `previewFirstLife` (citrine), `gapClear` (peridot), done (pearl) and the agent chip (aquamarine). Once per moment per run, cleared on RESET.
- Tighten `snapshot` and `query` to the named stable shape in TASTE-SPEC (exact keys, tested). Include `step`, `stage`, `mode`, open gaps, `lastChange.source`.
- Stamp `actor: "human" | "agent"` from the change `source`. `AgentTouchIndicator`: aquamarine wash, ring and one 10 px chip from `data-agent-touch`, 600 ms hold, agent pace ×1.25 (cap 320 ms), only after an allowed `act`. Animation for an agent `act` is the same transition as a click, slightly slower.
- Empty, loading and error states (error wash uses ruby-light). Fill spacing and type drift against the token scale.
- Reduced-motion block from [§2.4](DESIGN-SYSTEM.md#24-reduced-motion-mapping).

### Tail

- Animation-property audit (only `transform`, `opacity`, colour) and the frame budget pass at 1× and 6×. Acknowledgement ≤ 100 ms. If `previewMorph` or `editMove` stutters, record it; the first fallback is Motion's `useAnimate` mini (3.3 kB, WAAPI only), not the full library.
- Matrix and clips for all stage changes; focus test on the heading; glyph audit (no star glyphs).
- Burst never appears at rest or on ordinary clicks (test: no `gem-layer` children after a plain chip select). Agent tests: payload keys, actor marks, `data-agent-touch` present, aquamarine chip visible.
- Screenshots, wide and narrow, before and after, plus reduced-motion frames and a still at the last-gap flourish.
- Full TASTE-SPEC acceptance list; a design review may block on any miss. Then the existing next Head step (export hardening, README with hero screenshot) can follow.
- Rollback: revert; D1 and D2 stand alone. Bundle change for the helper should be negligible; report the React 19.3 delta.

## Verification, every design PR

| Check | From | Blocks a merge if |
|-------|------|-------------------|
| Wide and narrow before/after screenshots per touched stage | D1 | Overlap, dead band, missing frame content, dark shell, or a second accent that is not a named gem |
| Keyboard-flow tests | D1 | Arrows, Enter, Esc or the focus ring missing |
| axe, A and AA | D2 | Any violation |
| Reduced-motion screenshots | D2 (baseline), D3 (motion off) | Transform or layout still runs under reduced motion |
| Frame budget at 1× and 6× | D3 | Over budget without a recorded reason |
| Stage clips | D3 | Missing for a touched stage |
| TASTE-SPEC acceptance list | design review | Any numbered check that applies |
| `scan-diff` with `STRICT_WORDING=1`, SI units | Every PR | As in the existing review liturgy |
| Install, typecheck, test, critical-flows, mbt, formal, build | Every PR | Any red check |

## File ownership after D3

```text
packages/core/src/view/tokens.ts          typed tokens, including twelve gems
packages/core/src/view/transition-for.ts  state change -> named transition + gem
packages/core/src/ask/templates.ts        realistic frame data
apps/web/src/tokens.css                   CSS custom properties
apps/web/src/motion/burst.ts              hexagonal chip helper (WAAPI)
apps/web/src/motion/commit.ts             startTransition wrapper
apps/web/src/ui/question-chip.tsx
apps/web/src/ui/question-stepper.tsx
apps/web/src/ui/preview-frame.tsx
apps/web/src/ui/gap-card.tsx
apps/web/src/ui/control-bar.tsx
apps/web/src/ui/log-strip.tsx
apps/web/src/ui/settings-sheet.tsx
apps/web/src/ui/agent-touch-indicator.tsx
apps/web/src/ui/gem-layer.tsx
tests/design/*                            Playwright matrix, frame timing, clips
```

## If Motion for React is wanted later

Only on a measured need from D3 traces. Order of escalation: `useAnimate` mini (3.3 kB), then `m` + `LazyMotion` + `domMax` (about 38 kB lazy). Facts and links: [DESIGN-SYSTEM §2.2](DESIGN-SYSTEM.md#motion-for-react-against-the-platform).
