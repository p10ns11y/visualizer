# Templates are a choice: the seven clear findings (P0-3 Step B)

Spec: `p0-3-spec.md` on the ops desk. Q1 to Q3 are not built here; the seams are.

| Finding | Fix | Test |
|---|---|---|
| Fake northwind content, Harbour, Oslo, names | Frames are structure only: navigation, one content region with an empty state, one action, plus a meter for SaaS and games | `templates.test.ts` scans every kind for fake text |
| "Inbox" title | Title is the What label plus Who, such as "Web app for users" | `templates.test.ts`, `build-plate.test.ts` |
| Sample rows counted as parts | No sample rows exist; Building lists 3 parts for a web app, not 7 | `critical-flow.dom.test.tsx` CF-03, `building-stage.spec.ts` |
| "Open" turns into a page | Only a content region can read as a page. Edit ignores open on actions and navigation, and `designForTemplate` drops any other page | `templates.test.ts`, `critical-flow.dom.test.tsx` (click on the action opens no page), `determinism.test.ts` |
| Dead onClick buttons | The frame renders navigation as a list and the action as static text; no button in the frame | `agent.dom.test.tsx` (no button in `[data-wire]`) |
| Raw webApp ids in the JSON | Part ids are readable and stable per kind: `nav`, `content`, `action`, `usage`, `field`, `scene` | `export.test.ts`, dogfood `handoff.json` |
| Answers ignored | Who sets the title and a Sign in item, Hold sets the region and the action, Reach set to An install switches web kinds to the phone frame | `templates.test.ts` |
| Web app silently applies a polished template | Every What starts from the minimal boilerplate, labelled "Boilerplate · Web app" above the frame | `critical-flow.dom.test.tsx` CF-02 |

## Seams for Q1 to Q3
- `templateIds` (only `boilerplate` today) and the `TemplateChoice` type (`{ id, use: "as-is" | "trim" }`).
- `templateFor(what, answers, choice)` is the one source of parts.
- `wireElements` marks which parts can be pages.
- A new What resets the design, because part ids are now shared across kinds.

## Goldens
- The core-path (`2cbd7dd0`), hard-problem (`6537d6f5`) and hard-problem-full (`bf056805`) digests are unchanged. Nothing was re-recorded.
- Reason: those fixtures carry answers, decisions and tools but no element ids, places or pages, so the id change never reaches their hashed bodies.
- The tests that did carry the old ids (`export.test.ts`, `determinism.test.ts`, `design.test.ts`, `build-plate.test.ts`) were updated to the readable ids.

## Checks
- Core 151 tests and web 122 tests pass.
- The full design suite (wide, narrow, clips, motion) passed 226, including the 7-size Done check.
- MBT, `verify:formal` and the liturgy check pass. `check.mjs` reports 0 violations.
- TTV, median of 3 runs: head 1863 ms against main 1869 ms, 10 clicks and 4 steps each.
- Shots: `before/` and `after/` at 1280, 390, 360 and 320 (Asking after Web app, all four answered, Editing, Building).
