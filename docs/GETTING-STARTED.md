# Getting Started

Install, run, and operate Visualizer from the repository root. The short command list lives in the [README](../README.md). Verification commands are in [VERIFICATION.md](VERIFICATION.md). Harness, MCP, and AG-UI details are in [RUNNER.md](RUNNER.md).

## Quick Start

```bash
npm install --global @elyx-design/cli@1.0.3   # required before pnpm install
pnpm install
pnpm dev          # dev server on http://127.0.0.1:4317
pnpm start        # built board + local loopback runner
```

Install `@elyx-design/cli@1.0.3` first. `pnpm install` runs the install-stage preflight and fails with `Elyx CLI was not found` when `elyx` is missing from `PATH` and `node_modules/.bin`. `pnpm build`, `pnpm start`, and `pnpm dev` run the same preflight. The six worked-example screens in `design/screens/` plus the six HTML previews in `design/examples/` must also be present. `pnpm start` and `pnpm dev` both resolve that workspace from the repository root, even when `pnpm --filter` changes the process folder. Pass `--cwd` to `visualizer start` to override the workspace folder. Connect binds that folder for the runner; the retired Agent folder picker cannot switch it afterward.

`pnpm start` writes the machine store under `~/.visualizer` and admits workspace files through Adaptate `parse`. Worked examples open a live `Preview` tab, the matching Design screen, and reuse the existing project for that `exampleKey`. Removing the open project detaches the board so a later edit cannot recreate it. A stale tab reload keeps the newer disk revision. The sheet-bar cue follows the project write: `Unsaved` on edit, `Saving` during the write, and `Saved` only after that project file lands. Across desktop and tablet viewports, `Questions`, `Agent`, and `Workspace` open as transform-based overlay drawers (closed by default) with safe insets so the canvas never shifts or resizes, including rapid tab switches. Blocking confirms center in the viewport. Freehand image insert returns the cursor to selection. System export downloads a styled standalone SVG and Mermaid, and the handoff package carries `systemMermaid`. The Agent panel is a connect sidebar: harness status from a PATH check (`Installed`, `Not installed`, or `Only on mac-mini`), Grok / Claude Code / Claude Agent / Gemini, the exact command to run, and one button that matches the connection state. Listing never starts ACP. Connect freezes the session permission mode and starts the handshake. Once connected, the conversation replaces the harness list, free text in the prompt dock (“Write to Grok…”) goes to that session with any board pictures, the reply streams in the panel, and the send button becomes Stop while the harness works. The dock never starts a harness; if the session ended it keeps your text and asks you to connect again. Human canvas and control edits stay queued until a connected agent receives them, including edits that arrive during a send, a failed post, or a reconnect.

Pull requests run scoped `check`, `docs`, and `liturgy-guard`, plus the `pr-hygiene` check, which is not required. `main-release-ci` runs on `main`, tags, and published releases.
