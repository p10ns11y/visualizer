# 3. Feature specs

```mermaid
flowchart TB
  F1["F1 Start board"] --> F2["F2 Sheets and tabs"]
  F2 --> F3["F3 Canvas tools"]
  F1 --> F4["F4 Sidebar"]
  F4 --> F5["F5 Questions and decision cards"]
  F3 --> F6["F6 Handoff"]
  F5 --> F6
  F6 --> F7["F7 Session"]
  F6 --> F8["F8 Agent surfaces"]
  F8 --> F9["F9 Connections live status"]
  F10["F10 Theme"] -.-> F1
```

## F1 Start board

- Canvas first. The board is nearly empty: starter app-type cards on top, one multimodal input docked at the bottom, one quiet Settings icon button at the top right.
- Six cards in this order, one radio group: Website, Web app, SaaS, Game, Three.js, Mobile. A "Web" group label sits over the first three. iOS and Android fold into Mobile. There is no Animation card.
- The input takes typed, pasted and dictated text and file attachments. Files keep metadata only (name, type, size): at most 10, accepted `text/*`, `image/*`, `audio/*`, `.pdf`, `.md`, `.json`. Bytes never leave the browser; after a reload each file reads "lost". Dictate shows only where the browser has speech recognition and enters final results only.
- Free text never picks a type. A person or an agent picks.
- Board chrome (stage line, log, controls) stays hidden until a type is picked, then fades in over 240 ms, opacity only.

## F2 Sheets and tabs

- The canvas has sheets, shown as quiet pill tabs in a corner: **App**, **System**, **Connections**, **+**.
- **+** adds a freehand or context sheet. A sheet has an id, a kind (`app`, `system`, `connections`, `freehand`), a title and its items.
- Switching a sheet changes no flow state and writes no log line.

## F3 Canvas tools

- Freehand pen strokes, shapes for sketches, arrows that connect items, sticky notes and text, alongside each other on any sheet.
- Select, move and delete with the pointer and with the keyboard. Every item has a keyboard path.
- Mobile scope (D28): on a phone the user can review the canvas, approve, and make small tweaks, including the Annotate-style tweak loop after the first build. Building on the full canvas, multi-select and fine edits are desktop-only in v1.
- The App sheet starts from the picked type's wireframe template; the System sheet from an empty services, storage and deployment frame.
- Engine: Excalidraw, the canvas engine fixed in `docs/design/TOKEN-LAYER-PLAN.md` §2.11 (not on main yet). It always runs `theme="light"` and takes exact colours from `themes.light` or `themes.dark`. Strokes are stored as data, so they round-trip through the session and the handoff.

## F4 Sidebar

- Closed on first paint, so the screen is all canvas. Opens when a type is picked (D22), from its toggle, or when an item is focused; Escape closes it and returns focus to the toggle. At 720 px and below it is a bottom sheet.
- Holds the focused question, hints and tweaks in free text.
- Desktop layout (D29): the default split is canvas about 62% and sidebar about 38%. The sidebar has a minimum width of about 320 px and a maximum width on wide screens, and both panes can be resized. On a phone the user can answer the questions in the bottom sheet (D28).
- Folded entries **SDK**, **MCP** and **ACP** at the bottom show how to connect each one: the command to run, the local address, and a Start button when the app is served by the local `visualizer` process.

## F5 Questions and decision cards

- Questions follow the pick one at a time: who, hold, reach. Each has preset choices plus "In my words".
- Gap rules turn the answers and the sheets into gap cards. A card is Open until Decided; a settled card stays and reads Settled.
- A decision is a record `{card, choice, note, by, seq}`, one per card. An agent pick reads "Agent suggested this." and stays out of the handoff until a person presses Confirm. An agent cannot change a human pick.

## F6 Handoff

- Done shows one JSON: `model`, `answers`, `words`, `decisions`, `open`, `design`, `template`, `tools`, and `sheets`.
- `model` is `"unset"` until a model id is named. `words`, `decisions` and `sheets` are omitted when empty, so a default path stays byte-identical. `sheets` is new (RB): items in stable order, coordinates rounded to whole pixels.
- Copy and Download come first; "Download skeleton" gives one HTML file built from the same data, byte for byte the same every time. When a System spec is present, Download Mermaid writes `system.mmd`, and the handoff JSON includes `systemMermaid`.
- Export makes no model call and no network call.

## F7 Session

- Saved under the versioned `sessionStorage` key `visualizer:state:v1`. A reload in the same tab restores everything; a corrupt, unknown or unsupported payload is removed and the board starts empty. If disk or the stored project is newer than this tab's revision, the newer copy wins and the stale tab does not write over it.
- Clear session appears only at Done. It resets in place, moves focus to Undo, and a polite status offers Undo for nine seconds.

## F8 Agent surfaces

- **WebMCP** in the browser: `snapshot`, `act` and `query`. `act` accepts component actions only (`press`, `select`, `setValue`, `toggle`, `setOpen` and the rest of the UI SDK list) and refuses read-only marks.
- **MCP** for outside harnesses: the same operations as the SDK, over stdio.
- **ACP** to start the person's own harness (Grok, Claude, Gemini or any harness that speaks ACP), local or anywhere the machine can reach. In the app, the person can ask that harness for help on a decision; its answer lands as an agent suggestion that needs Confirm.
- **A2UI surfaces over AG-UI**: agents describe surfaces from the catalog; they render in the sidebar or canvas and act only through SDK operations. A2UI/AG-UI is core.
- **`-p` prompt mode**: one-shot from a prompt or a reference file, prints the handoff JSON and exits. With open gaps it exits 2 and prints them (RB).

## F9 Connections live status

- The Connections sheet shows how the System sheet's parts link.
- An SI bot started over ACP reads the System sheet and reports live status per node through the person's own connectors (for example a Vercel deployment state). v1 supports Vercel only. The Visualizer stores no provider key; status is read-only (RB).

## F10 Theme

- Light and dark from the same tokens (see [6. Design system](06-design-system.md)). System preference by default; a switch in Settings forces light or dark.

## Parked, not in this build

- Advanced mode: structured prompt fragments linked to cards, and a live in-browser render.
- A "Structure it" model call on the input.
- The hosted tier, Docker image and Python SDK.

Next: [4. Sheets](04-sheets.md).
