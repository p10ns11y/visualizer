# Web

Read `../../DESIGN.md` before adding or editing any screen.

## Installed primitives

`@/components/ui/`

- `alert`
- `badge`
- `button`
- `button-group`
- `card`
- `collapsible`
- `dialog`
- `dropdown-menu`
- `empty`
- `field`
- `input`
- `popover`
- `scroll-area`
- `select`
- `separator`
- `sheet`
- `skeleton`
- `tabs`
- `textarea`
- `toggle`
- `toggle-group`
- `tooltip`

`@/components/layout/`

- `ViewShell`
- `ToolbarRow`
- `FilterBar`
- `SectionHeader`
- `Stack`
- `Inline`

`@/components/`

- `ChoiceGroup` and `ChoiceItem` in `choice.tsx`
- `Segmented` in `segmented.tsx`

Reuse an installed primitive before writing custom JSX or Tailwind. If a standard control is missing, install it from `ui-sdk-nova` with `pnpm dlx shadcn@latest add <name>` inside `apps/web`. Never hand-roll a Tailwind replica or pull a non-`ui-sdk` Radix copy.

Before opening a PR, run `pnpm check:ui` and inspect fresh light and dark screenshots at 1280 and 320 px against the checklist in `DESIGN.md`.
