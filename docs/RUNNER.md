# Local Runner, Harnesses, MCP & AG-UI

Visualizer's local runner (`packages/runner`, served by `packages/cli`) connects the browser board to local coding agents over loopback (`127.0.0.1`) with zero cloud keys required by Visualizer itself.

## Running Locally

```bash
npm install --global @elyx-design/cli@1.0.3
pnpm install
pnpm start
```

Install the Elyx CLI before `pnpm install`. The install-stage preflight fails when `elyx` is missing. `pnpm start` and `pnpm dev` resolve the workspace from the repository root, not from the `packages/cli` folder that `pnpm --filter` uses. Preflight refuses to start when `elyx` is missing or when `design/screens/*.elyx` and `design/examples/*/index.html` are absent. `GET /integrations/elyx` then lists the six worked-example screens, and `GET /runner/examples/<key>` serves each Preview app.

First `pnpm dev` or `visualizer start` creates the machine folder `~/.visualizer` (override with `VISUALIZER_DATA_DIR`). That folder holds `manifest.json`, seeded worked examples under `examples/` (JSON plus `examples/<key>/index.html` apps), the live `session.json`, saved `projects/`, runner `history/`, and an empty `runs/` slot for later agent artifacts. Workspace writes go through Adaptate `parse` before any file is written. The board refuses a project write when that id was removed, and a reload keeps a newer disk revision instead of saving a stale tab. If `~/.visualizer/history` is empty, the runner copies month files from the earlier platform folder (`~/Library/Application Support/visualizer/history` on macOS, `$XDG_DATA_HOME/visualizer/history` or `~/.local/share/visualizer/history` on Linux, `%LOCALAPPDATA%/visualizer/history` on Windows). Design renders and the Agent panel are not stored there yet.

- **`visualizer start mcp`** speaks MCP on `stdin`/`stdout` (no port, no API key; browser and MCP sessions do not share state).
- **WebMCP (`document.modelContext`)**: In browsers supporting WebMCP, the board registers the same commands (`board_handoff`, `board_sheet_add`, `board_review`, `board_hand_off`, etc.). Hand off, reset, and delete always wait for human confirmation in the page.
- **Machine-specific overrides:**
  ```bash
  VISUALIZER_MACHINE=laptop-1 pnpm dev
  # or after a build:
  VISUALIZER_MACHINE=laptop-1 pnpm start
  ```

## Supported Harnesses

Open the **Agent** panel on Surface 2, pick a harness, read the spawn-command preview, then press **Connect**:

- **Grok:** runs `grok agent stdio` when `grok` is on `PATH`.
- **Claude Agent:** runs `npx -y @agentclientprotocol/claude-agent-acp@0.114.0` when `claude` is on `PATH`.
- **Gemini:** runs `npx -y @google/gemini-cli@0.74.0 --acp` when `gemini` is on `PATH` (requires local Gemini sign-in or API key).
- **Claude Code:** enabled when `VISUALIZER_MACHINE=mac-mini` and `claude` is installed.

The panel shows `Starting` plus that exact command before Connect. The connect sidebar lists Grok, Claude Code, Claude Agent, and Gemini. `GET /runner/agents` is a PATH check only: a missing binary is `Not installed`, and listing never starts an ACP process or a sign-in probe. Connect starts the ACP handshake for the chosen harness. Claude Code stays gated on `VISUALIZER_MACHINE=mac-mini` (the alias is trimmed and lowercased). Production serves only the real harnesses `grok`, `gemini`, and `claude`. Replay was removed from the product runtime, the Vite dev server, and the Agent panel. Headless checks in `apps/web/ui-check/` use a CI-only ACP stub because cloud CI has no local CLI sign-in. The retired `/runner/workspace/target` folder-picker routes return 404, including after Connect, so a client cannot switch the shown folder away from the folder bound when the runner started.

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
- **Current wiring & follow-up (`#216`):** Wired into `packages/runner/src/cwd.ts`, `packages/runner/src/store.ts`, `packages/runner/src/runs.ts`, and `packages/runner/src/elyx.ts`. Wiring into ACP harness spawn, runner HTTP routes (`server.ts`), and the web runner UI stays tracked as follow-up under `#216`.

![Agent connect sidebar with Grok, Claude Code, Claude Agent, Gemini, spawn-command preview, and Connect](screenshots/agent-connect-light-1280.png)

## Session Lifecycle & Follow-Ups

After a turn finishes, the ACP process stays open for follow-up `session/prompt` turns (closing after 10 minutes of idle time). A failed screenshot leaves the thread open, and the server accepts that follow-up. If the process exits and advertised `session/load`, the runner resumes that `sessionId`; a refused reload emits `session ended, start new` and a terminal finish. When the last `GET /runner/events` client disconnects, the same idle window stops the runner if no turn is running. Stop drops later in-flight errors, including `session ended, start new`. The Agent panel itself stays on the connect sidebar.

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
