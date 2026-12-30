# Local Runner, Harnesses, MCP & AG-UI

Visualizer's local runner (`packages/runner`, served by `packages/cli`) connects the browser board to local coding agents over loopback (`127.0.0.1`) with zero cloud keys required by Visualizer itself.

## Running Locally

```bash
npm install --global @elyx-design/cli@1.0.3
pnpm install
pnpm start
```

Install the Elyx CLI before `pnpm install`. The install-stage preflight fails when `elyx` is missing. `pnpm start` and `pnpm dev` resolve the workspace from the repository root, not from the `packages/cli` folder that `pnpm --filter` uses. Preflight refuses to start when `elyx` is missing or when `design/screens/*.elyx` and `design/examples/*/index.html` are absent. `GET /integrations/elyx` then lists the six worked-example screens, and `GET /runner/examples/<key>` serves each Preview app with `content-security-policy: sandbox allow-scripts`, `x-content-type-options: nosniff`, and `cache-control: no-store` matching `artifactHeaders` (`INV-024`).

First `pnpm dev` or `visualizer start` creates the machine folder `~/.visualizer` (override with `VISUALIZER_DATA_DIR`). That folder holds `manifest.json`, seeded worked examples under `examples/` (JSON plus `examples/<key>/index.html` apps), the live `session.json`, saved `projects/`, runner `history/`, and an empty `runs/` slot for later agent artifacts. Workspace writes go through Adaptate `parse` before any file is written. The board refuses a project write when that id was removed, and a reload keeps a newer disk revision instead of saving a stale tab. If `~/.visualizer/history` is empty, the runner copies month files from the earlier platform folder (`~/Library/Application Support/visualizer/history` on macOS, `$XDG_DATA_HOME/visualizer/history` or `~/.local/share/visualizer/history` on Linux, `%LOCALAPPDATA%/visualizer/history` on Windows). Design renders and the Agent panel are not stored there yet.

- **`visualizer start mcp`** speaks MCP on `stdin`/`stdout` (no port, no API key; browser and MCP sessions do not share state). The read-only `stage_layout` tool returns the committed `stage-layout.json` row for `{ stage, viewport }`. Pass `resolve: true` to re-solve in memory and return a diff. Extra input keys are rejected. The tool never writes files. WebMCP `board_stage_layout` refuses `resolve`.

- **WebMCP (`document.modelContext`)**: In browsers supporting WebMCP, the board registers the same commands (`board_handoff`, `board_sheet_add`, `board_review`, `board_hand_off`, etc.). Hand off, reset, and delete always wait for human confirmation in the page.
- **Machine-specific overrides:**
  ```bash
  VISUALIZER_MACHINE=laptop-1 pnpm dev
  # or after a build:
  VISUALIZER_MACHINE=laptop-1 pnpm start
  ```

## Supported Harnesses

Open the **Agent** panel on Surface 2, pick a harness, read the command to run, then press **Connect**:

| Harness      | Spawn command                                          | Needs on `PATH` | Notes                                                               |
| :----------- | :----------------------------------------------------- | :-------------- | :------------------------------------------------------------------ |
| Grok         | `grok agent stdio`                                     | `grok`          | Local `grok` sign-in or `XAI_API_KEY`.                              |
| Claude Agent | `npx -y @agentclientprotocol/claude-agent-acp@0.114.0` | `npx`, `claude` | Claude Code speaks ACP only through the `claude-agent-acp` adapter. |
| Claude Code  | same as Claude Agent                                   | `npx`, `claude` | Same install and adapter. Pinned to `VISUALIZER_MACHINE=mac-mini`.  |
| Gemini       | `npx -y @google/gemini-cli@0.74.0 --acp`               | `npx`, `gemini` | Local Gemini sign-in or API key.                                    |

`GET /runner/agents` is a PATH check only and never starts an ACP process or a sign-in probe. Each harness checks the program its spawn command runs, then the CLI whose sign-in it reuses, so harnesses that share a spawn command always agree. Labels: `Installed` (installed or live), `Not installed` (the reason names the missing command), and `Only on mac-mini` for Claude Code on another machine (the alias is trimmed and lowercased); a blocked harness keeps its reason line. The command line shows the exact executable and flags, nothing else. Its label follows the stage: **Command to run** with the helper “Runs on this machine when you press Connect.”, **Running command** while connected, **Last command** once the session ended.

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> starting: Connect
  starting --> connected: POST /runner/start ok
  starting --> failed: start error
  connected --> idle: Disconnect (POST /runner/clear)
  connected --> idle: session ended on purpose
  connected --> failed: agent quit or failed
  failed --> starting: Try again
  idle --> connected: live session snapshot
  failed --> connected: live session snapshot
