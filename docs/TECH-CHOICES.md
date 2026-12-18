# Tech choices

Provenance for the steps on this branch. Each entry says what was chosen, why, whether that came from training-data recall or from a lookup, and whether wider trends were checked **before** the choice. A later lookup does not rewrite an earlier "no".

Entries dated before the build cadence record what actually happened, including training-data recall and skipped trend checks. From the one-step loop in `AGENTS.md` onward, a new entry cites a current lookup and a trend check completed before the choice. The rule also lives in `docs/CRITICAL-FLOWS.md` and `docs/TEST-SUITE.md`.

## XState v6 upgrade

- **Chosen:** `xstate@6.0.0-beta.5`. Object transitions, `setup({ schemas })`, string `initial`, and pure `transition` / `initialTransition` tuples. `machineToJSON` feeds the CLI. No I/O inside transition calculation.
- **Why:** The product lock already required an XState railway. The upgrade had to follow the v6 authoring contract shipped with the beta that `xstate@beta` resolved, so v5 string targets would not survive typecheck.
- **Basis:** Researched, from the docs in the installed package `node_modules/.pnpm/xstate@6.0.0-beta.5/node_modules/xstate/docs/` — `index.md`, `agents.md`, `xstate-v5-to-v6.md`, and `api-stability.json`. Not from memory of v5.
- **Latest trends checked before choosing:** No. Other state-machine libraries were not compared; XState was already locked. After install, nobody checked npm for a newer beta than `6.0.0-beta.5`. The Stately `xstate-v6` skill, which notes that npm `latest` is still 5.x, was installed later and was not an input to this choice.

## Test suite

- **Chosen:** Vitest (`vitest` `^3.2.4` in `@visualizer/core` and `apps/web`; the core run resolved 3.2.7). `pnpm test` runs `packages/core/src/foundation.test.ts` (24 tests). The web package uses Vitest with jsdom for the two shared-screen tests. Critical-flow files are a separate command.
- **Why:** The web app is Vite, and Vitest runs the TypeScript source in that pipeline. Splitting the critical-flow command keeps a unit failure distinct from a user-flow failure.
- **Basis:** Training-data recall of the Vite and Vitest pairing, then the versions pnpm wrote into the lockfile. No Vitest guide was read before the script was added.
- **Latest trends checked before choosing:** No. `node:test`, Jest, and other runners were not compared.

## Critical-flow spec

- **Chosen:** `docs/CRITICAL-FLOWS.md` with CF-01 through CF-05, `pnpm test:critical-flows` (core config `packages/core/vitest.critical.config.ts` plus the web jsdom file), and the matching rule in `AGENTS.md`. CI `verify` runs the command.
- **Why:** The task asked for a living list of user-facing flows that fails `verify` when a flow breaks, separate from the unit file.
- **Basis:** The task text, mapped onto behaviors already in the store and the cockpit (shared workspace, human pause, tier fallback, local-model smoke, Stop). No external spec format was opened.
- **Latest trends checked before choosing:** No. Cucumber, Playwright traces, and other journey formats were not compared.

## Formal verification

- **Chosen:** `pnpm verify:formal`. It runs `xstate validate` and `xstate test` on `packages/core/src/formal/pilot.safe.checks.json` and `pilot.fail.checks.json`, then `checkLockstep` in `packages/core/src/formal/lockstep.ts`. The search is a bounded interleaving of the real transition functions (max `stateVersion` 8, 1500 fingerprints). This is not a TLA+ model.
- **Why:** The task asked for one cheap command that checks monotonic `stateVersion`, stale-write rejection, human-pause exclusivity, and a rest path from every phase, on the functions the app actually calls. A second model would drift from those functions. The CLI checks cover only the representative events in the JSON files, and the report says so.
- **Basis:** The four properties and the one-command constraint came from the task. CLI behavior came from the installed `xstate@6.0.0-beta.5` binary and `machineToJSON`. The bounded search is original code for this repo. Training-data recall supplied the shape of an explicit-state search; no paper was opened.
- **Latest trends checked before choosing:** No. TLA+, Alloy, Quint, and the Stately skill's TLA corpus were not compared. The skill note that a future TLA+ model is read with `/statechart` was written after the checker existed. The Stately skill itself was installed later.

## Stately skill

- **Chosen:** Global install only: `npx --yes skills add statelyai/skills -a cursor -g -y --json`. On the machine aliased `laptop-1` the files landed in `.agents/skills/` as `stately`, `state-management`, `xstate-v5`, `xstate-v6`, and `readme`. They are not in the repo and not in this cloud agent's skill catalog (`.agents/skills` is not on that catalog path).
- **Why:** The task asked to install those skills into Cursor on this VM and to leave the repo and the pull request untouched. A global install avoided a dirty worktree.
- **Basis:** Researched, current information. The task named `github.com/statelyai/skills` and `https://stately.ai/docs/skills`. The installer fetched that repo, and the five directories were listed from disk afterward. The installer reported a Snyk critical finding on `stately` and low findings on the other four; that report was recorded, not used to pick a different pack.
- **Latest trends checked before choosing:** No marketplace comparison. Yes for installing the named repo as it existed when that command ran.

## Model-based testing and adaptate

- **Chosen:** `getSimplePaths` from `xstate/graph`, executed by `pnpm test:mbt` (`scripts/test-mbt.ts`, `packages/core/src/mbt/run.ts`). The last green local run walked 29 paths and 113 pilot steps and required all 8 phases. `@xstate/test` and fast-check were not added. Connector calls go through `@adaptate/core@3.0.0` (`transformSchema`, `parse`, `parseStream`, `createStreamValidator`, `isSettled`, `verifyStream`) and the existing `@adaptate/utils@3.0.0` `zodToOpenAPISchema`.
- **Why:** The installed model-based testing page says v6 `xstate/graph` only generates paths, and that `testPaths()` from `@xstate/test` is the stock runner. The invariants here are workspace version, human-pause safety, store parity, and tool-call I/O, so the runner calls those functions directly. Adaptate was already the locked contract library; the task asked to use its stream and validation tools on the tool-call layer.
- **Basis:** Researched, from the installed package. Path generation: `node_modules/.pnpm/xstate@6.0.0-beta.5/node_modules/xstate/docs/model-based-testing.md` and the `xstate/graph` removal note in `xstate-v5-to-v6.md`. Adaptate: the `.d.ts` files under `packages/core/node_modules/@adaptate/core/build/` (`index`, `result`, `stream`, `stream-incremental`, `verify`) and `@adaptate/utils`. `verifyStream` compares `context.name` to the manifest; passing the name only on the manifest failed a real run, and the call was fixed from that failure.
- **Latest trends checked before choosing:** No. fast-check, Hypothesis, and other model-based tools were not surveyed. The only runner alternative on record is the `@xstate/test` sentence in the installed XState doc. `@adaptate/core` and `@adaptate/utils` stayed on the pinned `3.0.0`; a newer release was not looked up.

## Build cadence

- **Chosen:** One product step per pass, then stop for review. The loop is: state the goal and both plans, choose tools from a current lookup after a trend check, implement that step, then run `pnpm test:mbt`, `pnpm test:critical-flows`, and `pnpm verify:formal` and wait for a green CI `verify` before the next step.
- **Why:** Batching the next product step into the current one skips review. The verification commands are the ones that already cover the railway paths, the user-facing flows, and the lockstep properties.
- **Basis:** The written instruction to lock this cadence into `AGENTS.md` on the foundation step. No delivery-process guide was opened.
- **Latest trends checked before choosing:** No. The loop was specified. Iterative-delivery writeups were not compared before it was written down.

## Target layering

