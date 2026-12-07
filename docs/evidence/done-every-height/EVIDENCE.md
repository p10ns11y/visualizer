# Done layout at every height, and the session in the machine

## Commit 1: answers, decisions, design, tools and model live in the session machine

- `sessionMachine` shares the stage and mode states with `flowMachine`. `flowMachine` stays the formal artifact, so MBT, `verify:formal` and the liturgy check run on it unchanged.
- Context events (ANSWER, WORDS, DECIDE, NOTE, CONFIRM, DESIGN, TOOLS, MODEL, CLEAR, RESTORE) are typed in the machine's event union and are never logged. Logged flow events still go through `applyFlowEvent`.
- `App.tsx` changes the session only through `apply(event)`. `session-state.test.ts` fails if a per-field `useState`, a setter, `useReducer` or a `*Ref` copy of that domain returns.
- The one `useState<SessionState>` is a read-only render mirror, written only from `commit()`. It is not owned state: it exists so view transitions and `startMorph` still wrap the update. The machine is the only writer.
- Goldens `2cbd7dd0`, `6537d6f5` and `bf056805` are unchanged (`test:handoff`, `session.test.ts`, `words.test.ts`). Session stays at v1. `@xstate/react` is not added.

## Commit 2: Done fits every height

- `.handoff pre` caps against `100svh` at 721px and up: `clamp(9rem, 100svh - 32rem - reserve, 18rem)`. `reserve` is 0 with no cards, 3.3rem with open cards, 9.5rem once a card is settled. A short export keeps the full 18rem when no card is open.
- A settled card is one compact full-width row: kicker and title, then question and radios inline.
- Spec `tests/design/done-every-height.spec.ts` runs at 1280x800, 1024x768, 721x768, 1440x900, 390x844, 360x740 and 320x640, with cards open and after Decided. It fails if any open-card title, Decided button, choice radio or card sits under the log, below the `.handoff` clip, or past the viewport.
- Narrow reading: phones scroll by design and Copy comes first. At 720px and below, "past the viewport" means still past it after `scrollIntoView`, and it must still be hit-testable. The page itself never scrolls sideways.
- On main, the same check fails at 1280x800 (after Decided), 1024x768 and 721x768. Shots: `before/` and `after/`, named `open-` and `decided-` plus the size.
- Axe: no violations at any size, open or decided. Text-fit: no clipped controls. Overlap: none.
- Full design suite (wide, narrow, clips, motion): 226 passed. The narrow "settings open and close" test passed on three isolated runs and in the full run. Its one earlier failure was a page that never rendered while another job loaded the box.
- TTV against main: 1899 to 2040 ms on this build, 1915 to 2011 ms on main, 10 clicks, 4 steps, budget 2821 ms.
- Known limit: with two or more cards settled, the cards scroll inside the Done frame instead of shrinking the export further.