```

`harnessConnectionMachine` owns this one state. The status line and the single button come from one table: `Not connected.` + **Connect**, `Connecting to Grok.` + **Connecting…**, `Connected to Grok. Write below to talk to it.` + **Disconnect**, `The Grok session ended. Connect again to keep going.` + **Connect**, or the start error + **Try again**. A session counts as connected while it is idle, working, or its thread is still open for follow-ups. Harness rows and the button use `aria-disabled` (full opacity, still focusable) and ignore activation while it is set.

```mermaid
flowchart TB
  subgraph choose["Not connected"]
    H1["Local agent + status"] --> L["Harness list + reach labels<br/>scrolls, whole rows only"] --> N1["Claude Code reason + adapter line (pinned)"] --> C1["Command to run · Connect (pinned)"]
  end
  subgraph live["Connected"]
    H2["Local agent + status (fixed)"] --> T["Conversation: approvals first, tool rows, then prompt + streamed reply<br/>fills the drawer, scrolls inside, whole rows only"] --> C2["Running command · Disconnect"]
  end
  choose -->|Connect| live
```

When Claude Code is missing or pinned to another machine, its reason and “Claude Agent uses the same Claude adapter here.” stay pinned above Command to run and Connect, outside the scrolling list, whichever row is selected, so they show without scrolling at 320 × 568. When the drawer is shorter, as after a folder opens and its status line takes room, the harness list keeps one whole row and Command to run and Connect stay pinned; the reason note gives up height first and scrolls, with a chevron while more is below. Scroll edges mask any text line they would slice, so rows show whole or not at all (`INV-023`).

The footer button reads **Full view**, or the back label when full, and is hidden under `768 px`.

Production serves only the real harnesses `grok`, `gemini`, and `claude`. Replay was removed from the product runtime, the Vite dev server, and the Agent panel. Headless checks in `apps/web/ui-check/` use a CI-only ACP stub because cloud CI has no local CLI sign-in. The retired `/runner/workspace/target` folder-picker routes return 404 (opening a project folder is the separate [Open folder](#open-folder) flow, never the Agent panel), including after Connect, so a client cannot switch the shown folder away from the folder bound when the runner started.

## Prompting the connected harness

```mermaid
flowchart LR
  DOCK["Prompt dock<br/>typed or spoken (Auto)"] --> RULES{"Board rule?<br/>command, note, sheet route"}
  RULES -->|yes| BOARD["Runs on the board"]
  RULES -->|"no, and connected"| PROMPT["POST /runner/prompt"]
  RULES -->|"no, not connected"| BOARD
  RULES -->|"no, session ended"| HOLD["Kept in the dock<br/>connect again"]
  PROMPT --> ACP["Same ACP session<br/>session/prompt"]
  ACP --> PANEL["Local agent panel<br/>prompt, streamed reply, approvals"]
```

Rules run first: a board command, an explicit `note`, or sheet-routed text stays on the board. Other text goes to the connected session, the Agent drawer opens, and the reply streams under the prompt. Each later prompt is a follow-up on the same `sessionId`. While connected, the placeholder reads “Write to Grok…” (“To Grok…” under `390 px`) with a muted “→ Grok” chip. While the harness works, the send button becomes **Stop** and posts `POST /runner/stop`. If the agent is still working, the dock keeps the text and says so. If the session ended, the dock keeps the text in the box and asks you to connect again, however often Enter is pressed; start it with `note` to keep it on the board. Closing and reopening Local agent keeps that ended state until a new connection (`INV-022`). The dock never calls `/runner/start`, and neither does the voice dock's LLM layer: a failed prompt returns its error. Board pictures (png, jpeg, gif, webp, at most 8) go with the prompt; anything else gets “Only pictures go to the agent.” Pending permission requests show **Allow** / **Decline** first in the conversation under “Grok needs your answer.”, so screen readers reach them before the turns; replies stream into a polite live region labelled “Conversation with Grok”. The conversation scrolls the card fully into view, and under `390 px` it takes the compact variant while the dock hides its board chips during a turn, so both buttons stay unclipped down to `320 × 568`.

![Connected Local agent panel with a dock prompt and its streamed reply](screenshots/agent-prompt-light-1280.png)

## Two-flow handoff

A handoff bundle (`packages/sdk/src/handoff-bundle.ts`) holds everything a session produced: `handoff.json` (the IR, byte-for-byte `handoffOf(...).json`, so the fixture SHA is unchanged), `questions.json`, `system.svg`, `system.mmd`, one `sheets/<id>.json` per drawn sheet, `prompt.md`, `skeleton.html`, and, in the export, board pictures under `images/`. Paths are sorted and sealed with a digest (`INV-031`).

```mermaid
flowchart LR
  Q["Questions: Handed off"] -->|Export handoff| F["handoff-bundle.json<br/>manifest + every file"]
  Q -->|Start in agent| SLOT["Staged slot<br/>workspaceStore + handoffStageMachine"]
  SLOT --> CARD["Local agent: Handoff attached<br/>artifact list, Send on connect, Clear"]
  CARD -->|Connect| SEND["POST /runner/prompt<br/>full bundle, once"]
  SEND --> UPD["Update handoff<br/>change record only"]
  SEND -.->|folder open| DISK[".visualizer/handoff.json<br/>+ handoff-changes.json (gitignored)"]
  UPD -.->|folder open| DISK