- **Chosen:** Write the target in `docs/ARCHITECTURE-LAYERS.md` and do not add a native crate in this step. Heavy payload work stays in `adaptate`. Visualizer's own thin core may be Rust or Zig, with C or C++ only when a dependency forces it. The language is not picked here.
- **Why:** The cockpit and the XState 6 railway are already the JS state layer. `adaptate` already ships the Rust acceleration path, so a second scanner would duplicate it. Leaving Rust versus Zig open avoids a recall-based language pick.
- **Basis:** Current lookup of `github.com/p10ns11y/adaptate` `main` on 2026-11-27: `crates/adaptate-accel/Cargo.toml` (`rlib` and `cdylib`, features `native`, `wasm`, `gpu`), `crates/adaptate-accel/README.md` (`wasm32-unknown-unknown` and the Node-API copy step), `packages/native/package.json` (`@adaptate/native` `3.0.0`), `packages/wasm/package.json` (`@adaptate/wasm` `3.0.0`), and `packages/accel/package.json` (`@adaptate/accel` `3.0.0`, optional dependencies on the other two).
- **Latest trends checked before choosing:** Yes, before writing the spec, and they were not used to lock a language. [NAPI-RS WebAssembly](https://napi.rs/docs/concepts/webassembly) documents `wasm32-wasip1-threads` as the generated Rust addon fallback and says `wasm32-unknown-unknown` is not that generated path. [zig-napi](https://github.com/openharmony-zig/zig-napi) documents Zig `0.17.0` Node and WASI builds, and says Zig `0.17` cannot build a multithreaded WASM module so its threaded flavor uses JavaScript workers. A June 2026 comparison ([Rust vs Zig for WebAssembly](https://www.mayhemcode.com/2026/06/rust-vs-zig-which-language-to-choose.html)) describes Rust `wasm-bindgen` / `wasm-pack` as the mature interop path and Zig as pre-1.0 with manual JS marshalling and a smaller runtime. That article's April 2026 "Zig 0.16" line is older than zig-napi's `0.17.0` requirement. `adaptate-accel` itself still builds `wasm32-unknown-unknown`, which is a fact about that repo, not a reason to retarget it from here.

## Freehand strokes on the canvas plate

- **Chosen:** Keep each stroke in `WorkspaceState.strokes` as a `cardId` plus normalized pointer samples (`packages/core/src/state/strokes.ts`, Zod on `SketchStrokeSchema`). Capture with Pointer Events on the canvas plate: `setPointerCapture`, and `getCoalescedEvents()` when it returns samples, otherwise the dispatched event once. Paint the outline with `perfect-freehand@1.2.3` `getStroke` into an SVG path (`apps/web/src/stroke-path.ts`). Commit one stroke on pointerup through `commitHuman`, so a working phase becomes `paused_by_human`. Persist the whole workspace under `localStorage` key `visualizer.workspace`. Code Mode lists the strokes and clears one card at a time. After `applyBuildTick` resolves, `pendingTickStillApplies` drops the result when the run token or `stateVersion` moved.
- **Why:** The plate has to show freehand ink, and Code Mode has to show the same samples after a reload. A bitmap canvas would not round-trip through the Zod workspace. A centerline polyline is enough for storage and is what we store. The outline step is what makes the ink look like a pen. `perfect-freehand` does only that step. tldraw was the other named drawing stack in the lookup, and it is an editor with its own scene graph and a license that does not fit this cockpit. The post-await check is there because the judge and handoff ticks read a snapshot, await, then return a new workspace from that snapshot. Applying it after a human stroke would replace the pause.
- **Basis:** Current lookup on 2026-11-27, before this choice. [perfect-freehand 1.2.3](https://www.npmjs.com/package/perfect-freehand) (package page updated 2026-02-01) exports `getStroke`, documents Pointer Events plus an SVG path, and simulates pressure from point spacing. The installed `dist/types/getStroke.d.ts` matches that signature. [MDN `PointerEvent.getCoalescedEvents()`](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/getCoalescedEvents) says drawing code wants the un-coalesced samples and that the method is limited availability, including a secure-context note. [perfect-freehand issue 58](https://github.com/steveruizok/perfect-freehand/issues/58), closed 2026-02-01, says fast strokes need those extra samples. [Nerva ADR 003](https://github.com/blancmathis/nerva/blob/main/docs/adr/003-drawing-engine.md) (2026-07-20) pins `perfect-freehand` 1.2.3 for outlines, keeps the scene model outside the library, and uses Pointer Events with a coalesced-event fallback. That ADR also records why tldraw stayed out: its license.
- **Latest trends checked before choosing:** Yes. Compared `perfect-freehand` outlines, native Pointer Events with SVG smoothing and coalesced samples, and a full drawing editor (tldraw, as cited by the Nerva ADR). The stored contract is the native samples. The library is only the outline. No newer `perfect-freehand` than 1.2.3 was on the npm page that day.

## Two-layer memory on Ensembly and Neo4j

- **Chosen:** Keep the Ensembly ledger, Pulse Memory, and workflow lessons on `WorkspaceState`, with `.default(() => [])` so a payload from before this slice still parses. Promotion requires `confirmedOutcome`. JSONL lines and `ensembly-pulse-pack-v1` packs are the ledger exchange (`packages/core/src/memory/ensembly.ts`). The hash material follows `compute_pack_hash` in ensembly `pulse_pack.rs` (struct field order, sorted JSON-object keys, SHA-256). `MemoryGraphStore` is the port. `Neo4jMemoryStore` uses `neo4j-driver@6.3.2` and parameterized Cypher. `InMemoryGraphMemoryStore` is what CI runs. `cypher/vector-index.cypher` is documented and not applied. Neo4j MCP `graph_query` and GraphRAG `HybridCypherRetriever` are named as read-side hooks, not dependencies. Writes go through `commitHuman`.
- **Why:** The ledger has to stay append-only and checkable, and the cockpit has to show rules and lessons without a database. A graph pays off for lesson → phase → card. The house pulse-memory note that SQLite is enough for a single `LIMIT 8` list is about that SQLite store. This slice does not replace it. The in-memory port keeps `verify` off Bolt. `neo4j-driver-lite` drops the reactive API this code does not use, and the Python GraphRAG package is the wrong runtime.
- **Basis:** Current lookup on 2026-11-27, before the choice. [neo4j-driver 6.3.2](https://www.npmjs.com/package/neo4j-driver) was published 2026-11-11, requires Node.js `>=18`, and ships TypeScript types. The [JavaScript driver install page](https://neo4j.com/docs/javascript-manual/current/install/) says driver 6.x connects to Neo4j 4.4, 5, 2025, and 2026, and shows a local Docker run. [Cypher index syntax](https://neo4j.com/docs/cypher-manual/current/indexes/syntax/) documents `CREATE VECTOR INDEX … WITH [filterable properties]` for Neo4j 2026.01. [GraphRAG retrievers](https://neo4j.com/docs/neo4j-graphrag-python/current/user_guide_rag.html) describe `HybridCypherRetriever` and in-index `SEARCH` filters on 2026.01. [neo4j-agent-memory MCP](https://neo4j.com/labs/agent-memory/reference/mcp-tools/) says `graph_query` blocks `CREATE`, `MERGE`, `DELETE`, `SET`, and `REMOVE`. Ensembly pack fields and `ensembly-pulse-pack-v1` were read from [pulse_pack.rs](https://github.com/thecuriousts/ensembly/blob/e3a4d33dd859b572cc4991f31332b7ac58c2e7f4/crates/ensembly-kernel/src/pulse_pack.rs) at that commit.
- **Latest trends checked before choosing:** Yes. Compared the official JavaScript driver 6.3.2, `neo4j-driver-lite`, Python `neo4j-graphrag` (including 2026.01 `SEARCH` filters), the Neo4j agent-memory MCP server, and leaving the projection in the workspace only. The driver plus an in-memory port matched the CI rule. The vector index stays a file until embeddings exist. No newer stable `neo4j-driver` than 6.3.2 was on the npm page that day.

## Fleet comparison note

- **Chosen:** A section in `docs/ARCHITECTURE-LAYERS.md`, linked from `README.md`. No package, schema, or runtime change. The section compares this repo's cockpit, XState 6 railway, Ensembly and Neo4j memory, and the four-layer target with Chris Tate's (`@ctatedev`) 27 Nov 2026 fleet diagram.
- **Why:** The comparison belongs next to the layer diagram. A new library would not make the local/remote split, the Coordinator versus Orchestrator split, or the Board any clearer.
- **Basis:** The post text and time (27 Nov 2026, 05:06 UTC) were read on 2026-11-27 from `https://x.com/ctatedev/status/2126180726278353288` via `https://api.fxtwitter.com/ctatedev/status/2126180726278353288`. The diagram image at `pbs.twimg.com/media/HYG2GgFWAAAzI1j.jpg` shows Me and Approvals on the local side, GitHub, Slack, and Vercel under that approval list, Coordinator with Memory, Orchestrator with Jobs, and a radial agent fleet around Board. Direct X API read was refused for a missing billing scope, so the fxtwitter payload and the image were the lookup.
- **Latest trends checked before choosing:** Not a tool selection. The diagram was compared with the layers already written in this file before the section was added. No second fleet runtime was adopted.

## Ensembly log instead of a `@vercel/board` SQLite mirror

- **Chosen:** Keep Ensembly, adapted for this cockpit, as the shared event and board log. Do not add `@vercel/board` and do not mirror the log into its `local()` SQLite file. Cross-machine sync stays an open design named in `docs/decisions/001-ensembly-vs-vercel-board-sync.md`: Cloudflare Workers, hooks, and Cloudflare storage (Durable Objects, D1, or R2), with no product selected. `@vercel/board` may later sit behind a port as an optional transport.
- **Why:** The ledger already has confirmed-outcome promotion, and the railway already has a formal check. A second SQLite board would split that log. The hosted board's claim lease, actor line, sandbox credential, and live tail are the primitives worth copying into the open sync slice.
- **Basis:** Current lookup on 2026-11-27, before the record. [npm `@vercel/board` 0.56.1](https://www.npmjs.com/package/@vercel/board) (page updated 2026-11-23) is Apache-2.0. [Board docs](https://vercel.com/docs/board) describe the Team → Board → Channel → Thread → Message log, Experimental status, United States storage with no region setting, pricing that is free while experimental and may change, OIDC and `BOARD_TOKEN`, and `sandboxPolicy()`. [Tasks](https://vercel.com/docs/board/concepts/tasks) describe a lease of up to 5 minutes and the `task_claimed` conflict. [Sync](https://vercel.com/docs/board/concepts/sync) maps Slack and Linear both ways, and GitHub inbound unless replies are enabled, through Vercel Connect. The changelog [Vercel Board is now available](https://vercel.com/changelog/vercel-board-is-now-available) is dated 18 Nov 2026. The SDK reference says `local()` stores the board in SQLite under `.board/`.
- **Latest trends checked before choosing:** Yes, for the log host. Compared the hosted `@vercel/board` 0.56.1 API, its `local()` SQLite backend, and extending the Ensembly ledger this repo already writes. Ensembly stayed the log. Cloudflare Workers, Durable Objects, D1, and R2 were named as the open sync slice and were not selected. No newer `@vercel/board` than 0.56.1 was on the npm page that day.

## Lesson list filter after WITH

- **Chosen:** `listLessonsQuery` keeps `OPTIONAL MATCH` for the card, then `WITH lesson, phase, card`, then `WHERE` on `phase.name` and `card.id`. No new package.
- **Why:** A `WHERE` glued to `OPTIONAL MATCH` only constrains that pattern. A failed predicate nulls `card` and still returns the lesson, so a phase or card filter would not exclude rows in Neo4j.
- **Basis:** Current lookup on 2026-11-27. The [OPTIONAL MATCH page](https://neo4j.com/docs/cypher-manual/current/clauses/optional-match/) says the `WHERE` clause is part of the pattern description and is considered while looking for matches, not after. The [WHERE page](https://neo4j.com/docs/cypher-manual/current/clauses/where/) says `WHERE` after `WITH` filters the results. Neo4j support article 115012301627 shows the same move: `OPTIONAL MATCH`, then `WITH`, then `WHERE`.
- **Latest trends checked before choosing:** Not a library choice. Compared leaving the predicate on `OPTIONAL MATCH`, a required `MATCH` on the card whenever `cardId` is set, and `WITH` then `WHERE` for both filters. The `WITH` boundary covers a null phase, a null card, and both filters in one query.

## WebMCP browser bridge

- **Chosen:** `document.modelContext.registerTool(tool, { signal })`, with `navigator.modelContext` only when the document getter is missing, and an in-memory bridge when neither getter exists. Cleanup aborts the `AbortSignal` and calls `unregisterTool(name)` only if that method is still on the host. `provideContext` and `clearContext` are not called. Tool inputs are Zod objects converted by `zodToOpenAPISchema` from `@adaptate/utils@3.0.0`. Recoverable failures return `{ ok: false, code }` from `execute`. Write tools stay read only until the page sets local approval, then they call `pauseRun`, `recordWorkflowLesson`, or `appendEnsemblyRecord`.
- **Why:** The current WebMCP shape is per document and additive. A replace-all context call was removed because another script could wipe the page's tools. The in-memory host lets unit and jsdom tests register, invoke, and release tools without a browser flag. Zod was already the workspace schema; the installed converter emits the JSON Schema object shape (`type`, `properties`, `required`) that `registerTool` expects. The lesson and Ensembly tools wrap the store helpers already on `main`, and they return shallow copies of the rows.
- **Basis:** Researched on 2026-11-27, before the bridge was written. [Chrome WebMCP updates](https://developer.chrome.com/docs/ai/webmcp/updates) (navigator getter deprecated in Chrome 150 and removed in Chrome 152; `provideContext` / `clearContext` removed in Chrome 147; `unregisterTool` replaced by `AbortSignal` in Chrome 148; the detection line is `document.modelContext || navigator.modelContext`). [Chrome imperative API guide](https://developer.chrome.com/docs/modern-web-guidance/guides/webmcp/agentic-javascript-tools) (`registerTool` options `signal`, JSON Schema `inputSchema`, `execute(input, { signal })`, structured error returns, `readOnlyHint`). [Migration appendix](https://webmcp.salnikov.no/appendix-d-migration.html) (`provideContext` removed 5 March 2026, `unregisterTool` removed 26 March 2026, getter moved to `Document` on 27 May 2026). Converter check: calling the installed `zodToOpenAPISchema` on a Zod object printed `type: "object"` plus `required`.
- **Latest trends checked before choosing:** Yes, on 2026-11-27, from those three pages. The current registration shape is `document.modelContext` plus `registerTool` and an abort signal. `navigator.modelContext` remains a compatibility read for older Chrome. `provideContext` is not a current API. Hand-written JSON Schema and a new schema package were not added; the locked Zod and `@adaptate/utils` path already matched the documented object schema. AJV and TypeBox were not surveyed as replacements.

## Chopin interop proposal

- **Chosen:** A written proposal only (`docs/decisions/002-chopin-interop-via-mcp.md`). No Chopin package, client, or adapter code.
- **Why:** Chopin is a self-hosted Bun and Postgres planning prototype. Its default Planner does not execute code. Coupling the railway to those APIs would import an upstream that can still move.
- **Basis:** Researched on 2026-11-27 from [`githubnext/chopin` `docs/architecture.md`](https://github.com/githubnext/chopin/blob/main/docs/architecture.md) on `main`: one Bun process, Postgres, Streamable HTTP MCP at `/mcp`, `HARNESS=remote` on the `/api/v1/agent` WebSocket, and Decision records stored outside the MDX prose.
- **Latest trends checked before choosing:** Yes, that architecture page, before the proposal was written. Other planning servers were not compared. No client library was added.

## Ensembly pulse alignment audit

- **Chosen:** A written audit only (`docs/decisions/003-ensembly-pulse-alignment-audit.md`). No change to `canPromote`, `recordWorkflowLesson`, or the pulse-pack alias in this slice.
- **Why:** The cockpit ledger matches the sparse verified-decision idea and the "remembers and learns, never decides" line, and it still uses a shorter admission rule and a legacy pack alias. Writing the drift down keeps the next slice from re-litigating the comparison.
- **Basis:** Read on 2026-11-27, before this note. [Pulse instead of dump](https://captain.kingsparrow.space/articles/memory-issue), [Archive is not memory](https://captain.kingsparrow.space/articles/memory-issue/archive-not-memory), [HITL and HOOTL](https://captain.kingsparrow.space/articles/hitl-hootl), and [`PULSE-PACK-SPEC.md`](https://github.com/thecuriousts/ensembly/blob/master/docs/spec/PULSE-PACK-SPEC.md) plus `crates/ensembly-memory` in `thecuriousts/ensembly`.
- **Latest trends checked before choosing:** Yes, those pages, before the note was written. No second memory runtime was added.

## Head Plan and Tail Plan for this slice

Checked off after the rebase onto `9ffd45d` and the bridge alignment.

### Head Plan

- [x] Rebase onto `origin/main` (`9ffd45d`) and keep `SketchPad`, `strokes`, `pendingTickStillApplies`, `MemoryPanel`, `ensemblyLedger`, `pulseMemory`, `workflowLessons`, `recordWorkflowLesson`, `appendEnsemblyRecord`, and `workspaceStorageKey = "visualizer.workspace"`.
- [x] Mount the WebMCP bridge and status strip beside `SketchPad` and `MemoryPanel` in `apps/web/src/App.tsx`.
- [x] Keep the Zod records and add a regression that hydrates a PR #3 `visualizer.workspace` payload (`strokes`, `ensemblyLedger`, `pulseMemory`, `workflowLessons`) without discarding it. `visualizer.workspace.v1` is a read-only fallback.
- [x] Point `read_pulse_memory`, `read_workflow_lessons`, `record_workflow_lesson`, and `append_ensembly_record` at those store helpers, return shallow copies, and unregister tools already registered if `registerTool` throws.
- [x] Rename the sample `card-log` copy to the Ensembly shared log. Leave `docs/decisions/001-ensembly-vs-vercel-board-sync.md` as it is on `main`. Keep `docs/decisions/002-chopin-interop-via-mcp.md`.

### Tail Plan

- [x] `docs/CRITICAL-FLOWS.md` CF-08 and the critical-flow tests.
- [x] `docs/TEST-SUITE.md` names the WebMCP tests and the persist regression.
- [x] `docs/ARCHITECTURE-LAYERS.md` links 001, 002, and 003, and keeps the fleet comparison.
- [x] This file keeps the PR #2 and PR #3 entries and appends the WebMCP, Chopin, and audit entries.
- [x] `.cursor/skills/verify-visualizer/` describes the strip with the sketch pad and the memory panel. The formal sync commit stays put.
- [x] `README.md` names the Ensembly shared log card. `@adaptate/core` and `@adaptate/utils` stay credited. The pull request body stays at or under 120 words.

## Canon 1 Ensembly pulse alignment

- **Chosen:** Keep Zod `^4.1.12` (already in `@visualizer/core`) as the Canon 1 checker for this cockpit. Emit `schema` and `format` as `pulse-pack-v1`. `coherence_milli` is a Zod integer `0..=1000`; a fractional number fails that schema, and a raw pack string whose number token contains `.`, an exponent, or `-0` is refused before `JSON.parse`. Legacy `ensembly-pulse-pack-v1` and `peram-pulse-pack-v1` stay readable through the existing float hash. `recordWorkflowLesson` writes an aux workspace update: same `stateVersion`, same railway phase, lesson still stored on `visualizer.workspace`. `canPromote` admits a non-superseded row when the outcome is confirmed, when `status` is `user-stated`, or when `status` is `tool-verified` and `verifyHash` equals `sha256:` plus the SHA-256 of the summary. `buildPulseInject` keeps at most 8 active traces and a 120-token budget, counting `ceil(utf-8-bytes / 4)`. No new package.
- **Why:** Canon 1 is the pack the alignment audit named. The workspace already validates with Zod, and `@adaptate/utils` already turns those objects into WebMCP input schemas. A second checker process would not change the cockpit store. Lessons are operational memory: they should remain visible and persisted without taking the human-pause path that `commitHuman` uses for a statement.
- **Basis:** Read on 2026-11-27, before this choice. [`PULSE-PACK-SPEC.md`](https://github.com/thecuriousts/ensembly/blob/master/docs/spec/PULSE-PACK-SPEC.md) (blob `2595494a673e2b88b1d1a570aec0652f4590635a`, status E2, 2026-11-13) is the only file under `docs/spec` besides `PULSE-READ.md` and `docs/spec/tla`. It names `format: pulse-pack-v1`, integer-only numbers, `coherence_milli` on trace `ext` (`0..=1000`), `kind`, `status`, `lock`, `verify_hash`, `prefetch_key`, and `superseded_by`, and it maps `ensembly-pulse-pack-v1` and `peram-pulse-pack-v1` on read. [`PULSE-READ.md`](https://github.com/thecuriousts/ensembly/blob/master/docs/spec/PULSE-READ.md) ranks a superseded row below its successor and uses `LIMIT ?`, not a fixed 8. The 8-trace cap is the limit already written in `docs/decisions/003-ensembly-pulse-alignment-audit.md` and in the earlier memory entry in this file. [Pulse instead of dump](https://captain.kingsparrow.space/articles/memory-issue) describes a return of roughly 120 verified tokens and does not name a tokenizer. The byte/4 count is a fixed estimate because that page and the spec do not name one. The Python checker and the Rust canon crate were not executed here.
- **Latest trends checked before choosing:** Yes, on 2026-11-27, before the code. The spec directory listing shows no Canon 2 file. Compared embedding `scripts/pulse/pulse_pack_check.py`, depending on a tokenizer package, and staying on the Zod already pinned here. Zod stays. `js-tiktoken` and `gpt-tokenizer` were not added; the spec's integer rule is a schema check, not a model tokenizer.

## Head Plan and Tail Plan for the Canon 1 slice

### Head Plan

- [x] Move `recordWorkflowLesson` off `commitHuman` onto an aux write that keeps the working phase and `stateVersion`, and prove that with a test.
- [x] Emit Canon 1 `pulse-pack-v1` (`schema`, `format`, integer `coherence_milli`, `traces`, `archive`, `host`, `kind`, `status`, `lock`, `verify_hash`, `prefetch_key`, optional `superseded_by`) and keep a read-only import of `ensembly-pulse-pack-v1`.
- [x] Admit `user-stated` and hash-backed `tool-verified` traces beside `confirmedOutcome`, drop superseded rows from the active pulse, and add `buildPulseInject` (8 traces, 120-token budget) on WebMCP and `MemoryPanel`.
- [x] Hydrate a PR #3 / PR #4 `visualizer.workspace` payload that has no Canon 1 fields, and reject a fractional `coherence_milli`.

### Tail Plan

- [x] Mark the three drifts resolved in `docs/decisions/003-ensembly-pulse-alignment-audit.md`. Link the Canon 1 pack from `docs/ARCHITECTURE-LAYERS.md`. Leave `001` and `002` untouched.
- [x] Update `docs/CRITICAL-FLOWS.md`, `docs/TEST-SUITE.md`, `README.md`, and `.cursor/skills/verify-visualizer/` for the aux lesson and the sparse inject. Leave the formal sync commit in place; note that lessons no longer call `commitHuman`.
- [x] Run `pnpm typecheck`, `pnpm test`, `pnpm test:critical-flows`, `pnpm test:mbt`, `pnpm verify:formal`, and `pnpm build`. Capture `ensembly-canon1-cockpit.png` and `ensembly-canon1-code-mode.png`.

## Review repair for the Canon 1 slice

- **Chosen:** Stay on the Zod checker, the aux lesson write, and `pendingTickStillApplies` already chosen above. No new package. Pack import reads admission fields from the payload and falls back to the trace envelope. A completed build tick keeps newer aux lessons and aux log lines. `promotePulse` takes the expected verify hash and matches it.
- **Why:** The review found tagged traces losing admission on import, and an in-flight tick dropping a lesson because the aux write does not move `stateVersion`. The hash check in Cypher was looser than `canPromote`.
- **Basis:** The review of `121e78b0` against the code in this repo, read on 2026-11-27 before the repair. The Canon 1 spec cited in the entry above is unchanged. No second checker was compared.
- **Latest trends checked before choosing:** No new tool. The Canon 1 trend check above still holds: Zod stays, and no tokenizer package is added.

### Head Plan

- [x] Restore `traceKind`, `status`, `lock`, `verifyHash`, `prefetchKey`, `supersededBy`, and `coherenceMilli` on pack import, with a tagged round-trip test.
- [x] Merge live aux lessons and aux log lines onto a completed build tick, with a mid-await regression.
- [x] Align `promotePulse` with the `canPromote` verify-hash rule and cover the inject edges.

### Tail Plan

- [x] Update the stale sentences in `docs/ARCHITECTURE-LAYERS.md`, `docs/CRITICAL-FLOWS.md`, `docs/TEST-SUITE.md`, and the verification notes. Leave decisions 001 and 002 and the formal sync commit in place.
- [x] Run `pnpm typecheck`, `pnpm test`, `pnpm test:critical-flows`, `pnpm test:mbt`, `pnpm verify:formal`, and `pnpm build`, then confirm CI `verify`.

## Headless MCP for outside SI agents

- **Chosen:** `@modelcontextprotocol/server@2.4.0`, `@modelcontextprotocol/client@2.4.0`, and `@modelcontextprotocol/node@2.1.2` in `apps/mcp`. `createMcpHandler` plus `toNodeHandler`, with `localhostHostValidation` and `localhostOriginValidation`, listening only on `127.0.0.1`. The tool list is the WebMCP bridge in `@visualizer/core`. State is a JSON file locked with `open(..., "wx")`. Writes require `VISUALIZER_MCP_ALLOW_WRITES=1` or a matching bearer. `@modelcontextprotocol/sdk` `1.32.2` was not added. No tokenizer package. Ledger, lesson, promotion, and pack import stay on the aux commit. `buildPulseInject` counts `JSON.stringify({ schema, traces })`. Pack hashing uses the in-repo `sha256Hex` so those helpers can sit on the main entry without `node:crypto` in the browser bundle.
- **Why:** Outside SI agents need the workspace tools without a browser tab, and a second process has to see the same records. v1 of the SDK is the maintenance line for the 2025-11-25 spec. v2 is the stable line for the 2026-07-28 spec and already ships the Streamable HTTP handler this server needs. The file lock stays in `node:fs` so the server does not take a second locking library. The token count has to describe the payload that enters a prompt and still fit in 120. A snippet count reported a smaller number than that JSON.
- **Basis:** Live research on 2026-11-27, before the package was added. `npm view` reported `@modelcontextprotocol/server` `2.4.0`, `@modelcontextprotocol/client` `2.4.0`, `@modelcontextprotocol/node` `2.1.2`, and `@modelcontextprotocol/sdk` `1.32.2`. The [sdk readme](https://www.npmjs.com/package/@modelcontextprotocol/sdk) says v1 is maintenance and v2 ships as `@modelcontextprotocol/server` and `@modelcontextprotocol/client`. The [HTTP serving guide](https://ts.sdk.modelcontextprotocol.io/v2/serving/http) shows `createMcpHandler`, `toNodeHandler`, and the localhost host and origin guards. The dogfood note in the task is the source of the missing tools, the box-pack shape, the lesson loss, the pause, and the 97-versus-366 token gap. The byte/4 estimator stays the one already recorded in the Canon 1 entry.
- **Latest trends checked before choosing:** Yes, on 2026-11-27, before the install. Compared the v1 SDK `1.32.2` (maintenance, spec 2025-11-25, `StreamableHTTPServerTransport`) with the v2 server and client `2.4.0` (stable, spec 2026-07-28, `createMcpHandler`). v2 is the current line. A file lock from `node:fs` was compared with adding `proper-lockfile`; no lock package was added. `js-tiktoken` and `gpt-tokenizer` were not added; the Canon 1 entry already recorded that check.

## Head Plan and Tail Plan for the headless MCP slice

### Head Plan

- [x] Add `@visualizer/mcp` Streamable HTTP on `127.0.0.1`, with writes off by default, a JSON workspace file, and an end-to-end test that calls tools from a separate client process.
- [x] Register `start_build`, `resume_build`, `export_pulse_pack`, `import_pulse_pack`, and `promote_record`, and export `exportPulsePack`, `readPulsePack`, `recordsFromPack`, and `mergeLedger` from `@visualizer/core`.
- [x] Accept a `pulse-pack-v1` object that omits `ext`, compute a missing content hash, fall back to trace envelope fields, and keep the `tool-verified` hash check. Add a synthetic fixture.
- [x] Move `mergeAuxIntoTick` into core and call it from the page and from `runGuidedBuild`.
- [x] Keep ledger and lesson writes off the human-pause path. Count the serialized inject, drop duplicate entries when `inject` is set, and paginate ledger, lesson, and event-log reads.
- [x] Persist the local-write approval under `visualizer.webmcp.approval` and clear it when the toggle is off.

### Tail Plan

- [x] Update `docs/ARCHITECTURE-LAYERS.md`, `README.md`, `docs/CRITICAL-FLOWS.md`, `docs/TEST-SUITE.md`, `docs/decisions/004-headless-mcp.md`, and this file. Credit `@adaptate/utils` on the tool schemas. Leave the formal sync commit in place and update the formal note so it matches the aux ledger writes.
- [x] Update `.cursor/skills/verify-visualizer/` for the saved approval, the tool list, the promote behavior, and the headless server. Run `pnpm typecheck`, `pnpm test`, `pnpm test:critical-flows`, `pnpm test:mbt`, `pnpm verify:formal`, and `pnpm build`.
- [x] After review: merge ledger and pulse rows in `mergeAuxIntoTick`, shorten the file lock, and record the file mode, host refusal, and concurrent append in `docs/CRITICAL-FLOWS.md`.

## Headless MCP review fixes

- **Chosen:** Keep the `node:fs` `wx` lock. The lock file stores pid and `/proc/<pid>/stat` start time, and a waiter removes it only when that owner is dead. The lock wraps load, `mergeAuxIntoTick`, and save, including ledger and pulse rows by id. The workspace file and lock are mode `0600`. The parent directory is mode `0700`. `VISUALIZER_MCP_STATE` must resolve inside `VISUALIZER_MCP_STATE_ROOT` unless `VISUALIZER_MCP_ALLOW_STATE_PATH=1`.
- **Why:** A tick that landed from an older snapshot was dropping ledger appends, promotions, and pack imports. A lock held across the awaited tick blocked the other writer, and a 30 second age check could drop a live owner's lock. The workspace file is local state and should not be world-readable.
- **Basis:** The review on pull request 6. No new package. `/proc/<pid>/stat` field 22 is the process start time on Linux, which is the CI host. This was not a fresh library lookup.
- **Latest trends checked before choosing:** No new library was compared. The earlier entry already checked `proper-lockfile` and left the lock on `node:fs`. That choice stays.

## Mermaid diagram check

### Head Plan

- [x] Rename the reserved flowchart id `graph` to `neo4jGraph` and point the memory edge at that id.
- [x] Parse every Mermaid fence in `README.md` and `docs/**` with `mermaid.parse`, and fail CI `verify` when a diagram does not parse.

### Tail Plan

- [x] Add `pnpm docs:mermaid`, record it in `docs/TEST-SUITE.md` and this file, and run the local suite before pushing.

- **Chosen:** `mermaid@12.4.0` via `mermaid.parse`, with `jsdom@31.0.1` so DOMPurify has a window in Node. The script is `scripts/verify-mermaid.ts`, exposed as `pnpm docs:mermaid`. `@mermaid-js/mermaid-cli@12.2.0` was not added.
- **Why:** GitHub rejected the architecture diagram because a node id was the reserved word `graph`. `mermaid.parse` is the library's parser entry and reports that same error. In Node, DOMPurify's default export has no `addHook` until a document exists, so the script creates a jsdom window before importing mermaid. A browser render would also parse the diagram, and it would download Chromium on every CI run.
- **Basis:** Live research on 2026-11-27, before the packages were added. `npm view mermaid version` returned `12.4.0` (published 2026-11-27). `npm view @mermaid-js/mermaid-cli version` returned `12.2.0`. `npm view jsdom version` returned `31.0.1`. A local `mermaid.parse` call on the old diagram threw `Parse error on line 3` with `got 'GRAPH'`. The renamed diagram, and the other two fences in `docs/ARCHITECTURE-LAYERS.md`, parse.
- **Latest trends checked before choosing:** Yes, on 2026-11-27, before the install. Compared `mermaid` `12.4.0` (`mermaid.parse`) with `@mermaid-js/mermaid-cli` `12.2.0` (Puppeteer render). The library line is newer than the CLI line. The check uses the library parser.

## Dynamic catalog and agent snapshot

- **Chosen:** Stay on `@ui-sdk/react` and `@ui-sdk/core` `0.1.0-beta.17`. Wire `createAgent().snapshot()` into the cockpit snapshot and `createAgent().act()` with `allow` returning false, so a control press is refused. Fleet writes use a new bridge tool `act` that files a pending proposal by action id. `snapshot` is the read. `@visualizer/mcp` picks both up from `webMcpToolNames`. The map is an in-repo Zod catalog checked with `parse` from `@adaptate/core` and `zodToOpenAPISchema` from `@adaptate/utils` on the tool input. No `@json-render/core`, no `@a2ui/react`, no chat UI runtime. Proposals are aux rows. `mergeAuxIntoTick` keeps them. Measured on the sample fleet with `ceil(utf-8 bytes / 4)`: snapshot 704 tokens, accessibility listing 853, HTML serialization 1144.
- **Why:** XState 6 already owns the railway. A second UI runtime would own a tree of its own. The agent needs ids it can name, and the page needs a spec that rejects unknown components and executable props. The published ui-sdk line is still `0.1.0-beta.17`, which already exports `createAgent`. A newer GitHub release was not on npm. The token gap is the fleet surface only, not a full browser accessibility tree of another app.
- **Basis:** Live research on 2026-11-27, before the catalog was written. `npm view @ui-sdk/react version` and `npm view @ui-sdk/core version` both returned `0.1.0-beta.17`. [Connect an agent](https://ui-sdk.dev/docs/agents/connect-an-agent) and the [reference](https://ui-sdk.dev/docs/agents/connect-an-agent/reference) document `createAgent`, `snapshot`, `act`, and `registerTools`. The installed `agent.d.ts` matches that `act({ steps })` shape. `npm view @json-render/core version` returned `0.23.2` (updated 2026-11-19). [json-render schemas](https://json-render.dev/docs/schemas) describe a catalog plus a generative spec, and [its A2UI page](https://json-render.dev/docs/a2ui) shows a second message format. `npm view @a2ui/react version` returned `0.16.1`, with peer `zod` `^3.25.76`. [A2UI v1.0](https://a2ui.org/specification/v1.0-a2ui/) (updated 2026-06-08) adds envelopes, `@path` bindings, and function RPC. This repo is on Zod 4. The Uncle Bob note was read as the task link `https://x.com/unclebobmartin/status/2123401950305660969`. Token counts were printed from `measureCockpitSurface(createSampleWorkspace())` on this branch.
- **Latest trends checked before choosing:** Yes, on 2026-11-27, before the code. Compared staying on ui-sdk `0.1.0-beta.17` (npm current) with the GitHub pre-release `@ui-sdk/react@0.1.0-beta.19` from the same day, which npm did not list. Compared `@json-render/core` `0.23.2`, `@a2ui/react` `0.16.1` against A2UI 1.0, and a small in-repo Zod renderer. The in-repo renderer matched one surface and the Zod 4 already pinned here. No catalog package was added.

## Head Plan and Tail Plan for the dynamic catalog

### Head Plan

- [x] Add the sample fleet graph, cycle / hotspot / orphan / dead-edge analysis, and aux proposals that do not change `stateVersion` or the graph.
- [x] Validate one Zod catalog with `@adaptate/core` `parse`. Reject unknown components, bad props, and executable keys.
- [x] Expose `snapshot` and `act` on the WebMCP bridge and through `@visualizer/mcp`. Writes stay off until local approval.
- [x] Render the map in the cockpit from that spec. `createAgent().snapshot()` is included. `createAgent().act()` is refused.
- [x] Keep a proposal that lands while a build tick is awaiting, via `mergeAuxIntoTick`.

### Tail Plan

- [x] Update the architecture diagram, `README.md`, `docs/decisions/005-dynamic-ui-catalog.md`, `docs/CRITICAL-FLOWS.md`, `docs/TEST-SUITE.md`, and this file. Credit `@adaptate/core` and `@adaptate/utils`.
- [x] Update `.cursor/skills/verify-visualizer/` for the map. Leave the formal sync commit in place and note that proposals are aux.
- [x] Run `pnpm docs:mermaid`, `pnpm typecheck`, `pnpm test`, `pnpm test:critical-flows`, `pnpm test:mbt`, `pnpm verify:formal`, and `pnpm build`.

## Review repair for the fleet catalog

- **Chosen:** Stay on the in-repo Zod catalog and on `mergeAuxIntoTick`. The spec fed to the renderer contains pending proposals only, and only the newest rows that fit under 80 elements. `buildFleetSpec` returns that spec. `readCatalogSpec` is what rejects it. The page shows that rejection and stays mounted. Proposal rows on a finished tick come from the live ledger. `act` reports the pending row it just appended. A duplicate pending action, an unknown proposal id, and an already decided id are errors. Catalog text is checked after control characters, whitespace, and numeric or colon entities are folded. A key matching `/^on[A-Z]/` is refused. Approval still only appends a memory log entry and increments `logSeq`.
- **Why:** Decided rows were still counted toward the 80-element cap, and a throw during render hid the rejection. A build tick never edits proposals, so the tick copy was restoring `pending` over a live approval. The first row with a given action id was an older rejection.
- **Basis:** The review of `0263e96` and the current source in `packages/core/src/fleet/catalog.ts`, `propose.ts`, `state/merge-aux.ts`, and `webmcp/bridge.ts`. No new package.
- **Latest trends checked before choosing:** No new library was in question. The catalog choice above already compared ui-sdk, json-render, and A2UI on 2026-11-27.

## Vendored library source

- **Chosen:** `git subtree add --squash` for two read-only trees, and no new package. `repos/xstate` is tag `xstate@6.0.0-beta.5` (`04b26b8670ec6724279764579a74043fb83960da`), the version already in `@visualizer/core`. `repos/adaptate` is `main` (`af194e4182f2477622c53dbdfc9193b433e31de8`). After the squash, `du -sb` reported 11,436,534 bytes and 2,341 files for XState, and 4,439,222 bytes and 456 files for adaptate. Both stay under 150 MB, so the full trees stay. `repos/**` is a pnpm workspace negation, an ESLint global ignore, a TypeScript `exclude`, a Vitest `exclude`, a Vite watch ignore plus `server.fs.deny`, and a skip in `scripts/vendor-paths.ts` used by `scripts/verify-mermaid.ts`. Editor search, watcher, file tree, and auto-import skip `repos/**`. Application imports stay on `xstate`, `@adaptate/core`, and `@adaptate/utils`.
- **Why:** Coding agents read source more reliably than a snippet from the web. `node_modules` is a poor copy because published files are built and agents are steered away from ignored directories. A submodule needs an extra init step. Effect itself is not a dependency of this repo, so that repository is not vendored. XState `main` is still v5, so vendoring `main` would teach the wrong major. Beta.6 is newer than the package this repo typechecks, so the tree matches the import.
- **Basis:** Live research on 2026-11-28, before the subtree commands. `git ls-remote` on `github.com/statelyai/xstate` showed `xstate@6.0.0-beta.6` (`fd16fbccdfed9d8a6ff944522e1ba0eb28e21638`) as the newest v6 tag and as `refs/heads/next`. A depth-1 clone of `main` had `packages/core/package.json` version `5.33.4`. The beta.5 tag's core `package.json` version was `6.0.0-beta.5`. `git ls-remote` on `github.com/p10ns11y/adaptate` `refs/heads/main` was `af194e4182f2477622c53dbdfc9193b433e31de8`. The subtree method is the one in [The One Weird Git Trick](https://effect.website/blog/the-one-weird-git-trick-that-makes-coding-agents-more-effect-ive) (updated 11 May 2026). Workspace negation is the `!` glob in [pnpm-workspace.yaml](https://pnpm.io/10.x/pnpm-workspace_yaml). ESLint global ignores are an `ignores` object with no other keys ([configuration files](https://eslint.org/docs/latest/use/configure/configuration-files)). Vite `server.watch` is passed to the file watcher, and setting `server.fs.deny` replaces the default list ([server options](https://vite.dev/config/server-options.html)), so the published defaults were kept and `**/repos/**` was added.
- **Latest trends checked before choosing:** Yes, on 2026-11-28, before the commands. Compared a submodule, a subtree, and leaving agents on web search. Subtree won for the reason in that post: the files are in the clone with no init step. Compared vendoring Effect, and did not, because this repo does not import it. Compared XState `main` (5.33.4), `xstate@6.0.0-beta.6` on `next`, and `xstate@6.0.0-beta.5`. The installed beta.5 tag is the reference. No second state-machine library was added.

### Head Plan

- [x] Confirm the live XState v6 ref. Upstream `main` is 5.33.4. Vendor tag `xstate@6.0.0-beta.5` and adaptate `main` with `git subtree add --prefix=repos/<name> <url> <ref> --squash`.
- [x] Keep `repos/` out of the pnpm workspace, typecheck, lint, Vitest, the Vite build and dev server, and the Mermaid walk. Add `.vscode/settings.json` excludes for search, the watcher, the file tree, and auto-import.
- [x] Add the Vendored repositories section to `AGENTS.md`, with the squashed `git subtree pull` command for each tree.
- [x] Write `agent-patterns/xstate-v6.md` and `agent-patterns/adaptate.md` from the vendored source and tests, including v5 patterns to avoid.

### Tail Plan

- [x] Update `README.md` References, including `@adaptate/core` and `@adaptate/utils`, and note that the architecture diagram does not gain an edge. Record the decision in `docs/decisions/006-vendor-library-source.md`.
- [x] Append this entry, including whether the choice came from live research. Note in `docs/TEST-SUITE.md` that the check commands do not enter `repos/`.
- [x] Run `pnpm typecheck`, `pnpm test`, `pnpm test:critical-flows`, `pnpm test:mbt`, `pnpm verify:formal`, `pnpm build`, and `pnpm docs:mermaid`. Pull request body at or under 120 words.
- [x] rebase onto main and renumber ADRs before review.

## Docs front page

- **Chosen:** Keep the README diagram in Mermaid, parsed by the existing `pnpm docs:mermaid` (`mermaid@12.4.0`). Compress the cockpit screenshot with `oxipng` `10.2.1` at `-o 4 --strip safe`. No new package. No palette quantizer.
- **Why:** The README is a short visual front page. Mermaid is already what CI parses, so a second diagram tool would split the check. The screenshot is a UI capture with flat color and soft gradients. A lossless optimizer keeps the pixels. A palette reduction can band those gradients.
- **Basis:** The Mermaid parser is the one already recorded in the Mermaid diagram check above (`mermaid` `12.4.0`, `npm view` on 2026-11-27). oxipng: the [10.2.1 release](https://github.com/oxipng/oxipng/releases/tag/v10.2.1) and the [oxipng README](https://github.com/oxipng/oxipng) example `oxipng -o 4 --strip safe`. [Encode Wiki, PNG](https://encode.wiki/codecs/images/png) recommends oxipng for lossless recompression and pngquant when a palette is acceptable. [Image Load Lab, 18 Oct 2026](https://imageloadlab.com/oxipng-optimization-levels/) measured oxipng 10.2.1 and found `-o 2` did most of the work on screenshots, with `-o 4` a small extra saving. This asset is written once, so `-o 4` matches the oxipng README example.
- **Latest trends checked before choosing:** Yes, on 2026-11-28, before the screenshot was compressed. Compared oxipng 10.2.1 (lossless) with pngquant (palette, lossy). oxipng won for a cockpit capture. A newer Mermaid major was not adopted; CI already pins `12.4.0`. pnpm printed an upgrade notice to `12.23.0`; this step stays on the pinned `10.33.4`.

### Head Plan

- [x] Shorten `README.md` to one description line, one hero screenshot, one Mermaid diagram, the run command, links into `docs/`, and the `@adaptate/core` / `@adaptate/utils` credit. Remove the three SVG diagrams that only the README used.
- [x] Fold the lock table and neighbor notes into `docs/ARCHITECTURE-LAYERS.md`. Fix the memory facts in `docs/MEMORY-NEO4J.md` against `canPromote`. Light-trim decisions 001 and 002. Add the two rules to `AGENTS.md` and point `agent-patterns/` at the same read order.

### Tail Plan

- [x] Relative link check over `README.md`, `docs/**`, `AGENTS.md`, and `agent-patterns/**` (37 links, all resolved). `pnpm docs:mermaid` reports four diagrams.
- [x] Run `pnpm typecheck`, `pnpm test`, `pnpm test:critical-flows`, `pnpm test:mbt`, `pnpm verify:formal`, and `pnpm build`. Pull request body at or under 120 words.

## Restored SVG diagrams

- **Chosen:** Restore the three SVG files from `966ce02` with `git checkout 966ce02d50849a76014ba09723475266798b67fc -- docs/diagrams/`. Embed `architecture-cockpit.svg` and `pilot-flow.svg` in `README.md` with relative image paths. Embed `fallback-tiers.svg` in `docs/ARCHITECTURE-LAYERS.md` beside the three-tier lock. Keep `pnpm docs:mermaid` (`mermaid@12.4.0`) for the Mermaid fences that remain in `docs/`. No new package. No Mermaid CLI render step.
- **Why:** The owner asked to bring those drawings back. They are hand-drawn SVG, not Mermaid source, so a renderer would replace the picture. GitHub shows a committed SVG from a path relative to the Markdown file. The README stays a short front page: title, one line, the cockpit shot, two diagrams, then the run steps, docs links, and references.
- **Basis:** Live lookup on 2026-11-28, before the files were embedded. [GitHub Docs, basic writing and formatting syntax](https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax) says a relative image path is resolved from the current file, and a path that starts with `/` is from the repository root. [GitHub Docs, working with non-code files](https://docs.github.com/en/repositories/working-with-files/using-files/working-with-non-code-files) lists SVG among displayed image formats and says SVGs do not support inline scripting or animation. The restored files use an inlined system font stack and contain no script.
- **Latest trends checked before choosing:** Yes, on 2026-11-28, before the checkout was embedded. Compared three options. A Mermaid fence stays easy to edit and is what `pnpm docs:mermaid` parses, and it is the drawing PR #9 put on the README. [Boring Utils, 22 Oct 2026](https://boringutils.com/guides/charts-in-github-readme) says to commit an SVG or PNG and link it with a relative path when the picture must look the same in every viewer, and to keep Mermaid for a simple chart you edit as text. [MermaidViewer](https://mermaidviewer.net/guides/mermaid-in-github-markdown) describes exporting Mermaid to SVG when GitHub's Mermaid build lags. That export path was not used: these three files are the authored drawings named in the request, not a Mermaid export. Mermaid stays on the three fences in `docs/ARCHITECTURE-LAYERS.md`.

### Head Plan

- [x] Restore `docs/diagrams/architecture-cockpit.svg`, `docs/diagrams/pilot-flow.svg`, and `docs/diagrams/fallback-tiers.svg` from `966ce02`.
- [x] In `README.md`, replace the Mermaid flowchart with `architecture-cockpit.svg`, then `pilot-flow.svg`. Keep the title, the one-liner, `docs/hero-cockpit.png`, the run section, the docs links, and the `adaptate` credit.
- [x] Place `fallback-tiers.svg` beside the three-tier lock in `docs/ARCHITECTURE-LAYERS.md`.
- [x] Point the `laptop-1` sentence in `.cursor/skills/verify-visualizer/features/tier-fallback-local-model.md` at `docs/TECH-CHOICES.md`, where that host alias is written. Use the alias only.

### Tail Plan

- [x] Append this entry. Relative link and image check over `README.md`, `docs/**`, `AGENTS.md`, `agent-patterns/**`, and `.cursor/skills/**` (27 files, 50 relative links, 4 images, all resolved). `pnpm docs:mermaid` reports three diagrams.
- [x] Run `pnpm docs:mermaid`, `pnpm typecheck`, `pnpm test`, `pnpm test:critical-flows`, `pnpm test:mbt`, `pnpm verify:formal`, and `pnpm build`. Pull request body at or under 120 words. Do not edit `repos/`.

## Local library refs

- **Chosen:** Keep `repos/.gitkeep` as the only tracked path under `repos/`. Ignore `repos/*` except that file. `scripts/fetch-ref.sh` is bash with `set -euo pipefail`. One case table pins `xstate` to `https://github.com/statelyai/xstate` at tag `xstate@6.0.0-beta.5` and `adaptate` to `https://github.com/p10ns11y/adaptate` at branch `main`. The script runs `git clone --depth 1 --branch <ref>` into `${XDG_CACHE_HOME:-$HOME/.cache}/visualizer-refs/<lib>` and symlinks `repos/<lib>` to that directory. A second run exits 0 without cloning when that checkout is already on the pin and the symlink already points at it. No new package.
- **Why:** The tracked trees were 2,798 files and 15,875,756 bytes. The app imports `xstate`, `@adaptate/core`, and `@adaptate/utils`. CI never reads `repos/`. A cache clone exists only when a reader asks for it.
- **Basis:** Live lookup on 2026-11-28, before the script was written. [git-clone](https://git-scm.com/docs/git-clone) (manual text unchanged from 2.54.1 through 2.56.1; the command used here was git 2.43.0) says `--branch` accepts a tag and detaches HEAD, and `--depth` truncates history. [XDG Base Directory Specification 0.8](https://specifications.freedesktop.org/basedir/latest/) says `$XDG_CACHE_HOME` holds non-essential cached data, and an unset or empty value means `$HOME/.cache`. [ShellCheck 0.11.0](https://github.com/koalaman/shellcheck/releases/tag/v0.11.0) (2025-08-03) is the current release. This change ran that binary and the distro 0.9.0 binary; both exited 0.
- **Latest trends checked before choosing:** Yes, on 2026-11-28, before the script. Compared leaving the trees in git, a submodule, and a depth-1 clone in the XDG cache. The cache clone fits because a normal checkout and CI do not need the files. ShellCheck 0.11.0 over `bash -n` alone, because the script has to pass a current linter. pnpm stayed on the pinned `10.33.4`; the installer printed an upgrade notice to `12.23.0` and this step did not take it. No second state-machine library was added.

### Head Plan

- [x] Remove `repos/xstate` and `repos/adaptate` from the index. Track `repos/.gitkeep` only. Ignore every other `repos/` path.
- [x] Add executable `scripts/fetch-ref.sh` with the pin table, the depth-1 clone, and the symlink. An unknown lib or no argument prints usage on stderr and exits non-zero.
- [x] Point `AGENTS.md` at that script. Update the other docs that told readers to keep the trees in git. The CI workflow does not call the script.

### Tail Plan

- [x] Update `README.md` references, `docs/ARCHITECTURE-LAYERS.md`, `docs/TEST-SUITE.md`, `agent-patterns/xstate-v6.md`, `agent-patterns/adaptate.md`, and decisions 006 and 007. README and docs already name the host alias `laptop-1` or the loopback `127.0.0.1`.
- [x] Append this entry.
- [x] Run `pnpm docs:mermaid`, `pnpm typecheck`, `pnpm test`, `pnpm test:critical-flows`, `pnpm test:mbt`, `pnpm verify:formal`, and `pnpm build` on a tree whose `repos/` holds only `.gitkeep`. Each exited 0.

## Bare shell

- **Chosen:** Keep Vite `^7.1.3` with `@vitejs/plugin-react` `^5.0.2` and React `^19.1.1` for one empty screen. Do not move to Vite `8.4.0` in this step. Drop `@ui-sdk/react`, `@ui-sdk/core`, `perfect-freehand`, the font packages, and `neo4j-driver`. Keep `xstate@6.0.0-beta.5`, `@adaptate/core@3.0.0`, and `@adaptate/utils@3.0.0`. The screen schema is checked with `parse` from `@adaptate/core/result` and described with `zodToOpenAPISchema` from `@adaptate/utils`. Model-based paths still come from `getSimplePaths`.
- **Why:** The page is one render. The railway checks already run on XState 6. A bundler major, and the UI SDK, belong to later steps. The removed packages belonged to the screen this step deletes.
- **Basis:** Lookup on 2026-11-28, before the shell was written. `npm view vite version` returned `8.4.0`. `npm view react version` and `npm view react-dom version` returned `19.3.1`. [Vite 8.4](https://vite.dev/blog/announcing-vite8-4) (2026-11-26) and the [Getting Started](https://vite.dev/guide/) page still scaffold React with `pnpm create vite` and the `react-ts` template. The npm page listed `latest` as `8.4.0` and `previous` as `6.4.6`.
- **Latest trends checked before choosing:** Yes, on 2026-11-28, before the shell was written. Compared staying on the installed Vite 7 line, moving to Vite 8.4 (Rolldown, published 2026-11-26), and adding a new renderer. Vite 8.4 is current. This step keeps Vite 7 because the screen does not need the Rolldown build or the experimental SSR mode in that release. React 19.3.1 is current. The existing `^19.1.1` range already accepts it, and this step does not bump that range. ui-sdk stays out until a later step wires views.

### Head Plan

- [x] Delete the old screen, the MCP app, memory, fleet, brain, and the Neo4j compose file.
- [x] Retarget model-based paths and the lockstep onto the stand-in.
- [x] Render one empty screen and replace both critical-flow tests.

### Tail Plan

- [x] Rewrite the three short docs, the verification skills, and this entry.
- [x] Run `pnpm docs:mermaid`, `pnpm typecheck`, `pnpm test`, `pnpm test:critical-flows`, `pnpm test:mbt`, `pnpm verify:formal`, and `pnpm build`.

## Flow graph

- **Chosen:** Stay on `xstate@6.0.0-beta.5`. One `setup().createMachine` owns stage and mode with object transitions. `pnpm test:mbt` still generates paths with `getSimplePaths` from `xstate/graph` and checks them against `applyFlowEvent`. `getAdjacencyMap` lists every transition. `pnpm verify:formal` still runs `xstate validate` and `xstate test`, then `checkFlowGraph`. The path runner stays in this repo. The pin stays at `6.0.0-beta.5`.
- **Why:** The flow graph is a finite machine. The repo, `scripts/fetch-ref.sh`, and the formal command already run on beta.5. Beta.6 adds schema sampling, durable inspection, and rejection types this step does not use. `@xstate/test` walks paths with fast-check. This repo already executes the paths itself. Simple paths omit the two edges that return to the initial state. The adjacency map names those edges, and the test takes each one from a simple path that has reached its source.
- **Basis:** Lookup on 2026-11-28, before the machine was written. `npm view xstate dist-tags` reported `latest` `5.33.4` and `beta` `6.0.0-beta.6`. The [beta.6 release](https://github.com/statelyai/xstate/releases/tag/xstate%406.0.0-beta.6) (2026-11-27) lists those three additions. [Model-based testing](https://stately.ai/docs/xstate/v6/model-based-testing) documents `getSimplePaths`, `getAdjacencyMap`, and `@xstate/test` `testPaths`. [The agent guide](https://stately.ai/docs/xstate/v6/agents) documents `xstate test` reachability on supplied events. `npm view @xstate/test dist-tags` reported `beta` `2.0.0-beta.3`. The installed beta.5 graph run listed 58 transitions and 1002 simple paths, with 2 edges absent from those paths.
- **Latest trends checked before choosing:** Yes, on 2026-11-28, before the machine was written. Compared XState `5.33.4` (`latest`), `6.0.0-beta.6` (`beta`), and staying on `6.0.0-beta.5`. Compared `@xstate/test@2.0.0-beta.3` plus fast-check with the in-repo `getSimplePaths` runner. No second state-machine library was added. pnpm printed an upgrade notice to `12.23.0`. This step stays on the pinned `10.33.4`.

### Head Plan

- [x] One machine owns stage and mode, with Start, Pause, Stop, and the mode toggle.
- [x] The event log starts empty and records only events the machine takes.
- [x] Formal checks and model-based paths target this machine.

### Tail Plan

- [x] Update the three short docs, both verification skills, this entry, and the formal sync commit.
- [x] Save `step-2-wide` and `step-2-narrow`.

## View map on ui-sdk

- **Chosen:** `@ui-sdk/react` and `@ui-sdk/core` pinned to `0.1.0-beta.19`, with a pnpm override so both resolve to that version. React stays on `^19.1.1`. `@types/react` is `19.3.3` and `@types/react-dom` is `19.3.0`. The view map lives in `@visualizer/core` and names `stage-mark`, `button`, and `collapsible`. The web app renders those with `Button` and `Collapsible` from `@ui-sdk/react`, plus one `definePrimitive` whose controlled key is `stage`. `createAgent({ allow })` runs before render. `registerTools` publishes `snapshot`, `act`, and `query` when `document.modelContext.registerTool` is a function. The same allow list is component actions only, and it refuses `stage-mark`. When `registerTool` is missing, the page calls the bridge methods. Starter CSS from `@ui-sdk/core/web.css` is not imported.
- **Why:** The library renders component behavior. It does not map `(mode, stage)` to a layout, so that map stays here. Beta.19 is the version this step names, and it is the current `beta` dist-tag. The peer floor is React 19 and `@types/react` `>=19.2.10`. A page-sized primitive would hide the shipped components. `snapshot` reads keys listed in `controlled`, so `stage` is one of those keys and the primitive lists no actions. The later panel is a collapsible, present only for `advanced`. Leaving the starter stylesheet out keeps the screen's own overflow rules.
- **Basis:** Lookup on 2026-11-28, before the packages were added. `npm view @ui-sdk/react dist-tags` reported `latest` `0.1.0-beta.17` and `beta` `0.1.0-beta.19` (published `2026-11-27T21:24:54.863Z`). The same tags and time held for `@ui-sdk/core`. `npm view @ui-sdk/react@0.1.0-beta.19 peerDependencies` reported `react` `>=19`, `react-dom` `>=19`, `@types/react` `>=19.2.10`, and `@ui-sdk/core` `^0.1.0-beta.19`. `npm view react version` and `npm view react-dom version` returned `19.3.1`. `npm view @types/react version` returned `19.3.3`. `npm view @types/react-dom version` returned `19.3.0`, and `@types/react-dom@19.3.0` peers `@types/react` `^19.3.0`. `@types/react@19.2.10` exists. `@types/react-dom@19.2.7` peers `@types/react` `^19.2.0`. [Define a Primitive](https://ui-sdk.dev/docs/core/kernel/define-a-primitive) documents `definePrimitive`, `controlled`, and `createParts`. [Agent reference](https://ui-sdk.dev/docs/agents/connect-an-agent/reference) documents `createAgent`, `snapshot`, `act`, `query`, and `registerTools`, and says custom snapshot keys come from `controlled`. [WebMCP](https://ui-sdk.dev/docs/agents/connect-an-agent/webmcp) says registration does nothing without `document.modelContext.registerTool`. The React component list at [ui-sdk for React](https://ui-sdk.dev/docs/react/llms.txt) names `Button` (`@ui-sdk/react/button`) and `Collapsible` (`@ui-sdk/react/collapsible`).
- **Latest trends checked before choosing:** Yes, on 2026-11-28, before the install. Compared the npm `latest` tag `0.1.0-beta.17` with the `beta` tag `0.1.0-beta.19`. Beta.19 is the newer published line and the pin this step requires. Compared `@types/react` `19.2.10` (the peer floor) with `19.3.3` (current) paired with `@types/react-dom` `19.3.0`. The current pair satisfies `>=19.2.10`. React `19.3.1` is current. The existing `^19.1.1` range already accepts it, and this step does not bump that range. No second component runtime was added. The installer printed an upgrade notice to pnpm `12.23.0`. This step stays on the pinned `10.33.4`.

### Head Plan

- [x] One typed spec for every mode and stage. Advanced adds a later panel.
- [x] One `stage-mark` primitive exposes `stage` to `snapshot`.
- [x] `createAgent` and `registerTools` expose `snapshot`, `act`, and `query`. Without `registerTool`, call the bridge.

### Tail Plan

- [x] Update the three short docs, the verification skill, this entry, and the screen shots.
- [x] Leave the formal sync commit where it is.

## Asking preview and gap cards

- **Chosen:** Stay on `@ui-sdk/react` and `@ui-sdk/core` `0.1.0-beta.19`. Questions use `RadioGroup` from `@ui-sdk/react/radio` with `Field` from `@ui-sdk/react/field`. Each what answer has one wireframe in `packages/core/src/ask/templates.ts`, drawn with `Toolbar`, `Tabs`, `Input`, `Button`, `Separator`, and `Meter` from the same package. Gap rules live in `packages/core/src/ask/gaps.ts`. `openGaps(answers, design)` is a pure function. An ask mark exposes the encoded answers and open gaps on the existing `snapshot` and `query` bridge. No rules package and no form package were added.
- **Why:** The pinned component line already covers a single choice and the wireframe parts. The gap list is a closed table, so a second rules runtime would only reinterpret it. Design is an argument now so a later edit can settle a decision without changing the function. Answers are not flow-graph events, so they do not write log lines.
- **Basis:** Lookup on 2026-11-28, before the files were added. `npm view @ui-sdk/react dist-tags` reported `latest` `0.1.0-beta.17` and `beta` `0.1.0-beta.19` (published `2026-11-27T21:24:54.863Z`). [Radio](https://ui-sdk.dev/docs/react/components/radio) documents `RadioGroup`, `value`, and `onValueChange`. [Toolbar](https://ui-sdk.dev/docs/react/components/toolbar), [Tabs](https://ui-sdk.dev/docs/react/components/tabs), [Input](https://ui-sdk.dev/docs/react/components/input), [Separator](https://ui-sdk.dev/docs/react/components/separator), and [Meter](https://ui-sdk.dev/docs/react/components/meter) document the parts the templates render. [Agent reference](https://ui-sdk.dev/docs/agents/connect-an-agent/reference) says `snapshot` exposes keys named in `controlled`.
- **Latest trends checked before choosing:** Yes, on 2026-11-28, before the code. Compared staying on ui-sdk `0.1.0-beta.19` with npm `latest` `0.1.0-beta.17`. Beta.19 is the newer published line and the pin already in the app. Compared `json-rules-engine` `7.3.1` and `react-hook-form` `7.92.0` with the in-repo table and the radio group already in the pinned package. No new package was added. pnpm printed an upgrade notice to `12.23.0`. This step stays on the pinned `10.33.4`.

### Head Plan

- [x] Four preset questions, one wireframe for each what answer, and gap cards from `openGaps`.
- [x] Answers stay off the event log. Snapshot and query read the answers and the open gaps.

### Tail Plan

- [x] Update the three short docs, the verification skill, this entry, and the screen shots.
- [x] Leave the formal sync commit where it is. The stored-log cap later moved that commit, recorded below.

## Review fixes on the asking screen

- **Chosen:** `vitest` `3.2.7` in `apps/web` and `@visualizer/core`. A pnpm override pins `tinypool` to `2.2.0`. `puppeteer-core` is `25.19.0`. The stored log keeps 200 lines. Settings is a `React.lazy` module and, under 720px, a bottom sheet. The library-checkout check is `isLibraryCheckoutPath`.
- **Why:** `vitest` `3.2.7` still declares `tinypool` `^1.1.1`, so the override is what moves that package. `puppeteer-core` `25.19.0` drops the unpatched archive helper the screen capture still needs. The dialog is absent until it opens, so it leaves the first chunk. The asking preview stays in that chunk because it is the first screen.
- **Basis:** Lookup on 2026-11-28. `npm view vitest@3.2.7 dependencies.tinypool` returned `^1.1.1` (modified `2026-11-25T11:52:10.408Z`). `npm view puppeteer-core version` returned `25.19.0`. `npm view tinypool version` returned `2.2.0`. `npm view vitest version` returned `5.1.2`.
- **Latest trends checked before choosing:** The pin lookup ran before install: `vitest@3.2.7` still depends on `tinypool` `^1.1.1`, `tinypool` current was `2.2.0`, and `puppeteer-core` current was `25.19.0`. `npm view vitest version` was read again on 2026-11-28 while writing this entry and returned `5.1.2`. That later read did not move the pin. The suite and the advisory floor are the 3.2 line. No new package was added. pnpm printed an upgrade notice to `12.23.0`. This step stays on the pinned `10.33.4`.

## Stored snapshot

- **Chosen:** Build the next snapshot with `flowMachine.resolveState`. The value is the stored stage, motion, and mode. The event log is not replayed.
- **Why:** The stored log keeps 200 lines. Replaying that ring from the initial state drops the events that fell off, so the next transition disagrees with the stored mode.
- **Basis:** Lookup on 2026-11-28, before the function was rewritten. `resolveState({ value })` is declared on `StateMachine` in the installed `xstate@6.0.0-beta.5` file `dist/declarations/src/StateMachine.d.ts`. `initialTransition` and `transition` stay the pure tuple API already used here.
- **Latest trends checked before choosing:** No new package. The pin stays `xstate@6.0.0-beta.5`. A second state library was not compared for this fix.

## Edit layer and tool choices

- **Chosen:** Stay on `@ui-sdk/react` and `@ui-sdk/core` `0.1.0-beta.19`. Free movement uses `createMove` from `@ui-sdk/core` inside one `wire-board` primitive: pointer drag and Alt with an arrow. Tool picks use `ToggleGroup` with `multiple` from `@ui-sdk/react/toggle`. The edit view and the tools view load with `React.lazy`. No new package.
- **Why:** The pinned line already moves a free position with the pointer and the keyboard, and it already presses a set of toggles. A drop-target kit would sort items instead of placing them. The first screen is still asking, so the move behavior stays out of that chunk. The move hint and the tool picker sit under the questions, and the preview keeps the height. Design edits and tool picks stay component actions on the same allow callback. The read-only marks stay refused.
- **Basis:** Lookup on 2026-11-28, before the edit layer was written. `npm view @ui-sdk/react dist-tags` and `npm view @ui-sdk/core dist-tags` both reported `latest` `0.1.0-beta.17` and `beta` `0.1.0-beta.19`. [Dragging and Resizing](https://ui-sdk.dev/docs/core/behaviors/direct-manipulation) documents `createMove`, pointer drag, and Alt with an arrow. The published `0.1.0-beta.19` type `createMove` matches that page, including `pointerdown` past a drag threshold and `keydown` for Alt with an arrow. `ToggleGroup` `multiple` is the published option on `@ui-sdk/react@0.1.0-beta.19` `dist/toggle.d.ts`. `npm view @dnd-kit/react version` returned `0.5.3`.
- **Latest trends checked before choosing:** Yes, on 2026-11-28, before the code. Compared staying on ui-sdk `0.1.0-beta.19` with npm `latest` `0.1.0-beta.17`. Beta.19 is the newer published line and the pin already in the app. Compared `@dnd-kit/react` `0.5.3` (package page updated 2026-10-31), which places items on drop targets, with `createMove`, which places a free point. `createMove` is the fit, and it is already in the pin. No new package was added. pnpm printed an upgrade notice to `12.23.0`. This step stays on the pinned `10.33.4`.

### Head Plan

- [x] Select, move, and open a page. Gap cards follow the design.
- [x] Tool presets are recorded and can be left unpicked.
- [x] Snapshot and query read the design and the picks. Edits use the allow callback.

### Tail Plan

- [x] Update the three short docs, the verification skill, this entry, and the screen shots.
- [x] Leave the formal sync commit on the stored-snapshot record. This step does not move it again.

## Export handoff

- **Chosen:** No new package. `handoffJson` builds one JSON object with `JSON.stringify`. Copy uses `navigator.clipboard.writeText`. Download uses a `Blob` and `URL.createObjectURL` when that function exists, otherwise a `data:` URL, then an anchor with the `download` attribute. The done view is a `handoff` node in the existing view map. The JSON is a controlled string on a read-only handoff mark, so `snapshot` and `query` read it and `act` does not gain a path. The coverage check walks `flowMachine.states` for stage and mode and fails when `viewMap` has no spec for a pair. `settled` is cleared in `designAfterWhat`, the same path that drops the previous template. `@ui-sdk/react` and `@ui-sdk/core` stay on `0.1.0-beta.19`. `xstate` stays on `6.0.0-beta.5`. Vitest stays on `3.2.7`.
- **Why:** The handoff is the answers, the design, and the tool choices already on the page. A save-picker library and a model client would add a call this step must not make. The view check has to name pairs from the flow graph, which the machine already lists. The pinned component line has no copy or download part.
- **Basis:** Lookup on 2026-11-28, before the handoff was written. `npm view @ui-sdk/react dist-tags` and `npm view @ui-sdk/core dist-tags` both reported `latest` `0.1.0-beta.17` and `beta` `0.1.0-beta.19` (react modified `2026-11-27T21:24:55.241Z`). The React component list at [ui-sdk for React](https://ui-sdk.dev/docs/react/llms.txt) has no copy or download component. [Clipboard.writeText](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard/writeText) writes a string in a secure context and has been widely available since March 2020. The [`download` attribute](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/a#download) treats a same-origin `blob:` or `data:` URL as a file save and has been widely available since July 2015. `npm view file-saver version` returned `2.0.5` (modified `2024-11-17`). `npm view browser-fs-access version` returned `0.39.0` (modified `2026-11-17`). `npm view xstate dist-tags` still reported `beta` `6.0.0-beta.6` and `latest` `5.33.4`. `npm view vitest version` returned `5.1.2`.
- **Latest trends checked before choosing:** Yes, on 2026-11-28, before the code. Compared `file-saver` `2.0.5`, `browser-fs-access` `0.39.0`, and the native clipboard plus `download` attribute. The native pair copies and downloads without a network call, which is the constraint. The save-picker package is newer and was not added. Compared ui-sdk `latest` `0.1.0-beta.17` with `beta` `0.1.0-beta.19`. Beta.19 is the newer published line and the pin already in the app. XState `6.0.0-beta.6` and Vitest `5.1.2` were not adopted. The flow graph and the test runner stay on the pins from the earlier entries. pnpm printed an upgrade notice to `12.23.0`. This step stays on the pinned `10.33.4`.

### Head Plan

- [x] One JSON at done. The model field is `"unset"` or the chosen id. Copy and download make no network call.
- [x] Every flow-graph mode and stage has a view, or the test fails.
- [x] `settled` clears when what changes. Snapshot and query read the export.

### Tail Plan

- [x] Update the three short docs, the verification skill, this entry, and the screen shots.
- [x] Leave the formal sync commit where it is. This step does not change the covered transitions.

## Liturgy toolchain

- **Chosen:** `dtolnay/rust-toolchain@1.100.0` with `rustfmt` and `clippy` for `J_liturgy`. Edition stays `2024`. The crate stays std-only. `sources.tsv` lists the external records. The index golden is those records.
- **Why:** The action ref `1.100.1` is not a branch in that repository, so the job cannot start. `1.100.0` is a real ref. `@stable` also resolves and would move under the job.
- **Basis:** Live lookup on 2026-11-28, before the pin change. `git ls-remote --heads https://github.com/dtolnay/rust-toolchain.git` listed `refs/heads/1.100.0` (`d5e4d57b030548f435d0befec15ff413a2c60eff`) and `refs/heads/stable` (`39008827e6b4319a349e9a42dfc90579dd25f1ca`). It listed no `refs/heads/1.100.1`. The [action README](https://github.com/dtolnay/rust-toolchain) says the `@rev` selects the toolchain, and the example `dtolnay/rust-toolchain@1.89.0` is the same form as `@1.100.0`.
- **Latest trends checked before choosing:** Yes, on 2026-11-28, before the workflow edit. Compared `@1.100.1` (no ref), `@1.100.0` (ref exists), and `@stable` (ref exists, floats). `@1.100.0` is the newest listed 1.100 ref that the action can check out.

### Head Plan

- [x] Merge `origin/main` (`c47f673`) into the liturgy branch with a merge commit. The diff against `main` is the crate, its workflow, and these docs.
- [x] Pin `J_liturgy` to `dtolnay/rust-toolchain@1.100.0`.
- [x] Place liturgy under `flowMachine` and the `(mode, stage)` view map in `docs/ARCHITECTURE-LAYERS.md`.

### Tail Plan

- [x] Record this lookup. Note `J_liturgy` in `docs/TEST-SUITE.md`.
- [x] Keep the pull request body at or under 120 words. Leave the formal sync commit in place.

## Liturgy eval 1

- **Chosen:** Liturgy parses `machineToJSON(flowMachine)` with a std JSON reader and walks the parallel stage and mode regions. The oracle is `getAdjacencyMap` on the same machine, written to `packages/liturgy/fixtures/main/oracle.tsv`. Six fault fixtures are generated from that JSON. `J_liturgy_eval` fails when a fresh export differs from those files. `serde_json` 1.0.154 was not added.
- **Why:** The check has to read the machine that is already in the repo and still pass `cargo test --locked` with `CARGO_NET_OFFLINE=true`. The adjacency map is the XState graph the model-based run already counts.
- **Basis:** Lookup on 2026-11-28, before the walker. The installed `xstate@6.0.0-beta.5` file `docs/serialization.md` says `machineToJSON(machine)` returns the JSON definition and does not throw. The same sentence is in the [v6 migration note](https://github.com/statelyai/xstate/blob/xstate@6.0.0-beta.5/docs/xstate-v5-to-v6.md) for that tag. [Model-based testing](https://stately.ai/docs/xstate/v6/model-based-testing) documents `getAdjacencyMap` (page fetched 2026-11-28, HTTP 200). `https://crates.io/api/v1/crates/serde_json` reported `max_stable_version` `1.0.154`, updated `2026-10-11`.
- **Latest trends checked before choosing:** Yes, on 2026-11-28, before the parser. Compared `serde_json` `1.0.154` with a std reader. The crate is current and was left out so the offline job does not fetch it. The walker follows the serialized targets already produced by `machineToJSON` on `6.0.0-beta.5`.

### Head Plan

- [x] Walk `flowMachine` and compare states and transitions with the XState adjacency map.
- [x] Require a view for every mode and stage. Flag the six fixtures. Keep ten runs byte-identical and under 1s on unmodified main.

### Tail Plan

- [x] Write `docs/evidence/liturgy-eval-1.md` with the table and one diagram. Note `J_liturgy_eval` in `docs/TEST-SUITE.md`.
- [x] Leave the formal sync commit in place. This step does not change the covered transitions.

## Rust toolchain file

- **Chosen:** A repo-root `rust-toolchain.toml` with `channel = "1.100.0"` and components `rustfmt` and `clippy`. `J_liturgy` stays on `dtolnay/rust-toolchain@1.100.0`.
- **Why:** The file is the pin rustup reads in the working tree. It matches the CI ref that already resolves.
- **Basis:** Lookup on 2026-11-28, before the file was added. [The toolchain file](https://rust-lang.github.io/rustup/overrides.html#the-toolchain-file) (fetched that day, HTTP 200) shows `rust-toolchain.toml` with `[toolchain]`, `channel`, and `components`.
- **Latest trends checked before choosing:** Yes, on 2026-11-28, before the file. Compared the rustup file with the existing action pin `@1.100.0`. Both name the same release. `@stable` still floats and was left unused.

### Head Plan

- [x] Add `rust-toolchain.toml` at `1.100.0` with `rustfmt` and `clippy`.

### Tail Plan

- [x] Record this lookup. Leave the formal sync commit in place.

## D1 tokens, gems, and type

- **Chosen:** Static `@fontsource/inter`, `@fontsource/newsreader`, and `@fontsource/jetbrains-mono` at `5.3.0`, Latin woff2 only, `font-display: swap`. Preload Inter 500 and Newsreader 500. Colour lives in `packages/core/src/view/tokens.ts` and is copied to `apps/web/src/tokens.css`. Contrast is computed in the token test. Question chips are one `definePrimitive` of `createRovingFocus` and `createSelection` on the pinned `@ui-sdk/core` `0.1.0-beta.19`. No motion package. Settings stays lazy.
- **Why:** The approved type list is six static Latin files, about 160 kB, not a variable file. The published radio checks on Space and leaves Enter for the form, so the chip cannot be that radio. Teal is the only fill. Gems mark the stage, the actor, and an open decision. Burst values are tokens only.
- **Basis:** Lookup on 2026-11-28, before the packages were added. `npm view @fontsource/inter version` returned `5.3.0`. `npm view @fontsource-variable/inter version` returned `5.3.0`. `npm view` license for Inter, Newsreader, and JetBrains Mono returned `OFL-1.1`. [Fontsource install](https://fontsource.org/docs/getting-started/install) prefers a variable file when many weights are used. [Subsets](https://fontsource.org/docs/getting-started/subsets) and [preload](https://fontsource.org/docs/getting-started/preload) describe Latin files and `font-display: swap`. `npm view @ui-sdk/react dist-tags` reported `latest` `0.1.0-beta.17` and `beta` `0.1.0-beta.19`. [Radio](https://ui-sdk.dev/docs/react/components/radio) says Space checks and Enter never checks. [Roving focus](https://ui-sdk.dev/docs/core/behaviors/focus) and [selection](https://ui-sdk.dev/docs/core/behaviors/selection) are the compose API already in that pin.
- **Latest trends checked before choosing:** Yes, on 2026-11-28, before the font install. Compared `@fontsource-variable/inter` `5.3.0` with the six static Latin files named in the design system. The variable package is the current Fontsource recommendation for many weights. This step stays on the static files because the approved list and the weight budget name those six files. Compared ui-sdk `latest` `0.1.0-beta.17` with `beta` `0.1.0-beta.19`. Beta.19 is the newer published line and the pin already in the app. No animation library was added. pnpm printed an upgrade notice to `12.23.0`. This step stays on the pinned `10.33.4`.

### Head Plan

- [x] Tokens, contrast, self-hosted Latin fonts, shell primitives, and realistic template data.

### Tail Plan

- [x] Checks green. Main script 622860 bytes. Six font files 139012 bytes. Screenshots under `docs/evidence/d1/`.
- [x] Leave the formal sync commit where it is. This step does not change the covered transitions.

The three README diagrams are hand-written SVG in the paper, tint, and gem colours. No diagram package was added. The previous copies were read from git at `58ad12d^`. They had no host name, username, filesystem path, or personal data. Opportunity Finder wording, speak, sketch, Greenhouse, and Ashby do not describe this screen, so they are not in the redraw. After `origin/main` moved to `a86b576`, the Tier 1 label links to `packages/liturgy`, and the README docs list links to `packages/liturgy/README.md`. No new package. The design reference line now names the Framer site generator and links to `https://www.framer.com/`. The preview frame fills its column. Editing and choosing tools use the same two-column grid as asking. `pnpm tokens:write` copies `tokenCss()` into `apps/web/src/tokens.css`. No new package.

## D2 narrow stepper and Chromium checks

- **Chosen:** `@playwright/test` `1.65.1` with Chromium only, and `@axe-core/playwright` `4.14.1`. CPU throttle stays on CDP `Emulation.setCPUThrottlingRate`. The new jobs install Chromium with `pnpm exec playwright install --with-deps chromium`. Artifact upload uses `actions/upload-artifact@v7.0.2`. The existing `verify` job is unchanged. No motion package.
- **Why:** The approved check list names Playwright Chromium, `emulateMedia`, axe A/AA, and CDP throttle at 1× and 6×. The app already has Vitest and jsdom. Those stay for the unit and critical-flow runs. Puppeteer stays on the screen-driving script. The frame job records a no-motion baseline and reruns once.
- **Basis:** Lookup on 2026-11-28, before the packages were added. `npm view @playwright/test dist-tags` returned `latest` `1.65.1` and `next` `1.66.0-alpha-2026-11-28`. `npm view @axe-core/playwright version` returned `4.14.1`, published 2026-11-24, with peer `playwright-core >= 1.0.0`. [Playwright browsers](https://playwright.dev/docs/browsers) says each release needs `playwright install`, and `--with-deps` installs system libraries. [Playwright CI](https://playwright.dev/docs/ci) says to install browsers in the job, set workers to 1, and skip a browser cache because the restore is about as slow as the download. [CDPSession](https://playwright.dev/docs/api/class-cdpsession) is the raw protocol session. [Emulation.setCPUThrottlingRate](https://chromedevtools.github.io/devtools-protocol/tot/Emulation/#method-setCPUThrottlingRate) is the throttle call. `actions/upload-artifact` `v7.0.2` was the current release on 2026-11-28.
- **Latest trends checked before choosing:** Yes, on 2026-11-28, before install. Compared Playwright `1.65.1` with the `1.66.0` alpha from the same day, with the Vitest browser mode, and with the Puppeteer copy already in this repo. The stable Playwright line matches the check list. The alpha does not. Vitest stays on the jsdom runs. Compared `@axe-core/playwright` `4.14.1` with the `4.14.2` pre-release. The published `4.14.1` is the one that installed. Compared `actions/upload-artifact` `v4` with `v7.0.2`. The new upload steps use `v7.0.2`. Checkout, pnpm, and Node stay on the `v4` pins already in `verify`.

### Head Plan

- [x] Narrow stepper, bottom row, Chromium matrix, and the no-motion frame baseline.

### Tail Plan

- [x] Screenshots under `docs/evidence/d2/`. The wide frame matches the previous step. Forty samples, two frames each. Max ack 33.9 ms at 1× and 37.7 ms at 6×. Max frame 30.9 ms at 1× and 29.8 ms at 6×. Axe A/AA is empty.
- [x] Leave the formal sync commit where it is. This step does not change the covered transitions.

## D2 narrow column

- **Chosen:** The screen stays on the CSS already in `apps/web/src/styles.css`. On a narrow asking screen the frame is `flex: 1 1 auto` with `min-height: 0`, and the question and the gap row stay `flex: none`. The gap row is a sibling of the frame, so the column reads frame, question, gaps. The frame job reads the committed baseline and allows 40 ms on ack and on the longest frame. It writes the fresh samples only under the test output, and it does not replace the committed file. No layout package.
- **Why:** A filled preview was pushing the current question below the 844 px window, and the empty frame left a tall empty band above the bar. `flex-grow` assigns the free space to the frame. The 8000 ms ack bound was far above the recorded samples. The committed file is the comparison, and a 40 ms allowance covers the spread already seen on the design-motion job (the largest ack delta there was 26.4 ms).
- **Basis:** Lookup on 2026-11-28, before the column change. [flex-grow](https://developer.mozilla.org/en-US/docs/Web/CSS/flex-grow) (fetched that day, HTTP 200) says the property assigns positive free space in the flex container, and it points at CSS Flexible Box Layout Module Level 1. The timing spread is the design-motion artifact from pull request run `46199173979`: committed max ack 37.7 ms, that job's max ack 54.8 ms. On pull request run `46201724425` verify took 44 s (23:27:59Z–23:28:43Z) and the workflow took 112 s (23:27:58Z–23:29:50Z), so the design jobs add 68 s past verify. design took 109 s and design-motion took 61 s.
- **Latest trends checked before choosing:** Yes, on 2026-11-28, before the edit. Compared a layout package with the flex already on the frame. Flex stays. Playwright stays on `1.65.1`. No new package was added.

### Head Plan

- [x] The frame takes the leftover height. The question stays in the window on every narrow step, empty and filled. Focus returns to Next or the current question.

### Tail Plan

- [x] The design checks assert the question box. The frame job diffs the committed baseline. Clips wait on the stage line. The measured design-job cost is 68 s past verify.
- [x] Leave the formal sync commit where it is. This step does not change the covered transitions.

## D3 motion, gems, and agent pacing

- **Chosen:** `react` and `react-dom` pinned at `19.3.1`, with the `<ViewTransition>` component and `addTransitionType` that landed in that release. Motion stays on CSS, that component, and one WAAPI helper. No animation package. `@ui-sdk/react` stays on `0.1.0-beta.19`.
- **Why:** The motion list names shared element transitions, a 380 ms stage change, and bursts of transform and opacity. React 19.3 draws those transitions from the same render as the state change. The ui-sdk peer range already accepts it, so the pin does not need a fork. An animation package would add weight for the same three properties.
- **Basis:** Lookup on 2026-11-28, before the pin. `npm view react version` and `npm view react-dom version` both returned `19.3.1`. `npm view react dist-tags` reported `latest` `19.3.1`, `canary` `19.3.0-canary-edae846a-20261125`, and `experimental` `0.0.0-experimental-edae846a-20261125`. The installed `@ui-sdk/react@0.1.0-beta.19` peer range is `react >= 19` and `react-dom >= 19`. [ViewTransition](https://react.dev/reference/react/ViewTransition) and the [19.3 release](https://react.dev/blog/2026/09/09/react-19-3) describe `addTransitionType` inside `startTransition`. `pnpm typecheck` passed on `19.3.1` with that ui-sdk pin.
- **Latest trends checked before choosing:** Yes, on 2026-11-28, before the pin. Compared React `latest` `19.3.1` with the same-day canary and with the `19.1.1` range already in the app. `19.3.1` is the current stable line and the one that carries view transitions. The canary is newer and not the pin. Compared adding an animation package with staying on CSS and WAAPI. The package was declined. The ui-sdk pin stayed, because its peer range already includes `19.3.1`.
- **Template change:** A `what` change keeps the chip update urgent and plays the rose-quartz wash in CSS. A view-transition update on that same change was reverting the question row under the next key, so the shared frame name stays for stage changes and the template change does not start one.
- **CI cost:** On pull request run `46208161887` verify took 31 s (00:48:34Z–00:49:05Z) and the workflow took 192 s (00:48:32Z–00:51:44Z), so the design jobs add 161 s past verify. design took 190 s and design-motion took 131 s.
- **Bundle:** The main script is about 11.7 kB larger. Measured on `5e59e97` it is 625.64 kB, and on this step it is 637.37 kB, a difference of 11.73 kB.

## Design job split and Playwright browser cache

- **Chosen:** The design job runs `wide`, `narrow`, and `clips` as a matrix. Each leg runs one Playwright project. `actions/cache@v4` stores `~/.cache/ms-playwright` under a key of the runner OS plus the `@playwright/test` version read from `package.json`. `playwright install --with-deps chromium` still runs on every leg. `verify` and `design-motion` stay as they are. `pnpm test:design` still runs the three projects together on a machine.
- **Why:** The three projects do not share page state, so they can run beside each other. The version in the cache key follows the Playwright note to key the browser directory on the Playwright version. System libraries are not in that directory, so the install step stays. A newer cache action would move this workflow off the `v4` pin already used by checkout and setup-node.
- **Basis:** Lookup on 2026-11-29, before the workflow edit. [Playwright CI](https://playwright.dev/docs/ci) says browser caching is usually not worth it, and, when used, the cache key is a hash of the Playwright version. The browser directory on Linux is `~/.cache/ms-playwright`. `gh api repos/actions/cache/releases/latest` returned tag `v6.1.0`, published `2026-06-26`. This workflow already pins `actions/checkout@v4` and `actions/setup-node@v4`. `@playwright/test` in `package.json` is `1.65.1`.
- **Latest trends checked before choosing:** Yes, on 2026-11-29, before the edit. Compared `actions/cache@v6.1.0` with `actions/cache@v4`, and compared a single design job with a three-project matrix. `v6.1.0` is the current release and was not taken, so the new step stays on the `v4` pin already in this workflow. The matrix was taken. The Playwright page's advice against caching was read and the cache was still added, with the install step left in place so the system libraries are present.
- **Main, before this change:** Push run `46213979587` on `60e9e83` took 179 s (02:03:18Z–02:06:17Z). design took 176 s (02:03:20Z–02:06:16Z): the browser install was 19 s and `pnpm test:design` was 141 s. verify took 38 s (02:03:20Z–02:03:58Z). design-motion took 109 s (02:03:21Z–02:05:10Z).
- **Cold head:** Push run `46215183470` on `9f2391b` took 126 s (02:18:36Z–02:20:42Z). The key `Linux-playwright-1.65.1` was not found. wide took 122 s (install 34 s, tests 63 s), narrow took 101 s (install 19 s, tests 66 s), and clips took 71 s (install 18 s, tests 32 s). clips saved the key. verify took 36 s. design-motion took 119 s. The workflow fell 53 s (179 s to 126 s) from the matrix: the 141 s suite ran as parallel projects, and the longest test step was 66 s. The cache added no time on this run.
- **Warm head:** Push run `46215654952` on `cfde714` took 121 s (02:24:37Z–02:26:38Z). wide, narrow, and clips restored `Linux-playwright-1.65.1`. wide took 97 s (restore 3 s, install 11 s, tests 67 s). Against the cold wide job, the warm cache cut 25 s (122 s to 97 s), and 23 s of that was the install (34 s to 11 s). The workflow fell only 5 s (126 s to 121 s) because design-motion took 118 s and does not use that cache.
- **XState pin:** `xstate@6.0.0-beta.6` in `packages/core` on 2026-11-29. CURRENT RESEARCH: `npm view xstate dist-tags` reported `beta` `6.0.0-beta.6` (published 2026-11-27T20:29:04.729Z) and `latest` `5.33.4`. Trends checked before the pin: stayed on the npm `beta` tag already used here, and left `latest` 5.33.4.

## Settled cards, strip lines, chip origin, and the browser cache key

- **Chosen:** A required decision stays on screen after Decided. The card reads Settled and the Decided control is gone. Open-gap marks stay the open set. Answer lines (`answered` plus the value) and settle lines (`settled` plus the decision) join the strip, with the same actor chip, stored 200 and shown 20. The machine log stays the flow graph. First-answer chips use the selected question chip's box. Last-gap chips use the closing card's box. Hosting settle no longer removes the card, so the exit snapshot is not painted over the grown frame. `trackAgentAct` marks the node named by select, settle, or press. The Playwright cache key keeps the runner OS and the Playwright version and adds `hashFiles('pnpm-lock.yaml')`. `design-motion` uses that same cache. The two diagrams are `docs/diagrams/asking-handoff.svg` and `docs/diagrams/shared-state.svg`. The Read control on the Website template already measured narrower than the frame, so its rule was left as it is.
- **Why:** The settled card is the state the screen was missing. The strip lines use the existing actor chip and the existing caps. Chip origin follows the control the person used. Keeping the card removes the exit whose snapshot bottom sat past the frame. The touch mark follows the tool step, which is what select and settle send. The lockfile hash sits beside the version so a lockfile change can miss a browser build that the version string alone would reuse. `design-motion` was installing Chromium on every run.
- **Basis:** CURRENT RESEARCH, lookup 2026-11-29, before the edit. [Playwright CI](https://playwright.dev/docs/ci) says caching browser binaries is usually not worth it, and, when used, cache the browser directory against a hash of the Playwright version. [MDN `::view-transition-group`](https://developer.mozilla.org/en-US/docs/Web/CSS/::view-transition-group) says the group is `position: absolute` and its transform runs from the old box to the new box. Measured on the current main build, wide 1280×800: the hosting exit group was `translateY` 638 and height 126.312, bottom 764.312, against a frame bottom of 748. The overhang was 16.312 px, and the group overlapped the frame. The Website Read control was 53.9 px wide in an 886 px frame.
- **Latest trends checked before choosing:** Yes, on 2026-11-29, before the edit. The Playwright page still says the cache is usually not worth it and, when used, key it on the Playwright version. The version stays in the key. The lockfile hash is added beside it. `actions/cache` stays on `v4`, the pin already in this workflow. The install step stays, so system libraries are still installed. Compared with removing the card: the card stays, which is what removes this exit.
- **Before, measured:** Push run `46253307308` on `21c7db2` (`https://github.com/p10ns11y/visualizer/actions/runs/46253307308`), 2026-11-29T10:38:22Z–2026-11-29T10:47:00Z. verify 10:38:24Z–10:39:05Z. design wide 10:38:24Z–10:39:51Z, install 10:38:35Z–10:38:44Z. design narrow 10:38:24Z–10:40:04Z, install 10:38:37Z–10:38:51Z. design clips 10:38:24Z–10:39:32Z, install 10:38:36Z–10:38:52Z. design-motion 10:38:24Z–10:46:59Z, install 10:38:41Z–10:45:26Z (405 s), baseline 10:45:26Z–10:46:53Z. design-motion had no browser cache.
- **New key, miss, measured:** Push run `46257100816` on `4331df1` (`https://github.com/p10ns11y/visualizer/actions/runs/46257100816`), 2026-11-29T11:24:38Z–2026-11-29T11:28:17Z. The key `Linux-playwright-1.65.1-0734fa8dc22c42e01a6da99f79e97a304faea4b02fa006b6f1db1ee29553010e` was not found on verify's sibling jobs. verify 11:24:40Z–11:25:13Z. design wide 11:24:40Z–11:26:10Z, install 11:24:48Z–11:25:05Z. design narrow 11:24:40Z–11:26:21Z, install 11:24:50Z–11:25:08Z. design clips 11:24:40Z–11:25:48Z, install 11:24:48Z–11:25:09Z, and clips saved that key. design-motion 11:24:40Z–11:28:16Z, install 11:24:50Z–11:25:12Z (22 s), baseline 11:25:12Z–11:28:11Z. The log says the browser cache was not found, so the shorter install is not a cache restore.
- **New key, restore, measured:** Push run `46257585782` on `382081b` (`https://github.com/p10ns11y/visualizer/actions/runs/46257585782`), 2026-11-29T11:30:39Z–2026-11-29T11:32:33Z. The same key was restored on design wide, design narrow, design clips, and design-motion. verify 11:30:41Z–11:31:26Z. design wide 11:30:42Z–11:32:20Z, install 11:30:56Z–11:31:12Z. design narrow 11:30:41Z–11:32:19Z, install 11:30:55Z–11:31:06Z. design clips 11:30:41Z–11:31:41Z, install 11:30:54Z–11:31:05Z. design-motion 11:30:41Z–11:32:33Z, install 11:30:54Z–11:31:05Z (11 s), baseline 11:31:05Z–11:32:29Z. On this key the design-motion install step was 11 s after the restore and 22 s on the miss. Pull request run `46257590083` on the same commit also restored that key. design-motion there was 11:30:44Z–11:32:32Z, install 11:30:55Z–11:31:04Z (9 s).

## Settled card rest

- **Chosen:** A settled card omits the open reason. The resolve wash uses `--dur-press` (120 ms), then `data-resolving` clears and the settled surface in `styles.css` shows. Reduced motion uses `--dur-reduce` (80 ms) for that same clear.
- **Why:** The settled card was reading Settled beside the open reason, and the pointer-down wash stayed on the card.
- **Basis:** CURRENT RESEARCH, lookup 2026-11-29. The MDN page for `prefers-reduced-motion` describes the `reduce` value. The MDN page for `matchMedia` is how the page reads that value. The durations are the tokens already in this app.
- **Latest trends checked before choosing:** Yes, on 2026-11-29. The media feature is widely available. The reduced path stays on the existing 80 ms token.

## Flow ref for events in one turn

- **Chosen:** `flowRef` on the flow screen, written in `send` before `setFlow`, in the same way as `answersRef`. `send` calls `applyFlowEvent(flowRef.current, flowRef.current.stateVersion, event, actor)`, stores `result.state` on the ref, then passes that state to `setFlow` inside the existing `commit`. RESET stores that applied state on the ref too. The screen still renders from `flow`. No new package.
- **Why:** `send` was reading the render snapshot, and `commit` queues `setFlow` through `startTransition`. A second event in that turn applied itself to the first snapshot, and the later replacement won. Start then Pause before the next paint ended on asking. The transition name, the focus move, and the log line are chosen in `send` before `commit`, so the applied state has to be readable before the setter runs.
- **Basis:** CURRENT RESEARCH, lookup 2026-11-29, before the edit. [Referencing values with refs](https://react.dev/learn/referencing-values-with-refs) says state does not update synchronously and a ref changes immediately. [useRef](https://react.dev/reference/react/useRef) says changing `current` does not re-render, and a ref is read and written from an event handler. [Queueing a series of state updates](https://react.dev/learn/queueing-a-series-of-state-updates) says a plain replacement queues "replace with this value" and the last replacement wins, while an updater function runs during the next render and must stay pure. [useTransition](https://react.dev/reference/react/useTransition) says `startTransition` runs its action immediately and marks the `set` calls inside it as transitions. `npm view react dist-tags` on 2026-11-29 reported `latest` `19.3.1` and `canary` `19.3.0-canary-edae846a-20261125`. This file stays on the installed `19.3.1` pin.
- **Latest trends checked before choosing:** Yes, on 2026-11-29, before the edit. Compared a replacement `setFlow`, an updater passed to `setFlow`, and a ref written in the handler. The replacement drops the earlier event. The updater would chain at render time and cannot name the transition, move focus, or append the log line, because those run in `send` and an updater must stay pure. The ref is the synchronous source and matches `answersRef` already in this screen. `flushSync` stays out of handlers, as the motion notes already require. React `latest` `19.3.1` stayed; the same-day canary was not taken. No state library was added.

## Independent C1 oracle

- **Chosen:** `scripts/export-liturgy-flow.ts` builds `packages/liturgy/fixtures/main/oracle.tsv` from `intentEdges()` in `packages/core/src/flow/intent-oracle.ts`. `intentNext` names the next place for each event. `getAdjacencyMap` stays in the comparison test, the model-based path run, and the formal graph check. No new package.
- **Why:** A fixture copied from the same machine stays in step with that machine. The exporter has to read a list it does not derive from `flowMachine`.
- **Basis:** CURRENT RESEARCH, lookup 2026-11-29. The papers were read before `oracleText` was rewired. Barr, Harman, McMinn, Shahbaz, and Yoo, [The Oracle Problem in Software Testing](https://doi.org/10.1109/tse.2014.2372785) (IEEE TSE, 2014), separate a specified oracle from the program under test. Artho, [Separation of Transitions, Actions, and Exceptions in Model-based Testing](https://people.kth.se/~artho/papers/modeljunit-long.pdf), separates the state machine from the program actions. Jaber et al., [High Fidelity Models for Large Scale Stateful Services](https://www.usenix.org/system/files/osdi26-jaber.pdf) (OSDI 2026), keep a reference model independent of the implementation. The installed `xstate@6.0.0-beta.6` module was read the same day: `getAdjacencyMap(logic)` fills its map by calling `logic.transition` on the machine it is given.
- **Latest trends checked before choosing:** Yes, on 2026-11-29, before the exporter edit. Compared three fixture sources: `getAdjacencyMap(flowMachine)`, a hand-written intent function in this repo, and a separate model tool such as the dot-file machine in that note. The adjacency map follows the machine, so a bad edit can be copied into the fixture. A new model tool would own 18 places and 60 edges that already fit in one file. The intent function is the fixture source. pnpm printed an upgrade notice to `12.23.0`. This step stays on the pinned `10.33.4`. Vitest stays on `3.2.7`. XState stays on `6.0.0-beta.6`.

### Head Plan

- [x] `oracleText` writes the oracle from the intent edges.
- [x] The source test fails before that wiring and passes after. The oracle file bytes stay the same.

### Tail Plan

- [x] Record this lookup. Correct the oracle sentence in `docs/TEST-SUITE.md` and `packages/liturgy/README.md`.
- [x] Leave the formal sync commit in place. This step does not change the covered transitions.

## Surface registry

Source commit `197d709`. Lookups dated 2026-11-29. The package folder is `packages/surface-registry`. The package name stays `@surface/registry`.

| Choice                                                                    | Alternative                                    | Why                                                                                                                                                                                                                                                                                                                         | Provenance                                                                   |
| ------------------------------------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Two packages, `core` and `registry`                                       | One package, or a package per layer            | One package would pull ui-sdk into the framework-free contract.                                                                                                                                                                                                                                                             | CURRENT RESEARCH, 2026-11-29                                                 |
| XState 6 when `core` lands                                                | XState 5, Zustand, a hand-written reducer      | The app owns `step`. Pin `6.0.0-beta.6` when `core` lands. Not a dependency here.                                                                                                                                                                                                                                           | CURRENT RESEARCH, 2026-11-29                                                 |
| WebMCP `document.modelContext.registerTool`                               | `navigator.modelContext` as the primary getter | Register per document with `signal`. Not in this slice.                                                                                                                                                                                                                                                                     | CURRENT RESEARCH, 2026-11-29                                                 |
| ui-sdk `0.1.0-beta.19`                                                    | npm `latest` `0.1.0-beta.17`                   | Visualizer pins `beta.19`. Exact peers.                                                                                                                                                                                                                                                                                     | CURRENT RESEARCH, 2026-11-29                                                 |
| In-kit registry, A2UI Basic names                                         | `@json-render/core` or `@a2ui/react`           | The gap is the map. No renderer dependency in this slice.                                                                                                                                                                                                                                                                   | CURRENT RESEARCH, 2026-11-29                                                 |
| `@adaptate/core` `parse`                                                  | Raw Zod, AJV, TypeBox                          | `parse` does not throw. `@adaptate/utils` is credited and unused here.                                                                                                                                                                                                                                                      | CURRENT RESEARCH, 2026-11-29                                                 |
| No second formal model in this slice                                      | TLA+ or Quint first                            | `assertRegistry` covers this slice.                                                                                                                                                                                                                                                                                         | CURRENT RESEARCH, 2026-11-29. TRAINING-DATA RECALL for dual models drifting. |
| Five names                                                                | All 18 Basic Catalog names                     | Text, an action, a card, a field, and a column.                                                                                                                                                                                                                                                                             | CURRENT RESEARCH, 2026-11-29                                                 |
| Button and TextField are stock; Text, Card, and Column are kit primitives | A wrapper element, or dropping three names     | The `@ui-sdk/react` `0.1.0-beta.19` export list and component index have no text, card, column, or stack export. Button is `@ui-sdk/react/button`. TextField is `Field`, `FieldLabel`, and `Input`. Long text stays on `Input`. Kit primitives use `definePrimitive`, the same authoring visualizer uses for its own parts. | CURRENT RESEARCH, checked 2026-11-29                                         |
| One token file, custom properties                                         | A theming package, or values on the components | A theme is a set of token values. The registry and the kit primitives read only those properties. Visualizer gem and paper values (`--paper` `#F3EDE4`, sapphire `#3A5680` / `#CAD4E2`, `--dur-reduce` `80ms`) fit the same names. Hover, press, focus, and change are data attributes plus CSS.                            | CURRENT RESEARCH, checked 2026-11-29                                         |
| Colocate `packages/surface-registry`                                      | Publish the package now                        | Keep the folder here while it matures. Extract only when another repo imports it. That extraction is a plain copy of the folder.                                                                                                                                                                                            | Colocation rule, 2026-11-29                                                  |

`pnpm-workspace.yaml` already lists `packages/*`, so this folder joins the workspace with no new pattern. [pnpm-workspace.yaml](https://pnpm.io/pnpm-workspace_yaml) (fetched 2026-11-29) shows `packages/*` as every package in a direct subdirectory of `packages/`. The same page describes pnpm 12 settings. This repo stays on the pinned `10.33.4`. This step keeps the package in the workspace, unpublished. Typescript stays `^5.9.2`, zod stays `^4.1.12`, vitest stays `3.2.7`, react stays `19.3.1`, and ui-sdk stays on the `0.1.0-beta.19` override.

## Narrow editing and tools column

- **Chosen:** Keep the CSS already in `apps/web/src/styles.css`. On a window at most 720 px wide, editing and choosing tools lock to the viewport the way asking does, show one question through the existing stepper, and put the gap cards in a sideways row. The mockup sits in the leftover slot. A resize observer sets CSS `zoom` on the mockup so its natural size fits that slot, then multiplies once by the measured box against the slot. No new package.
- **Why:** A flex item does not shrink below its content unless its minimum size is zero. The board and the wire were growing the column past the window, so the questions and the move hint sat past the fold on editing, and the mockup sat past the fold on choosing tools. Container query units size from the slot, and they cannot divide by the mockup's own intrinsic size.
- **Basis:** CURRENT RESEARCH, lookup 2026-11-29, before the edit. CSS Flexible Box Layout Module Level 2, editor's draft 7 June 2026, automatic minimum size of flex items. The Chrome fluid-scaling note, fetched the same day, describes container query units. The Chrome container-query baseline article, fetched the same day, treats those units as widely available. CSS `zoom` affects layout and the bounding box, which is what the narrow check reads.
- **Latest trends checked before choosing:** Yes, on 2026-11-29, before the edit. Compared a layout package and a container-query-only scale. The package would own a fit the stylesheet already starts. The units cannot name the mockup's intrinsic size. Both were declined. The fit stays on the existing stylesheet plus one observer that sets `zoom`.

## Stage hold

- **Chosen:** The editing view and the tools view use one static fallback, `stage-hold`, in the same flex slot as those views. The line uses the existing micro style. No animation. No new package.
- **Why:** A null fallback leaves that slot empty after the stage line has already moved, until the view module arrives. The slot already has the stage size, so the line sits in that box and the log stays put.
- **Basis:** CURRENT RESEARCH, lookup 2026-11-29, before the edit. The React Suspense reference describes `fallback` as the UI shown until the children are ready, and calls a fallback a lightweight stand-in. The React 19.3 release note on fallbacks says a fallback should appear immediately, without animation, and that animation belongs to the update into the final content. The Chrome motion guide says to keep the resting state static and to opt into animation only when reduced motion is not requested. This hold stays static in both cases. pnpm printed an upgrade notice to 12.23.0. This step stays on the pinned 10.33.4.
- **Latest trends checked before choosing:** Yes, on 2026-11-29, before the edit. Compared a spinner, a view transition on the boundary, and a static fill. The release note keeps motion for the swap into the loaded view, and this screen already moves on a stage change. A second transition on that swap was declined. No loading package was added.

### Head Plan

- [x] Reproduce the empty slot on the dev server, then fill it with a static line that matches the stage box.

### Tail Plan

- [x] Record the lookup. Name the check in `docs/TEST-SUITE.md` and the behavior in `docs/CRITICAL-FLOWS.md` and `docs/design/TASTE-SPEC.md`. Leave the formal sync commit in place. This step does not change the covered transitions.

## Reset keeps the mode

- **Chosen:** `RESET` targets `#flow.stage.asking`. The mode region is not a target, so it stays. The asking view paints `background-color: var(--paper)`. The back view-transition rules are prefixed with `:root` so they beat the universal fade. No new package.
- **Why:** A target of `#flow` reenters the parallel root and sends the mode back to simple. The old stage snapshot used the universal fade, which ends opaque, so the building grid and the done paper stayed visible through asking.
- **Basis:** CURRENT RESEARCH, lookup 2026-11-29, before the edit. The XState v6 migration page, section on transitions inside parallel regions, says a transition whose targets stay inside one region exits and reenters only that region, and that targeting the parallel state itself resets the siblings. The parallel-states page, fetched the same day, says an untargeted region restarts when the parallel state is reentered. MDN `::view-transition-old`, fetched the same day, gives the universal argument specificity zero and a class argument the specificity of that class. A measurement on the dev server showed the class rule losing to `:root::view-transition-old(*)` until the class rule was also prefixed, and the old snapshot then ran `vt-out-back`.
- **Latest trends checked before choosing:** Yes, on 2026-11-29, before the edit. Compared a second event that restores the mode after a root target, and leaving the fade in place with only an opaque view. The second event would still exit the mode region. The opaque view covers the snapshot at rest and still leaves the old snapshot fully opaque through the fade. Both were declined. Stay on XState `6.0.0-beta.6` and the existing tokens. This step stays on the pinned pnpm `10.33.4`.

## Handoff block scroll

- **Chosen:** Keep the export in the existing `pre`. Bound it with the current `max-height`. `scrollbar-color` uses `--muted` and `--inset`. A sticky shadow on `::before` and `::after` uses `--scrim` and `--space-3`, and `@container scroll-state` shows the lower shadow only while more JSON sits past that edge. When scroll-state is missing, a scroll timeline fades the same shadow. Copy and Download stay as they are. No new package.
- **Why:** A filled export is taller than the block, and the platform scrollbar takes no space, so `tools`, `pages`, and `reading` sit past the edge with no cue. The text is long, so a fade would hide glyphs at the edge. A shadow leaves the glyphs legible and clears when the scroll reaches that end.
- **Basis:** Lookup on 2026-12-03, before the style change. The scrollbar-color property reference sets the thumb and the track. The scrollability affordance hints guide says a vertical block of text should use a shadow, drawn with scroll-state queries on the scroller's own pseudos, and that the scrollbar stays. A measurement on the dev server showed the filled `pre` at 240px of client height and 466px of scroll height, with a scrollbar gutter of 0, at both 1280 and 390.
- **Latest trends checked before choosing:** Yes, on 2026-12-03, before the style change. Compared `scrollbar-width: thin`, a mask fade, and the scroll-state shadow. Thin scrollbars shrink the hit target. A fade hides the glyphs a reader needs. The shadow plus the token scrollbar colors is the fit. No new package. This step stays on the pinned pnpm `10.33.4`.

## Newest log line

- **Chosen:** Keep the strip at its current height and its current `overflow: hidden`. After each line, set `scrollLeft` on the list so the newest line ends at the padding edge. No new package.
- **Why:** On a wide window the lines sit in one row and the newest one runs past the right edge. Wrapping the row would make the strip taller. A scrollbar would take space inside the 42 px row. The page itself must stay still.
- **Basis:** Lookup on 2026-12-03, before the edit. The MDN overflow property page says `hidden` clips at the padding box, shows no scrollbar, and still moves when script sets `scrollLeft`. `clip` does not scroll. The same page says a `visible` axis computes to `auto` when the other axis is neither `visible` nor `clip`, so the strip keeps `hidden` on both axes. A measurement on the dev server at 1280 by 800 showed the newest line ending 112 px past the strip, with the strip height at 42 px and the page scroll at 0. At 390 by 844 that same line already sat inside the 34 px row.
- **Latest trends checked before choosing:** Yes, on 2026-12-03, before the edit. Compared `Element.scrollIntoView` (it scrolls every ancestor, and this page must not move), `overflow: auto` with a scrollbar (a classic scrollbar takes height inside the 42 px row), wrapping the lines (the row would grow), and scroll-state queries (they style a snapped or scrolled box and do not move the newest line). `scrollLeft` on the existing strip is the fit. No new package. pnpm printed an upgrade notice to `12.26.0`. This step stays on the pinned `10.33.4`.

## Building plate

- **Chosen:** No new package. `buildPlate` reads the current template, places, pages, and tool picks. The building view renders that plate on the existing grid. A live tick uses `--gem-topaz`. A paused tick uses `--gem-onyx`, and the card wash uses `--gem-onyx-light`. The plate does not animate. Under `prefers-reduced-motion: reduce`, the tick and the card set `animation` and `transition` to none. The inert Build control is removed. The flow graph is unchanged.
- **Why:** The building stage showed an empty grid and a control whose click sent no event. A filled track would invent a duration the machine does not have. The parts, places, pages, and tools are the state that already exists.
- **Basis:** Lookup on 2026-12-03, before the edit. Measured on the dev server at 1280×800 and 390×844: after Website, one move, and TypeScript, the building view text was `Build`, the part count was 0, and clicking that control left the text unchanged. The progress-indicator guidance says a determinate track is for a task with a well-defined duration, and that an inaccurate percent feels deceptive: [Progress indicators](https://developer.apple.com/design/human-interface-guidelines/progress-indicators). The media feature `prefers-reduced-motion` defines `reduce` and `no-preference`: [prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion). `npm view nprogress version` returned `0.2.0` (modified 2023-08-20). `npm view @radix-ui/react-progress version` returned `1.2.1` (modified 2026-10-14). pnpm printed an upgrade notice to 12.26.0. This step stays on the pinned 10.33.4.
- **Latest trends checked before choosing:** Yes, on 2026-12-03, before the edit. Compared a progress package and a percent track with listing the real parts. Both packages were declined. The machine has live and paused, not a duration. The existing tokens and the existing stage transition stay.

### Head Plan

- [x] Replace the inert Build control with the current parts, places, pages, and tools. Pause and resume keep that plate. Done leaves it.

### Tail Plan

- [x] Record the lookup. Name the checks in `docs/TEST-SUITE.md` and the behavior in `docs/CRITICAL-FLOWS.md`, `docs/ARCHITECTURE-LAYERS.md`, and `docs/design/BUILDING-STAGE.md`. Leave the formal sync commit in place. This step does not change the covered transitions.

## Later control, wire labels, and tool chips

- **Chosen:** Stay on the CSS already in `apps/web/src/styles.css` and on `@ui-sdk/react` `0.1.0-beta.19`. The later trigger shows the view-map label. Its panel reads the picked tool labels and the model id. A wire-board label uses `white-space: nowrap`, `overflow: hidden`, and `text-overflow: ellipsis` inside the existing `12rem` cap, the same trio already on `.frame-title`. A pressed tool chip shares the selected question-chip rule. The installed toggle already sets `data-pressed`. No new package.
- **Why:** The later trigger was an empty button, and the panel text was the word later. Long wire-board labels wrapped inside `12rem`. A pressed tool chip kept the resting fill, the warm border, and no dot, while a selected question chip used tint, teal text, a teal border, and a dot.
- **Basis:** Lookup on 2026-12-03, before the edit. The MDN page for `white-space` says `nowrap` collapses white space and suppresses line breaks, and it is Baseline. The MDN page for `text-overflow` says the ellipsis needs `white-space: nowrap` and `overflow: hidden` on the same element, and it is Baseline. Measured on the dev server at 1280 by 800: the later trigger text was empty, its accessible name was later, and the open panel text was later. `Weekly usage for Northwind` drew two line boxes at 180 px wide and 41 px tall, against 20 px for a single line. A pressed React chip computed `rgb(246, 240, 229)`, a warm border, and `::before` content `none`. The selected Web app chip computed `rgb(226, 238, 231)`, teal text, a teal border, and a 6 px teal `::before`. The same three misses showed at 390 by 844.
- **Latest trends checked before choosing:** Yes, on 2026-12-03, before the edit. Compared a multi-line clamp, a truncation package, and the single-line ellipsis already used on frame titles. The clamp keeps a wrap. A package would own a rule the frame titles already have. The ellipsis stays. The toggle stays on the installed `data-pressed` attribute. pnpm printed an upgrade notice to `12.26.0`. This step stays on the pinned `10.33.4`.

### Head Plan

- [x] Label the later control and open the picked tools and the model id. Keep each wire-board label on one line. Match a pressed tool chip to the selected question chip.

### Tail Plan

- [x] Record the lookup. Name the check in `docs/TEST-SUITE.md` and the behavior in `docs/CRITICAL-FLOWS.md`, `docs/ARCHITECTURE-LAYERS.md`, `docs/design/TASTE-SPEC.md`, and `.cursor/skills/verify-visualizer/features/flow.md`. Leave the formal sync commit in place. This step does not change the covered transitions.

## Wire labels keep their text

- **Chosen:** Drop the 12 rem cap and the ellipsis on a wire-board label. `max-width: none` and `overflow: visible` leave the label at `max-content` on one line. `.later-body` uses `overflow-wrap: anywhere` so a long model id can break inside its box. No new package.
- **Why:** The cap cut three labels at 180 px while the board still had room beside them.
- **Basis:** Lookup on 2026-12-03, before the edit. The MDN page for `max-width` says `none` sets no limit and is the initial value, and it is Baseline. The MDN page for `overflow-wrap` says `anywhere` may break an unbreakable string so the line does not overflow, and it is Baseline. Measured on the previous head at 1280: `Weekly usage for Northwind` had scroll width 187 px and client width 180 px. At 390 the same label was 193 px against 180 px.
- **Latest trends checked before choosing:** Yes, on 2026-12-03, before the edit. Compared keeping the ellipsis and sizing the board out to the longest label. The ellipsis hides text that already fits. The longest web-app label is 192 px, and the board is wider at both 1280 and 390, so the cap comes off. pnpm stays on the pinned `10.33.4`.

### Head Plan

- [x] Remove the 12 rem cap and the ellipsis. Keep each wire-board label on one line, with its full text inside the label box.

### Tail Plan

- [x] Record the lookup. Say the full text stays visible in `docs/CRITICAL-FLOWS.md`, `docs/ARCHITECTURE-LAYERS.md`, `docs/design/TASTE-SPEC.md`, and `.cursor/skills/verify-visualizer/features/flow.md`. The strengthened check is `tests/design/label-fit.spec.ts`.

## Persist the current work

- **Chosen:** Save the current work as JSON under the versioned key `visualizer:state:v1`, with a `version` field of `1` in the payload, through `@ui-sdk/core` `createSessionStorage` (already in `0.1.0-beta.19`). The shape is the existing Zod `FlowStateSchema` plus answers, design, tool picks, and the model id, in `packages/core/src/persist/session.ts`. A missing key, a JSON parse failure, or a payload that fails that schema (including an unknown version) is treated as no session, and the key is removed: the SDK `get()` does not detect corrupt JSON or a schema mismatch. `set()` returns `false` on a full quota or a blocked write and does not throw; that false is ignored. Clear session removes the key and resets the screen in place, from a snapshot of the live state. `sessionStorage` survives a reload in the same tab and is dropped when the tab closes, so a second tab starts empty and cannot overwrite the first. `localStorage` would be shared across tabs with last write wins. Writes run in `useLayoutEffect` so a reload during a view transition still sees the new stage. The saved event log is cut to `eventLogLimit` on read and write, and a stage its answers or log do not support falls back to a fresh session. No `storage` event, no BroadcastChannel, no merge, and no `subscribe` on the SDK store.
- **Why:** Reload today drops the answers and the stage. The platform store already lasts across reloads. The payload is untrusted text, so it needs the same schema check the rest of core already uses. A wrapper package would own a versioned key and a parse step this repo can keep in one module.
- **Basis:** Lookup on 2026-12-06, and a correction on 2026-12-07 after the SDK playground notes. The MDN page for `Window.sessionStorage` says the store lasts for the tab, including reloads, and is cleared when the tab closes. The MDN page for `Window.localStorage` says that store is shared across tabs of the origin, so a later write in one tab would replace the other. The SDK `get()` returns the raw string, or `null` on a read failure, and does not parse JSON; `set()` returns `false` on a blocked write and does not throw. A version field, `JSON.parse` inside `try`, and Zod `safeParse` still sit on top of `get()`.
- **Latest trends checked before choosing:** Yes, on 2026-12-06, before the edit. Compared a new wrapper (`versioned-storage`, `ultrastorage`), `sessionStorage` (cleared when the tab session ends), and IndexedDB. The wrappers add versioning and schema checks already covered by the key, the `version` field, and Zod, which is already in core. `sessionStorage` would not keep work across a new visit. IndexedDB is heavier than one JSON object. pnpm stays on the pinned `10.33.4`.

### Head Plan

- [x] Persist the current work under `visualizer:state:v1`, restore it on load, discard corrupt or unknown payloads, and add Clear session that clears the session.

### Tail Plan

- [x] Record the lookup. Name the checks in `docs/TEST-SUITE.md` and the behavior in `docs/CRITICAL-FLOWS.md`, `docs/ARCHITECTURE-LAYERS.md`, `docs/design/DESIGN-SYSTEM.md`, the README, and `.cursor/skills/verify-visualizer/`. Leave the formal sync commit in place. This step does not change the covered transitions.

## In my words and the start reason

- **Chosen:** One decision record `{card, choice, note, by, seq}` per question. "In my words" is choice `own` with the note as the text. The exported handoff keeps `words` beside the preset id; `by`, `seq` and `when` stay out of the hash. Start is held with `focusableWhenDisabled` and `aria-describedby` until What has a preset or a non-empty note, and `send()` plus the agent bridge follow the same rule. Stop and Reset stay allowed. Choice cards are SDK `RadioGroup` on `label[data-slot=card]`. The TTV baseline in `scripts/ttv/baseline.json` was retimed on `55f4aa1` to 1821 ms (median of three warmed runs), from 2304 ms on `800df0c`. The click budget stays 10.
- **Why:** Two parallel maps would drift. The schema from the handoff work already had a place for `words`, so this slice enables those fixture asserts rather than adding a second shape. Native radio keys (arrows and Space) are the SDK contract; Home, End and Enter are not. A disabled Start that is still focusable can announce the reason.
- **Basis:** The SDK radio choice-card and focusable-when-disabled examples, pinned at `@ui-sdk/react@0.1.0-beta.24` (`8285d3442736d1a6d26a31c2f34d5672a5e254be`), and the playground notes in the local SDK audit.
- **Latest trends checked before choosing:** Yes, on 7 Dec 2026, Europe/Stockholm, before the edit. The alternative was a separate words map beside the preset ids. Merging into one record kept both golden handoff digests unchanged.

### Head Plan

- [x] Add In my words on each question, one shared note field, the start reason, and the same rule for agents.

### Tail Plan

- [x] Record the TTV retime. Name the checks in `docs/TEST-SUITE.md` and the behavior in `docs/CRITICAL-FLOWS.md`, `docs/design/DESIGN-SYSTEM.md`, and `CREDITS.md`. Leave the formal sync commit in place.

## Internal modules (decision cards)

All are workspace-private and not published: `packages/core/src/decide/cards.ts` (catalog), `decide/records.ts` (records), `flow/context.ts` (context preservation: Context, handoffInputOf, liveDecisions, routingCardsVisible), `apps/web/src/ui/decision-card.tsx` and `ui/decisions.tsx`. `routingCardsVisible` is the one switch for when the routing cards show; `liveDecisions` is the one filter for which records enter the hash.

## ui-sdk reading path

- **Chosen:** Stay on `@ui-sdk/react` and `@ui-sdk/core` `0.1.0-beta.24`, with the existing pnpm override. React stays on `19.3.1`. The app stays on Vite. Do not import `@ui-sdk/core/web.css`. Do not add Tailwind and do not reorder stylesheets. Add the ui-sdk reading note to `AGENTS.md`. Install the `ui-sdk` skill into `.agents/skills/ui-sdk` with `npx skills@latest add vercel-labs/ui --skill ui-sdk`, because the skills CLI installs Cursor project skills into `.agents/skills`. The lock is `skills-lock.json`. Superseded 9 Dec by D13 (Tailwind ban lifted for shadcn), see `docs/handoff/08-decisions.md`.
- **Why:** The packages and the React 19 Vite app are already in place. `scripts/write-tokens.ts` still writes the screen tokens into `apps/web/src/tokens.css`, and `apps/web/src/styles.css` still owns overflow, including `.screen { overflow: hidden }`. The app has no Tailwind package and no `@import "tailwindcss"`, so the Tailwind import order has nothing to replace. The missing setup is the reading path and a project copy of the skill.
- **Basis:** Lookup on 2026-12-09, before the note. `npm view @ui-sdk/react dist-tags` and `npm view @ui-sdk/core dist-tags` both reported `latest` and `beta` as `0.1.0-beta.24` (react modified `2026-12-03T11:17:44.854Z`). [React installation](https://ui-sdk.dev/docs/react/installation) says the components are unstyled, and that `@ui-sdk/core/web.css` is a default look imported once from `main.tsx` in a Vite app, or after Tailwind together with `layer.css` when Tailwind is in use. The installed `dist/web.css` is 3498 lines, entirely inside `@layer ui-sdk`. It sets `color-scheme: light dark` and a parallel `--ui-*` token set on `:root`, and it sets overflow on several `[data-slot]` parts. The app sets no `color-scheme` of its own. [Skills](https://ui-sdk.dev/docs/agents/skills) documents `npx skills@latest add vercel-labs/ui --skill ui-sdk`. [skills CLI](https://github.com/vercel-labs/skills/blob/main/docs/commands.md) documents a project install. `npm view skills version` returned `1.10.1`, and `npx skills@latest --version` printed `1.10.1`. The command copied the skill from `vercel-labs/ui` at `c0159a7b85296523d00d1b33225af871ec8062c1` into `.agents/skills/ui-sdk`. Cursor's project skills directory in that CLI is `.agents/skills`.
- **Latest trends checked before choosing:** Yes, on 2026-12-09, before the edit. Compared importing the starter stylesheet with leaving it out. The token writer and the screen overflow rules are still in place, and the starter file would add `color-scheme: light dark` plus a second token set. Compared the Tailwind layer order with the app's plain CSS entry. No Tailwind import exists, so that order was not applied. Compared a newer ui-sdk release with the pin: `0.1.0-beta.24` is both `latest` and `beta`. No package was added. pnpm printed an upgrade notice to `12.28.0`. This step stays on the pinned `10.33.4`.

### Head Plan

- [x] Leave the pinned packages, the Vite app, and the stylesheets as they are.
- [x] Add the ui-sdk reading note to `AGENTS.md`.
- [x] Install the project skill and record `skills-lock.json`.

### Tail Plan

- [x] Record the lookup. Leave `README.md`, `docs/CRITICAL-FLOWS.md`, `docs/ARCHITECTURE-LAYERS.md`, `docs/TEST-SUITE.md`, and both verification skills in place. This step does not change a flow, a boundary, or a test command. Leave the formal sync commit in place.

## Remove the seven fleet-routing cards

- **Chosen:** Delete the routing card list from the existing TypeScript catalog in `packages/core/src/decide/cards.ts`. `liveDecisions` keeps a settled gap card only. `setWords` on What returns the same answers when no choice is held, so free text does not invent choice `own`. No new package. Stay on TypeScript `^5.9.2` (installed `5.9.3`), Vitest `3.2.7`, Zod `^4.1.12`, and pnpm `10.33.4`.
- **Why:** Those seven cards are what free text on What used to open. Deleting the list removes them from the page and from the hashed handoff. The pinned compiler and test runner already cover that deletion.
- **Basis:** Lookup on 2026-12-09, before the edit. `npm view typescript version` returned `7.0.2`. `npm view vitest version` returned `5.1.2`. `npm view zod version` returned `4.6.7`. The repo already typechecks and tests this catalog with the pinned tools.
- **Latest trends checked before choosing:** Yes, on 2026-12-09, before the edit. Compared a TypeScript 7 or Vitest 5 upgrade with staying on the pins. The newer majors exist. This step only deletes catalog data and the tests that named those cards, so the pins stay. pnpm printed an upgrade notice to `12.28.0`. This step stays on `10.33.4`.

### Head Plan

- [x] Remove `routingCards` and the callers that showed them or copied them into the handoff.
- [x] Free text on What does not set choice `own`.
- [x] Regenerate the hard-problem-full fixture digest.

### Tail Plan

- [x] Record the lookup. Update `docs/CRITICAL-FLOWS.md` where it named a routing card. Leave `README.md`, `docs/ARCHITECTURE-LAYERS.md`, `docs/TEST-SUITE.md`, and both verification skills in place. This step does not change `flowMachine`, `stateVersion`, or a test command. Leave the formal sync commit in place.

## Start screen and the start machine

- **Chosen:** `Context.start.draft` holds the typed text, persisted under the same key and version 1 with a schema default, so older saves load unchanged. `startPhase(context)` derives `empty`, `drafting`, `picked` or `refining`; `startMachine` was a XState v6 model of the same four phases (removed in S2, see "One input slot"). The start screen shows for `empty` and `drafting`. `TEXT_CHANGED` is a context event in `sessionMachine`, so the flow machine is untouched. A `WORDS` event on What with no held choice lands in `start.draft` instead of being dropped, and the draft carries into In my words when that is picked. The prompt is the `@ui-sdk/react/token-input` component and the cards are the SDK `RadioGroup` with the thumbnail outside the label so names stay exact. The heading `h1` is the focus target when the stage line is hidden. Attachments are left to S2.
- **Why:** A derived phase keeps one source of truth, and the machine proves every phase is reachable and agrees with it. Typing must not pick a type, so free text stays out of `answers` until In my words is chosen. Only `draft` is stored because nothing else has a consumer yet.
- **Basis:** `@ui-sdk/react@0.1.0-beta.24` token-input and radio docs read from the installed package, XState `6.0.0-beta.6`, and Sensory's S1 spec (`SENSORY-DESK-spec-S1.md`). Fleet confirmed decisions 1, 2 and 5 on 9 Dec 2026.
- **Latest trends checked before choosing:** Yes, on 2026-12-09, before the edit. Compared a controlled TokenInput with a plain textarea (the SDK input gives undo, paste and later tokens for S2) and a stored phase field with a derived phase (a stored field could disagree with `answers`). No package was added.

### Head Plan

- [x] Add `start` to Context and the stored session, the derived phase, the verification machine, and `TEXT_CHANGED`.
- [x] Render the start screen for empty and drafting with the chrome hidden and one Settings button, and fade the bar in when it ends.

### Tail Plan

- [x] Record the lookup. Name the checks in `docs/CRITICAL-FLOWS.md` and `.cursor/skills/verify-visualizer/`. Leave the handoff digests and the TTV baseline in place. Tokens and contrast specs stay with the CSS-lint worker.

## One input slot: attach, dictate, and the start machine's deletion

- **Chosen:** `Context.start` gains `attachments`, a list of `{name, mime, size, lost}` with a schema default, so key `visualizer:state:v1` and version 1 are unchanged and older saves load as before. `ATTACH {name, mime, size, by}` and `DETACH {name, by}` are context events in `sessionMachine`; `TEXT_CHANGED` is the only event dictation uses. `refuseAttachment` is the one rule for the picker and the event: types `text/*`, `image/*`, `audio/*`, `.pdf`, `.md`, `.json` (OD-06), one file per name, and at most `attachmentLimit` (10, one constant) files. There is no size cap because no bytes are read. After a stored session is read, every file is `lost`; attaching the same name again replaces it. Files only add to the one `PromptInput`; a file-only input is `drafting` and picks no type. Dictation uses the browser's speech recognition when present, enters final results only, and shows a one-line privacy note (OD-07 default); the button is not rendered otherwise. Fleet confirmed the cap, no size cap and `DETACH` on 9 Dec 2026.
- **`startMachine` deleted.** The app only ever used `startPhase(context)`. The machine computed each target by calling `startPhase` on the next context, so it could not disagree with it and no code consumed it. Wiring the app to it would have made the phase a stored or duplicated state that can drift from `answers`. The derived function stays the one source of truth, and `phase.test.ts` now searches the real `applySession` events breadth-first instead.
- **Events and phases:**

```mermaid
stateDiagram-v2
  [*] --> empty
  empty --> drafting: TEXT_CHANGED or ATTACH with input
  drafting --> empty: input cleared by TEXT_CHANGED or DETACH
  drafting --> picked: ANSWER what
  empty --> picked: ANSWER what
  picked --> refining: ANSWER or DESIGN after what
  empty --> empty: CLEAR
  drafting --> empty: CLEAR
  picked --> empty: CLEAR
  refining --> empty: CLEAR
```

- **Hidden invariants, each tested** (`attach.test.ts`, `phase.test.ts`): the phase is a function of the context alone (replay and `RESTORE` agree); every reachable context has unique attachment names, accepted types, at most 10 files and a draft of at most 4000 characters; `drafting` holds exactly when there is input and no pick, and no start event picks a type or changes the flow; `attach` and `detach` that change nothing return the same object; `reloaded` is idempotent; every reachable phase can return to `empty` with `CLEAR`. No counterexample was found. The default handoff does not read `start`, so its bytes are unchanged.
- **Bugs became properties:** WORDS on What with no held choice stays in `start.draft` for any text (S1 bug), now a 200-case seeded property. The stage-heading focus race below is a deterministic Playwright test.
- **Race (persist-session "status waits while Undo has keyboard focus"):** the stage-change focus move to the heading ran in a passive effect, after the commit that already showed the stage. A control focused in between lost focus to the heading, so Enter did nothing and Undo never opened (7 of 120 runs under load). It now runs in a layout effect in the same commit. The test `the stage heading holds focus in the same commit that shows the stage` fails 5 of 5 before and passes after.
- **CLS:** main showed 2e-7 to 8e-7 at 721 to 1440 wide. The shifting nodes were small text boxes in the start-card thumbnails, resized by the Inter web font swapping in at about 200 ms. The decorative thumbnails (hidden and inert) now use the generic sans-serif family, so nothing in them resizes and CLS is exactly 0 at all seven sizes.
- **Speed (honest):** per keystroke, `applySession` takes 0.21 ms, `startPhase` 0.015 ms and the stored-session write 0.05 ms (2000 runs, in-memory storage). That is about 0.3 ms against a 16.7 ms frame, so about 50 times of headroom and no 100 times change exists in this path. The one candidate, writing storage once per idle burst, would save under 0.1 ms per key and risks losing text on a crash, so it was not made.
- **Basis:** `@ui-sdk/react@0.1.0-beta.24` file-input and toggle docs read from the installed package, Sensory's S2 spec, issue #79 (E-05, E-11, E-14, OD-06, OD-07). No package was added; `fast-check` is not in the repo, so the properties use a seeded generator.
- **Latest trends checked before choosing:** Yes, on 2026-12-09, before the edit. Compared keeping bytes in memory with metadata only (bytes would need a size cap and cannot survive reload) and the SDK `FileInput` list with our own list (the SDK list holds `File` objects, which the stored session cannot).

### Head Plan

- [x] Add `ATTACH`/`DETACH`, the attach rule, the reload mark and the session tests.
- [x] Add Attach and Dictate to the one `PromptInput`, with the live region and the refusal line.
- [x] Delete `startMachine`; fix the gear, the thumbnail pill, the axe waits and the focus race.

### Tail Plan

- [x] Record the lookup. Update `docs/CRITICAL-FLOWS.md` and `.cursor/skills/verify-visualizer/`. Leave `flowMachine`, the handoff digests and the TTV baseline in place. Tokens and contrast specs stay with the CSS-lint worker.

## Single-shot rebuild handoff

- **Chosen:** One docs pack, `docs/handoff/`, as the single input for the rebuild, Updated 10 Dec, later the same day: the build starts from a clean slate. `main` holds the handoff pack and the current docs it cites; the old prototype code is kept on the [`prototype` branch](https://github.com/p10ns11y/visualizer/tree/prototype) as reference material to read, not code to reuse. Liturgy stays required and is re-grounded in the build.
- **Why:** The same pack goes to three builders; older docs carried outdated and conflicting decisions.
- **Basis:** Lookups on 2026-12-10: `npm view visualizer` (taken, 3.1.0), `npm view xstate dist-tags` (beta `6.0.0-beta.12`), `npm view @agentclientprotocol/sdk` (2.14.0), and the A2UI 1.0 setup page at a2ui.open.bot/start.
- **Latest trends checked before choosing:** Yes, for distribution: compared an npx CLI that doubles as the MCP server (shadcn), per-server packages, Docker images and a hosted remote endpoint.
