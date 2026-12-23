# 008 A2UI renderer and catalog version

- **Date:** 2026-12-17
- **Status:** Accepted
- **Records:** D20 and D27 from `docs/handoff/08-decisions.md`

## Decision

D20 is the in-repo renderer. `apps/web/src/features/runner/SurfaceView.tsx` draws an admitted A2UI surface with the Zod catalog in `packages/sdk/src/surfaces.ts`. shadcn classes style the controls, and the gem theme supplies the colour. The packages `a2ui-shadcn`, `@anycms/a2ui-react-shadcn`, and `@a2ui-sdk/react` are not dependencies and are not used.

D27 stays on option (a), catalog version 0.9.1. `packages/sdk/catalog.json` records `catalogVersion` `0.9.1` and is generated from `CATALOG` and the component schemas. A drift test fails if the file and the code disagree.

## Evidence

The catalog checks reject an unknown component and props that do not match (`packages/sdk/src/surfaces.test.ts`). Interactive parts declare a 44px target and a spoken label, including on the voice role. `supports` and `variantFor` pick the device role; a phone gets the compact variant. `apps/web/src/surface-view.test.tsx` draws `apps/web/src/features/runner/SurfaceView.tsx` with text, an approval, a diff, and the spoken Allow control, including the compact mobile variant. `apps/web/src/roles.test.tsx` draws a surface that arrived as an agent event: text, an approval, and Allow.

The [v0.9.1 basic catalog](https://a2ui.org/specification/v0.9.1-basic-catalog-implementation-guide/) lists Text, Image, Icon, Video, AudioPlayer, Row, Column, List, Card, Tabs, Divider, Modal, Button, TextField, CheckBox, ChoicePicker, Slider, and DateTimeInput, plus client functions such as `openUrl`. This catalog keeps Text, Button, Card, and Column from that set. Button here uses a label and a variant; the basic catalog uses a child component. The action shape `{ event: { name, context } }` is the v0.9.1 action. The extra components are Approval, ToolCall, Diff, Graph, Step, PlainDiff, Artifact, Schematic, Shot, and Region.

v1.0 replaces the surface messages with `createSurface`, `updateComponents`, `updateDataModel`, and `deleteSurface`. This repo still carries one `A2UI_SURFACE` envelope (`surfaceId`, `rootId`, `nodes`) on the AG-UI stream. The rendered surface in the panel tests is that envelope, not a v1.0 document. Option (b) would need a surface that only the v1.0 messages can draw. Nothing here needs that, so the recorded choice is (a).

## What stays closed

`boardMachine`, `Snapshot` v1, and the handoff bytes stay as they are. The runner does not store the board. A button that needs a person's yes uses the existing confirm path and is not applied first. `open_artifact` still opens the built page from the run view. `approve` still posts `/runner/answer`.