```

```mermaid
stateDiagram-v2
  [*] --> empty
  empty --> staged: STAGE
  staged --> detached: DETACH
  detached --> staged: ATTACH
  staged --> delivering: DELIVER
  delivering --> delivered: DELIVERED
  delivering --> staged: FAILED
  delivered --> updating: UPDATE
  updating --> delivered: UPDATED / NO_CHANGE / FAILED
  delivered --> staged: SESSION_ENDED
  updating --> staged: SESSION_ENDED
  staged --> empty: CLEAR
  detached --> empty: CLEAR
  delivered --> empty: CLEAR
```

- **Manual export:** **Export handoff** downloads one JSON file with the manifest and every file. **Copy JSON**, **Download JSON**, **Download skeleton**, and **Download Mermaid** stay in the footer.
- **In-app start:** **Start in agent** stages the bundle (without pictures, which go beside the prompt) and opens the Local agent. Before Connect, the drawer shows **Handoff attached** with the artifact list, a **Send to … on connect** switch, and **Clear**. Once the session is connected, the bundle goes as one prompt, once per session (`INV-033`). A failed delivery stays staged with its reason until **Send handoff**.
- **Update / change record:** After delivery, **Update handoff** rebuilds the bundle from the board, diffs it against the delivered one, and sends only the revision (`add` / `change` with changed JSON keys / `remove`). Nothing changed reads “Nothing changed since revision N.” Pressing **Start in agent** again while a session holds the handoff waits as the next Update. When the session ends, the next session gets the full bundle again.
- **Open folder copy:** With a folder open, both steps also `POST /runner/folder/handoff`, which writes `.visualizer/handoff.json`, `.visualizer/handoff-changes.json`, and a `.visualizer/.gitignore` that ignores both, through `createSandboxBoundary` with symlinks rejected and `O_NOFOLLOW` (`INV-021`, `INV-028`, `INV-032`). The slot survives a reload in `localStorage` (`visualizer.stagedHandoff.v1`) and is admitted only when every digest matches.

## Permission decisions

Every `session/request_permission` goes through `classify` on the runner. Deterministic rules run first. An irreversible request always waits for a person. When no rule matches, an optional tie-break may vote; otherwise the request stays with a person. The Agent panel stays on the connect sidebar. A session keeps the permission mode chosen at `/runner/start` (`supervised` when omitted). `/runner/mode` is gone, so a turn cannot change policy after send. Permission request ids are scoped to the current ACP process generation, including id `0`, so a restart can ask again.

The tie-break is off unless `VISUALIZER_TIEBREAK_URL` is set to an `http:` or `https:` URL. Loopback hosts are allowed by default. Any other host also needs `VISUALIZER_TIEBREAK_ALLOW_REMOTE=1`. `VISUALIZER_TIEBREAK_TOKEN`, when set, is sent as a Bearer header and is never written to logs. `VISUALIZER_TIEBREAK_TIMEOUT_MS` defaults to `2000`. A missing URL, a non-HTTP URL, a remote host without the opt-in, a timeout, an error, a malformed vote, `needsHuman`, or confidence below `0.7` all leave the request with a person.

All harnesses run inside a scratch folder under the system temp directory, never in this checkout. When verification runs, the runner captures `1280 × 800` screenshots into `.visualizer-runs/` (gitignored).

## Sandbox boundary

`packages/runner/src/sandboxBoundary.ts` enforces a single, non-disableable sandbox mode (`SANDBOX_MODE = "enforced"`):

- **Boundary enforcement:** `createSandboxBoundary(root)` scopes path checks to the canonicalized workspace or store root, rejecting `..` traversal, NUL bytes, Windows drive/UNC escapes, prefix twins, escaping symlinks, and dangling symlinks.
- **No disable flag:** Disable attempts passed via environment variables (such as `VISUALIZER_DISABLE_SANDBOX` or `VISUALIZER_SANDBOX=0`), URL query parameters, or option flags are ignored and logged as `sandbox_disable_refused`.
- **Explicit labeled crossings:** Any outside crossing requested through `requestCrossing` fails closed unless explicitly approved and must carry an explicit `"outside"` or `"injected"` label and non-empty purpose. Approving a crossing never weakens normal `checkPath` enforcement.
- **Ordered, privacy-safe trace:** Every check and crossing emits a frozen `SandboxTraceEntry` with a strictly monotonic `sequence`, sanitized `origin`, `label` (`"inside"`, `"outside"`, or `"injected"`), `decision` (`"allowed"` or `"blocked"`), `reason`, and placeholder `target` (never raw host paths, usernames, or private addresses).
- **Current wiring & follow-up (`#216`):** Wired into `packages/runner/src/cwd.ts`, `packages/runner/src/store.ts`, `packages/runner/src/runs.ts`, `packages/runner/src/elyx.ts`, and `packages/runner/src/projectFolder.ts` (the `/runner/folder/*` routes, see [Open folder](#open-folder)). Wiring into ACP harness spawn and the remaining runner HTTP routes stays tracked as follow-up under `#216`.

