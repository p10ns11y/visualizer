# Visualizer Architecture

> **Interactive Docs Hub (GitHub Pages):** Open [p10ns11y.github.io/visualizer](https://p10ns11y.github.io/visualizer/) (published on `gh-pages`) for the repo-evidenced [Architecture Map](https://p10ns11y.github.io/visualizer/architecture.html), [Handoff Dataflow](https://p10ns11y.github.io/visualizer/handoff-dataflow.html), [Runner Sequence](https://p10ns11y.github.io/visualizer/runner-sequence.html), [Statechart Lifecycles](https://p10ns11y.github.io/visualizer/statecharts-lifecycle.html), [One-Page Explainer](https://p10ns11y.github.io/visualizer/explainer.html), [Guided Story Player](https://p10ns11y.github.io/visualizer/visualizer-story.stage.html), and `.excalidraw` fixtures.

[![Interactive Architecture Map](screenshots/architecture-map-light-1280.png)](https://p10ns11y.github.io/visualizer/architecture.html)

## EEaaS thesis parallel architecture

Two renders map the 2015 EEaaS theory layer to the 2026 Visualizer parallel architecture.

### Cloud overview render

[architecture/visualizer-thesis-parallel-architecture-cloud.png](architecture/visualizer-thesis-parallel-architecture-cloud.png)

![Cloud overview of the EEaaS theory layer and the Visualizer parallel architecture](architecture/visualizer-thesis-parallel-architecture-cloud.png)

### pele flowchart render

[architecture/visualizer-thesis-parallel-architecture.svg](architecture/visualizer-thesis-parallel-architecture.svg), [architecture/visualizer-thesis-parallel-architecture.png](architecture/visualizer-thesis-parallel-architecture.png), and [architecture/visualizer-thesis-parallel-architecture.mmd](architecture/visualizer-thesis-parallel-architecture.mmd).

![pele flowchart of the EEaaS theory layer and the Visualizer parallel architecture](architecture/visualizer-thesis-parallel-architecture.png)

## Surfaces & Capability Matrix

Visualizer separates headless domain state and capability profiles (`packages/sdk/src/capabilities.ts`, `apps/web/src/flows/`) from thin presentational surfaces (`apps/web/src/surfaces/`):

| Profile     | Viewport / Role              | Surface 1 (Start)                                                                                         | Surface 2 (Workspace)                                                                                                                                                                    |
| :---------- | :--------------------------- | :-------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Desktop** | `>= 768 px` (mouse/keyboard) | Sidebar-free landing, prompt box, 2 examples, `How it works`, compact `Continue` pill for returning users | Full-viewport canvas (`100% × 100%`); `Questions` / `Agent` / `Workspace` open as transform-based overlay drawers (closed by default) with safe insets and zero canvas shift; `Zen` mode |
| **Tablet**  | Touch tablet role            | Clean start entry                                                                                         | Pen-first full-viewport canvas hero with floating overlays                                                                                                                               |
| **Mobile**  | `< 768 px`                   | Calm single latest-session companion (no heavy editor or new-session creation)                            | Remote session companion                                                                                                                                                                 |

## Workspace Statechart (`workspaceUiMachine`)

UI chrome transitions live in an explicit XState machine (`apps/web/src/features/board/workspaceUiMachine.ts`), registered in `scripts/machine-registry.ts` and verified by `pnpm verify:formal`:

```mermaid
stateDiagram-v2
  [*] --> chrome
  chrome --> zenQuiet: ENTER_ZEN
  zenQuiet --> zenListening: START_VOICE
  zenListening --> zenQuiet: STOP_VOICE
  zenQuiet --> chrome: EXIT_ZEN / ESCAPE
  zenListening --> chrome: EXIT_ZEN / ESCAPE
```

## Open folder statecharts (`openFolderMachine`, `folderPreviewMachine`)

Open folder (`VIS-17`) keeps its picker and Preview flows in two registered machines. Preview starts only on a person's `START` (`INV-029`).

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> picking: START
  idle --> manual: TYPE_PATH
  picking --> idle: OPENED / CANCELLED
  picking --> manual: NO_DIALOG / FAILED
  manual --> opening: SUBMIT
  manual --> idle: CLOSE
  opening --> idle: OPENED
  opening --> manual: FAILED
```

```mermaid
stateDiagram-v2
  [*] --> stopped
  stopped --> starting: START
  starting --> running: READY
  starting --> failed: FAIL
  starting --> stopping: STOP
  running --> stopping: STOP
  running --> failed: FAIL
  stopping --> stopped: STOPPED
  failed --> starting: START
```

## VoiceDock capture privacy

`VoiceDock` (`apps/web/src/features/voice/VoiceDock.tsx`) drives microphone capture from one effect keyed on open, machine state, mute, and engine. A capture-generation counter increments on every stop. If `getUserMedia` or engine warmup resolves after mute, close, consent, or a newer generation, the late handle is cancelled and tracks are stopped. `useVoiceCommands` shares the same mic-session registry, so Zen Talk, dock mute, and dock close leave zero browser microphone sessions. Entering Zen unmounts the dock and always runs that cleanup.

## Archive-First & End-to-End Rule

- Every visible control must work end-to-end.
- Retired or incomplete UI (e.g., calendar `History`, Start Screen `Templates`/`Boilerplates`, Surface 2 top app-type strip) is moved into `apps/web/src/archive/` rather than deleted or left half-wired.
- Canvas shapes (`rectangle`, `diamond`, `ellipse`, frames, arrows, notes) auto-save and persist their real shape types across refreshes. The sheet-bar cue shows `Unsaved`, `Saving`, then `Saved` from the project write.
- Boards persist in `~/.visualizer`. Workspace writes go through Adaptate `parse`. Removing the open project detaches the board and blocks later writes for that id. A reload compares the tab revision with disk and keeps the newer copy. Opening the same worked example reuses the existing `exampleKey` project. `GET /runner/examples/<key>` serves the generated app for Preview with `content-security-policy: sandbox allow-scripts` and `x-content-type-options: nosniff` (`INV-024`). The Preview surface (`AppPreview`) frames the `sandbox="allow-scripts"` iframe inside browser chrome (`<section aria-label="Preview">`) with a tab bar, real URL/path address bar (`<output aria-label="Preview address">`), Reload button, tier chip (`Example`, `Local app`, `Draft`, `Imported`, `Remote`, `Still`), source picker menu, and one polite live status region; opt-in client-side route updates are admitted by `previewBridge` only when `event.source === frameWindow && event.origin === "null"` (`INV-027`). `Questions`, `Agent`, and `Workspace` open as transform-based overlay drawers (default closed) across desktop and tablet viewports without shifting or resizing the canvas; `Workspace` includes a detection-only `Sources` section listing grouped manifests (`Design tools`, `Review skills`, `Codebase`, `Preview`), all disabled by default without spawning CLIs, MCP sessions, dev servers, or remote sessions (`INV-026`). Blocking confirms center with `inset-0 m-auto`. System download writes concrete `#rrggbb` hex colors (zero `var(--` references, `INV-035`) for the active preset and light/dark appearance into a standalone SVG, and exports/copies deterministic Mermaid `.mmd` syntax via `projectToMermaid` (`INV-036`); handoff JSON includes `systemMermaid` for both manual export and the Start harness. The two-flow handoff (`VIS-10`) builds one sealed bundle for **Export handoff** and **Start in agent**, stages it through `handoffStageMachine`, and patches a delivered handoff with change records ([RUNNER.md](RUNNER.md#two-flow-handoff)).

## Monorepo Packages

- `apps/web` — Thin surfaces (`desktop` / `tablet` / `mobile`, `src/surfaces/`), headless flows (`src/flows/`), `@/ui` design-system boundary (`src/ui/`), three dedicated canvases (**Design** via Elyx 2x Retina + Semantic Passport, **System** via Archify-Lite, and **Freehand** via Excalidraw), and `src/archive/`. The start screen keeps Excalidraw, Mermaid, and the workspace canvases off the first load; Surface 1 does not load the workspace canvas chunk; `BoardSurface` lazy-loads `BoardView` after a board opens. Calendar History stays in `src/archive/history/`.
- `packages/sdk` — `boardMachine`, `archify-lite` IR with standalone concrete-hex `projectToSvg` (`INV-035`) and deterministic `projectToMermaid` (`INV-036`), Adaptate v4 Elyx contracts, `PreviewSource` / `selectPreviewSource` tier selection (`INV-025`), detection-only `SourceManifest` schema (`INV-026`), `SurfaceCapabilities`, Snapshot v1 with persisted `diagramSpecs`, live `dataModels`, and an optional path-free `folder` source, Open folder inference (`project-folder.ts`), gap rules, deterministic handoff SHA-256, and the handoff bundle plus change records (`handoff-bundle.ts`, `INV-031`).
- `packages/runner` — Local ACP harness coordinator, read-only `@elyx-design/cli` loopback adapter rooted at the repository workspace (or at a folder opened through Open folder until it closes), sandboxed Open folder inspection and opt-in Preview dev server (`projectFolder.ts`), the sandboxed `.visualizer/` handoff copy (`folderHandoff.ts`, `INV-032`), hardened example artifacts (`artifactHeaders`, `INV-024`), rule router, and AG-UI SSE event stream. Harness listing is a PATH check; Connect starts ACP. Each session keeps one permission mode from `/runner/start`. Idle SSE disconnects and finished follow-up windows stop the runner after the idle timeout.
- `packages/cli` — `visualizer` CLI, loopback web/runner server, and stdio MCP server.
