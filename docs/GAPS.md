# Gaps

The handoff pack does not name every string, rule, or limit. Each item below is either a default this build uses, which you can overturn, or something left unbuilt.

## Fixed while building

| Gap | Default used |
| --- | --- |
| Question wording and presets | Who is it for? Users, A team, Just me, The public. What will it hold? Nothing yet, Files, Records. How will people reach it? A page, An install. “In my words” is a note. A note with no preset stores the choice `words`. An empty note does not answer the question. |
| Which gaps exist | A web app or SaaS that holds records opens one card: “Do people need an account?” Email, No account, Later. Changing the type clears that decision. `decide("auth", …)` is accepted even when the card is not open. |
| What the count is counting | Four slots: the type, who, hold, and reach. Each open rule adds one to the total. A picked type and an answer for who, before a gap exists, is “2 of 4 answered”. |
| Prompt length | 4,000 characters. |
| Sidebar width | About 38% of the window, at least 320px and at most 440px. On a narrow screen the questions sit in the column above the text field, and they scroll inside that panel. On a wide screen the actions stay pinned at the bottom of the sidebar. |
| Dock placeholder | On the opening screen the field is “Describe the idea”, with “What are you making?”. On the board it is “Tell the board”, with “Write a note, or type / for commands”. |
| Board box | A typed command and a space turn into a pill; `/` lists the commands for this stage. Clicking a pill opens a small menu: what it does, other commands to switch to, and Back to plain text (Backspace does the same from the keyboard). Anything that is not a command is a note on the current sheet, unless it says “on System”, “to the Connections sheet” and the like: that phrase is highlighted, sends the note there, and is dropped from the note. The line under the box always says where Enter will put it. Chips above the box do the same by tap. Spoken words follow the same rule. |
| Projects | Back keeps the board as a project in this browser (40 at most). The start screen lists them as In progress and Done. Remove asks twice. The list hides to a narrow rail, and remembers that. |
| Continue | A prompt that is one of the six examples opens that example. Any other prompt keeps its words, picks no type, and moves focus to the type cards, best match first; the person picks (AC-02). Shift+Enter adds a line. |
| Board plus | On both screens the plus offers Upload files and Camera. |
| Cards after a pick | They stay, in the same two groups, and compact into a row so the canvas has room. |
| Runnable templates | The gallery shows two templates, Website and Web app. Website opens Studio page: a header, a hero, and three sections, for the public, holding nothing, reached as a page. Web app opens Tool: a navigation column and the work, for users, holding files, reached as a page. Board, Code, and Preview read those same frames. |
| Boilerplates | Two system designs. Static host is Studio pages, a Photo bucket, and a Visit form, for the public, holding nothing, reached as a page. Records service is a Records API, a Record store, and Sessions, for a team, holding records, signed in by email. Opening one draws those names on the App, System, and Connections sheets. |
| Worked examples | The chips under the prompt open a full example, not a blank type. Kiln & Co. is the website, Monthbook the web app, Deskline the SaaS, Rooftop the game, Turntable the Three.js scene, and Pocket the mobile screen. Each one fills the prompt, the answers, the canvas, and the system. Once it is settled, those answers stay on screen as choices, so the audience, what it holds, how people reach it, and the account can be changed. The sentence under “In my words” can be rewritten. |
| Empty first paint | No wordmark. The product name is the document title. |
| Canvas tools | Excalidraw’s own pen, shapes, arrows, and text, plus Screen (a frame the handoff lists as a screen), Image, Diagram (Mermaid to shapes) and Laser. Pictures are sent to agents that accept images. Its file, export and theme actions are hidden. A small drawing opens at 100%, not zoomed in. On a tablet a board opens filling the width at 75% to 100% zoom, from the top. On touch roles Excalidraw's tools, Undo, Redo and zoom are 44px. A phone shows the sheet read-only, with its notes under it. Each type’s frames share one grid. Changing the type clears the previous frames on the App sheet. A drawing on the canvas replaces that sheet only, and it does not rewrite the prompt, the answers, or the flow. |
| Example then another type | Opening a worked example fills the prompt, the answers, the words, and frames marked as that example. Choosing a different type drops those frames, answers, and words. The prompt stays. A type change that was not seeded by an example keeps the answers and clears the account decision. |
| Theme | System, light, and dark. The choice is written onto the document before the canvas reads its colors, and the canvas uses the same appearance. Dark lifts the controls off the paper, uses a brighter ink and a visible edge, and sets body type in Inter at 16px with Newsreader for titles. |
| Ask | A local stand-in. It suggests the first option, with no model and no harness. Confirm is the one filled control while a suggestion is waiting. A real agent runs from the Agent panel instead. |
| Model id | A field in Settings. Blank stays `unset`. |
| Agent over ACP | `visualizer start` spawns Claude (`@agentclientprotocol/claude-agent-acp`) or Gemini (`gemini --experimental-acp`) from the Agent panel, or replays a recorded run. Supervised asks before every edit; Auto-accept edits and Full access ask less. One turn at a time; Stop stays stopped; a failed start returns an error and leaves nothing running. Board pictures go to agents that accept images. |
| Add menu | Upload files and Camera, opening below the box when there is room. The type list lives in the Templates cards, not in the menu. |
| Start screen | Twelve sketched scenes, one per gem, sit straight on the paper along both edges at different depths: voice, ask-first, local only, pen, pictures to agents, undo, `/` commands, Mermaid to shapes, one plain handoff, browser agents (WebMCP), Stop, laser. Twelve small stones drift behind the screen, each in its own form: oval sapphire, emerald cut, amethyst point, pear topaz, pearl, garnet crystal, aquamarine column, cushion peridot, trillion citrine, brilliant ruby, banded onyx cabochon, rose quartz heart. Narrower, the first six sit in a row under How it works. Rose quartz has no declared mid in the token sheet, so its glow colour stands in. All of it stays still under reduced motion, and the page never scrolls sideways. |
| WebMCP | The browser's own agent gets `board_handoff` (read) and one `board_*` tool per op, from the same table as MCP, the CLI and voice. Hand off, reset and delete show Yes / No in the page and wait; MCP refuses them instead. What the agent did shows on the status line as "Browser agent: …" with Undo. ui-sdk's generic snapshot / query / act stay, and leave any `data-agent-confirm` control to the person. |
| Stage colors | Pearl empty, topaz drafting, aquamarine picked, sapphire refining, citrine as a pip border while reviewing, emerald handed off, amethyst for an agent suggestion, garnet reserved for a failed harness. Gem color is never the only selected state, and citrine is never behind type. |

