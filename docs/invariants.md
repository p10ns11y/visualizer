# Visualizer invariants

Reviewable invariants and board state transitions for Liturgy Guard.
Each ID must appear in a passing test name in `tests/mbt/` or `tests/pbt/`,
and every state and event in `packages/sdk/src/machine.ts` / `board.graph.ts`
must be declared here (bidirectional drift check).

## Invariants

| ID      | Statement                                                                                                                                                                                                                                                                                                                    |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| INV-001 | An empty snapshot starts in `composing` / `idle`, phase `empty`, with no type.                                                                                                                                                                                                                                               |
| INV-002 | `REVIEW` is refused until a type is picked; after a pick it moves `composing` to `reviewing`.                                                                                                                                                                                                                                |
| INV-003 | `HANDOFF` is refused unless the flow is `reviewing`.                                                                                                                                                                                                                                                                         |
| INV-004 | `RESET` is refused unless the flow is `handedOff`; a taken reset returns to `composing` and keeps answers.                                                                                                                                                                                                                   |
| INV-005 | While `reviewing` or `handedOff`, `SET_TYPE` cannot clear the picked type.                                                                                                                                                                                                                                                   |
| INV-006 | `startPhase` is `empty`, `drafting`, `picked`, or `refining` from text, attachments, type, answers, and decisions.                                                                                                                                                                                                           |
| INV-007 | The `auth` gap opens only for `webApp` or `saas` when `hold` is `records`.                                                                                                                                                                                                                                                   |
| INV-008 | `validateSurface` rejects a malformed envelope, an unknown component, invalid props, and a missing root.                                                                                                                                                                                                                     |
| INV-009 | `parseOp` rejects an unknown name and input that fails the op schema.                                                                                                                                                                                                                                                        |
| INV-010 | `restoreSession` returns `undefined` for a non-object, a wrong version, or a broken flow value.                                                                                                                                                                                                                              |
| INV-011 | `checkRequest` allows loopback `GET` and rejects a foreign host, a cross-origin write, and a non-JSON write.                                                                                                                                                                                                                 |
| INV-012 | `progress.answered` is never greater than `progress.total`, and both stay non-negative.                                                                                                                                                                                                                                      |
| INV-013 | From `idle`, `ASK_HELP` enters `asking`; `DISMISS` returns to `idle`.                                                                                                                                                                                                                                                        |
| INV-014 | `admitJson` rejects non-JSON bytes and payloads over `ADMIT_BYTE_CAP`.                                                                                                                                                                                                                                                       |
| INV-015 | Start screen has no viewport-height cliff (`759px`/`640px`) hiding `Templates` or `Boilerplates` headings or mutating step structure across `1280×800` and `1280×720`.                                                                                                                                                       |
| INV-016 | `FeatureFloats` use `@container` width on `.studio-start` (never viewport `@media`), render in non-overlapping side rails when gutter width allows (`>= 1180px`), and hide cleanly when `ProjectsSidebar` opens or width narrows, with zero float-on-float collisions, zero center-column overlap, and zero bottom clipping. |
| INV-017 | `GemDust` watermarks stay strictly in quiet outer margins (never dead-center over headlines or bottom whitespace) and stop under `prefers-reduced-motion: reduce`.                                                                                                                                                           |
| INV-018 | Typing an idea on the start screen and picking a template or boilerplate preserves the user's non-empty prompt rather than silently overwriting it (`#119`).                                                                                                                                                                 |
| INV-019 | Surface 1 enforces one-viewport fit, zero horizontal overflow, `<= 1` visible primary CTA, `44×44 px` touch targets on `<= 599px` viewports, WCAG AA contrast in light and dark themes, and semantic tokens in `apps/web/src/index.css` only.                                                                                |

## State transitions

| ID     | From      | Event         | Guard           | To        |
| ------ | --------- | ------------- | --------------- | --------- |
| TR-001 | composing | SET_TYPE      | typePicked true | composing |
| TR-002 | composing | REVIEW        | typePicked      | reviewing |
| TR-003 | composing | REVIEW        | not typePicked  | composing |
| TR-004 | reviewing | EDIT          | none            | composing |
| TR-005 | reviewing | HANDOFF       | none            | handedOff |
| TR-006 | handedOff | EDIT          | none            | composing |
| TR-007 | handedOff | RESET         | none            | composing |
| TR-008 | idle      | ASK_HELP      | none            | asking    |
| TR-009 | asking    | OPTIONS       | none            | options   |
| TR-010 | asking    | DISMISS       | none            | idle      |
| TR-011 | options   | DECIDE        | none            | idle      |
| TR-012 | options   | ADD_TO_CANVAS | none            | idle      |
| TR-013 | options   | DISMISS       | none            | idle      |