## Open folder

An empty workspace can open an existing local project (`VIS-17`, `#203`). Folder and path handling lives only in this flow (`apps/web/src/features/folder/`, `/runner/folder/*`), never in the Local agent (`VIS-21`).

```mermaid
sequenceDiagram
  participant P as Person
  participant W as Web (openFolderMachine)
  participant R as Runner (FolderSession)
  P->>W: Open folder (start screen or Projects)
  W->>R: POST /runner/folder/pick
  alt native dialog (osascript or zenity)
    R-->>W: inspection
  else no dialog (CI, headless, VISUALIZER_FOLDER_PICKER=manual)
    R-->>W: 501 fallback manual
    P->>W: types the folder path
    W->>R: POST /runner/folder/open
    R-->>W: inspection
  end
  W->>W: snapshotFromFolder (Design, Questions, System)
  P->>W: Start dev server (explicit, optional)
  W->>R: POST /runner/folder/preview/start
  R-->>W: loopback URL for Preview
```

| Route                               | Does                                                                                                    |
| :---------------------------------- | :------------------------------------------------------------------------------------------------------ |
| `GET /runner/folder`                | The folder the runner holds now, Preview state, and whether a native dialog exists                      |
| `POST /runner/folder/pick`          | Native folder dialog; `501 { fallback: "manual" }` when none should open                                |
| `POST /runner/folder/open`          | `{ path }`: absolute, existing directory, not a drive root; then sandboxed inspection                   |
| `POST /runner/folder/rescan`        | Inspect the held folder again (new `.elyx` files, new scripts)                                          |
| `POST /runner/folder/close`         | Stop Preview, forget the folder, and re-root Elyx back at the workspace                                 |
| `POST /runner/folder/preview/start` | `{ script: "dev" \| "start" }`, only the script `package.json` offers; waits for its URL                |
| `POST /runner/folder/preview/stop`  | Stop the dev server                                                                                     |
| `POST /runner/folder/handoff`       | `{ bundle, change? }`: copy the handoff into `.visualizer/` (see [Two-flow handoff](#two-flow-handoff)) |

Inspection reads `package.json`, lockfiles, `.visualizer/project.json`, top-level folders, and `.elyx` files through `createSandboxBoundary` with symlinks rejected, and returns only the folder name and relative paths (`INV-028`). Opening never spawns anything; only an explicit Preview click starts `pnpm|yarn|bun|npm run dev|start`, and only a loopback URL is framed (`INV-029`). Opening re-roots the Elyx adapter at the folder so its `.elyx` screens render in Design.

| Folder holds                | Design                                        | Questions      | System                            |
| :-------------------------- | :-------------------------------------------- | :------------- | :-------------------------------- |
| `.elyx` files               | Elyx canvas on the folder's screens           | from the board | inferred or saved                 |
| `.visualizer/project.json`  | the saved board                               | saved answers  | saved System spec                 |
| a codebase, no design files | choice: library, Figma link, `.elyx`, or None | empty          | inferred Archify-Lite (`INV-030`) |
| nothing previewable         | as above, plus a next-step hint for Preview   | empty          | inferred                          |

![Agent connect sidebar with Grok, Claude Code, Claude Agent, Gemini, the command to run, and Connect](screenshots/agent-connect-light-1280.png)

## Journey (spike)

One prompt becomes a running app ([spike doc](spikes/journey-claude-30.md)). `JourneySession` writes into `<data dir>/journeys/<id>/app` through `createSandboxBoundary`, runs `node --test`, and launches the app on a free loopback port. Only a step that `classify` marks irreversible waits for the person.

| Route                            | Does                                                                   |
| :------------------------------- | :--------------------------------------------------------------------- |
| `GET /runner/journey`            | The current journey snapshot, or `null`                                |
| `GET /runner/journey/events`     | AG-UI SSE: `STATE_SNAPSHOT` and the A2UI work-log surface              |
| `GET /runner/journey/file?name=` | One generated file, read through the sandbox                           |
| `POST /runner/journey/start`     | `{ prompt }`: start a journey (one at a time)                          |
| `POST /runner/journey/answer`    | `{ id, value }`: change an assumption; rebuild, test, relaunch         |
| `POST /runner/journey/design`    | `{ id }`: pick a candidate design; rewrite the stylesheet              |
| `POST /runner/journey/approve`   | `{ requestId, allow }`: allow or decline the waiting irreversible step |
| `POST /runner/journey/stop`      | Stop the app and forget the journey                                    |

## Session Lifecycle & Follow-Ups

After a turn finishes, the ACP process stays open for follow-up `session/prompt` turns (closing after 10 minutes of idle time). A failed screenshot leaves the thread open, and the server accepts that follow-up. The state snapshot carries the current turn's `prompt` beside its messages and the archived `turns`. If the process exits and advertised `session/load`, the runner resumes that `sessionId`; a refused reload emits `session ended, start new` and a terminal finish. When the last `GET /runner/events` client disconnects, the same idle window stops the runner if no turn is running. Stop drops later in-flight errors, including `session ended, start new`.

Human control edits travel through `apps/web/src/lib/agent-bridge.ts` to `POST /runner/ui-changes`. The runner holds those edits and prepends them to the next prompt. The bridge queues an edit that arrives while a POST is in flight, retries a failed POST instead of dropping the batch, and keeps unsent edits across a session reconnect so they still reach the agent. Sending a local prompt waits for that flush.

## Role Routing

Requests route through the rule-based harness router (`packages/runner`):

| Role        | Target        | Owns                                                                               |
| :---------- | :------------ | :--------------------------------------------------------------------------------- |
| Visual      | Gemini 4 Neon | Workflow graph, canvas rendering, and the affected-area diagram.                   |
| Engineering | Grok 4.7      | Compiler-facing logic, diff computation, and the decision document.                |
| Review      | Claude Agent  | Review of what the SI proposes, and only the items that need a person's signature. |

```mermaid
flowchart LR
  prompt[Prompt] --> router[Rule router]
  router --> visual["Visual: Gemini 4 Neon"]
  router --> engineering["Engineering: Grok 4.7"]
  router --> review["Review: Claude Agent"]
  visual --> picture[Workflow graph and affected area]
  engineering --> diff[Plain diff and decision documents]
  review --> sign[Items that need a signature]
```

## ACP & AG-UI Event Stream

```mermaid
flowchart LR
  B["Board (apps/web)"] -->|"handoff + board pictures"| S["visualizer start<br/>127.0.0.1 only"]
  S -->|"ACP over stdio"| A["Claude / Grok"]
  S -->|"AG-UI events over SSE"| B
  B -->|"Allow / Decline"| S
```

`GET /runner/events` emits an AG-UI SSE stream (`RUN_STARTED`, `TEXT_MESSAGE_*`, `TOOL_CALL_START`/`END`, `RUN_FINISHED`, `RUN_ERROR`, `STATE_SNAPSHOT`, plus `CUSTOM` events `approval_request`, `approval_resolved`, and `a2ui_surface`).