## Left open

- The board plus does not suggest feature requests yet. It only uploads files.
- shadcn is not installed as a library. Its classes style ui-sdk controls, and the gem palette fills its variable names.
- A2UI over AG-UI is core. Built: the catalog (`packages/sdk/src/surfaces.ts`) checks Text, Button, Card, Column, Approval, ToolCall and Diff. `/runner/events` is an AG-UI stream; approvals and surfaces ride as `CUSTOM` events. The Agent panel checks each surface again and draws only the parts `supports()` allows for the device role, with spoken labels, in the compact variant on a phone. Approval buttons answer the agent. Still to build: a reply route for the agent's own Buttons.
- Connections shows no live status for the agent, and Vercel is read-only.
- Add from a link and Import from GitHub are hidden. They only saved a name; they come back once they read the page or repo.
- Agent edits to the board are not marked or undoable on their own yet.
- Liturgy is still required by the handoff (D15, AC-19) and is not built here, and neither is its CI job. What checks the flow today: `packages/sdk/src/transitions.test.ts` runs every flow event against the board machine, and `packages/runner/src/lifecycle.model.test.ts` is a model-based test of the runner lifecycle. Neither reads every machine against an intent oracle, so Liturgy stays open.
- A Python SDK, a hosted tier, advanced mode, and Qwen-SVG stay parked, as the handoff parks them.
- WebMCP has no on/off switch. It registers only in a browser that offers `document.modelContext`, and does nothing elsewhere.
- The npm package is not published. The name `visualizer` is already taken.
