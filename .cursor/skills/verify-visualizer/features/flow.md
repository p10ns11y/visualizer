# Flow screen

The page is one screen. Asking fills the height: questions on the left, a preview that grows on the right, and a short event log. A 390×844 window shows the frame, then one question, then the gap row. The frame takes the leftover height. Prev, the step count, and Next sit in a bottom row under the log, and the question stays above that row. Editing and choosing tools use that same narrow column: the mockup scales into the leftover height, one question shows, and the move hint and the tool controls stay on the screen. Editing moves that preview and opens a page in the app. The move hint and the tool picker sit under the questions. Choosing tools records a preset and can be left with Start. Building lists the parts of the current design on the grid, including a moved place, an opened page, and a chosen tool. Pause keeps those parts. There is no separate Build control. Done shows the export: one JSON to copy or download. The model field is `"unset"` until a model id is chosen. A tall export scrolls inside that block, and a shadow shows while more JSON sits past the lower edge. The page does not scroll. The log starts empty. On a wide window the newest line sits fully inside the strip, including after the width changes. The stage line is the one place the stage is written, and it shows ASKING · SIMPLE. A gem pip sits beside the title. Settings holds the mode toggle and sits along the bottom on a narrow screen. Reload keeps the current work. Clear session on the control bar clears it and returns to the start screen. Advanced mode adds one later control. The control reads later, and opening it shows the picked tools and whether a model id is set. Wire-board labels stay on one line, and the full text stays visible. A pressed tool chip uses the same selected state as a question chip.

## Sub-features

- `open` shows the start screen: the heading `What do you want to make?`, `data-screen="flow"`, view `asking`, mode `simple`, six type cards and one Settings button. The stage line, control bar, preview and log are absent until a type is picked.
- `still` confirms the document and the screen do not overflow the viewport.
- `steps` on a 390 px window shows one question. Next and Prev change the step. The bottom row stays under the log.
- `drive` chooses SaaS and Users, then presses Start, Pause, Settings, Advanced, Close, and Stop. The preview and the gap cards change before Start, and each choice adds an answer line. Start reaches editing, where the wireframe can be moved. The stage and the view reach `done`, the mode is `advanced`, the later panel is present, the export shows `"model": "unset"` with Copy and Download, and the log has the two answer lines plus START, PAUSE, TOGGLE_MODE, and STOP. Reset then returns to asking and live, keeps advanced, and clears the model id.

## How to get to it (user POV)

- From the repo root, run `pnpm --filter @visualizer/web build`, then `pnpm --filter @visualizer/web exec vite preview --host 127.0.0.1 --port 4183 --strictPort`.
- Open `http://127.0.0.1:4183/`.
- On open the heading reads `What do you want to make?` and no stage line, control bar or log shows. After a pick the heading reads Visualizer, the stage line shows ASKING · SIMPLE, the view asks `What are you making?`, and the event log has the answer line.
- Choose SaaS, then Users. The preview reads Workspace and the cards include Auth and Hosting. The log shows `answered saas` and `answered users`.
- Decided on Hosting leaves that card. It reads Settled, without the open reason, and the wash ends on the settled surface.
- Start moves the stage and the view to editing, and the wireframe can be moved. Another Start reaches choosing tools, which can be left with no pick and still reaches building. Building shows the parts already on the design. One more Start reaches done, where Copy and Download hand off the JSON. A tall export scrolls inside the block. Pause holds the current stage. Settings opens the mode toggle. Advanced toggles the mode and shows the later control. Opening that control lists the picked tools and the model id. Stop reaches done. On a wide window the newest log line sits fully inside the strip, including after the width changes. Reset returns to asking, keeps the mode, and clears the design, the tool picks, and the model id. The answers stay. Reload keeps the current work. Clear session clears the saved work and returns to the start screen. The asking stage shows no building or done paper.

## Driving it with verify-visualizer

- **Launch.** `node scripts/verify-visualizer.mjs launch`. Ready means the heading is Visualizer, `data-screen` is `flow`, `data-stage` is `asking`, `data-view` is `asking`, and `data-scroll` is `false`.
- **Drive.** `node scripts/verify-visualizer.mjs drive flow`.
- **Proof.** `/opt/cursor/artifacts/verify-visualizer/flow.txt` and `flow.png`.

## Gotchas

- A second preview on port `4183` makes launch refuse. Run cleanup first.
- `pnpm test:mbt` does not open this page.
- An ignored click, such as Start after done, does not add a log line.
- This drive uses a 1280×800 window, so every question stays in the rail. The one-question row is the 390 px window.
