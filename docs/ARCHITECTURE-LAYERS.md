# Architecture layers

```mermaid
flowchart LR
  flowGraph[Flow graph] --> viewMap[View map]
  viewMap --> screen[One screen]
  questions[Questions] --> preview[Preview]
  preview --> edit[Edit]
  edit --> tools[Tools]
  tools --> handoff[Export]
  rules[Gap rules] --> cards[Gap cards]
  preview --> screen
  edit --> screen
  tools --> screen
  handoff --> screen
  cards --> screen
  webmcp[WebMCP] --> screen
  screen --> uiSdk[ui-sdk]
```

```mermaid
flowchart LR
  asking -->|Start| editing
  editing -->|Start| choosingTools[choosing tools]
  choosingTools -->|Start| building
  building -->|Start| doneStage[done]
  doneStage -->|Reset| asking
  asking -->|Pause| paused[Paused]
  paused -->|Start| asking
  asking -->|Stop| doneStage
  simpleMode[Simple] -->|Toggle| advancedMode[Advanced]
  advancedMode -->|Toggle| simpleMode
```

```mermaid
flowchart LR
  flowMachine[flowMachine] --> viewMap["(mode, stage) view map"]
  viewMap --> liturgy[liturgy T1 runtime]
```

`startPhase(context)` derives `empty`, `drafting`, `picked` or `refining` from the answers, the settled gaps and the start input; the start screen shows until a type is picked. It is a pure function, not a machine. `flowMachine` names the mode and the stage. The view map picks one spec for that pair. Liturgy is the T1 deterministic runtime under that map.

Colour tokens feed the screen. `transitionFor` names a legal stage or mode change. The screen plays that name with CSS, view transitions, and a small burst helper. Twelve gems mark the stage, the actor, and an open decision. On a narrow screen the frame takes the leftover height, one question sits under the frame, the gap row sits under the question, and the step bar is a row under the log. The flow graph owns the stage and the mode. The view map picks one spec for that pair. The screen shows that spec, the stage line, and the event log. Asking puts questions beside a preview and fills the height. The log is a short strip. Editing moves that preview and opens a page in the app. The move hint and the tool picker sit under the questions. Choosing tools records a preset. Building lists the parts, places, pages, and tools already on the design, and Pause keeps that list. Gap cards follow the answers and the design. Changing what drops the previous template and clears settled. Decided settles a gap. An ask mark exposes the answers and the open gaps. A board mark exposes the design and the tool picks. Done copies or downloads one JSON of the answers, the design, and the tool choices. The model field is `"unset"` when none is chosen, and the chosen id when one is set. A handoff mark exposes that JSON to `snapshot` and `query`. Advanced mode adds one later control. Opening it shows the picked tools and the model id. Wire-board labels stay on one line, and the full text stays visible. A pressed tool chip uses the selected question chip. A stage mark exposes `stage` to `snapshot`. WebMCP registers `snapshot`, `act`, and `query`. Its allow callback accepts component actions only, including `nudge` and `settle`, and refuses the read-only marks. Start moves the stage, Pause holds it, and Stop reaches done. Reset after done returns to asking and live, keeps the mode and the answers, and clears the design, the tool picks, and the model id. The current work is saved under `visualizer:state:v1` and restored on load. Clear session clears that session and returns to empty asking. The asking stage shows no building or done paper. The mode toggle sits in Settings, off the main screen, along the bottom on a narrow screen, and does not change the stage. Settings loads when it opens. A log line is written only when the machine takes the event. The stored log keeps the latest 200 lines. The next transition reads the stored stage, motion, and mode. The screen shows the latest 20.

[`adaptate`](https://github.com/p10ns11y/adaptate) checks the screen schema. The flow graph is the only state machine. Core keeps importing `xstate`, `@adaptate/core`, and `@adaptate/utils`. `scripts/fetch-ref.sh` still fetches the reading copies.
