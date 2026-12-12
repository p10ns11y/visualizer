# Agents

## ui-sdk

Before using ui-sdk, follow the ui-sdk skill if it's installed, and read
`node_modules/@ui-sdk/react/docs/llms.txt`.

To build a new component, also search `node_modules/@ui-sdk/react/docs/core.md`
by heading, and read `rendering.md` next to it.

In `apps/web`, ui-sdk parts own behaviour and shadcn classes style them. Colours
come from the gem theme, mapped onto shadcn variable names in `apps/web/src/index.css`.

Excalidraw renders its dialogs outside `.canvas-host`, so theme them through
`.excalidraw.excalidraw-modal-container` as well. jsdom has no layout: the
ui-sdk caret menus need the range stub in `apps/web/src/test-setup.ts`, and
their popups are queried with `{ hidden: true }`.

## Checks

Run `pnpm check` (typecheck, Biome, tests) and `pnpm docs:mermaid` before a PR.
In mermaid state diagrams, `note` is a keyword; don't name a state `note`.
