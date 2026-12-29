# Spike: json-render server-side dynamic stages

Status: idea harvest, draft PR, never merged. Base: `cursor/stage-layout-prover-30b9` (#271–#273).

Each `boardMachine` flow stage (`composing`, `reviewing`, `handedOff`) picks its dynamic slot from the solved `stage-layout.json` row for the current viewport. The slot reserves its box first. The runner then fills it with server-rendered json-render markup, and an agent can replace that content through MCP or WebMCP, using the same route the person's board reads.

```mermaid
flowchart LR
  subgraph Browser
    BV[BoardView] --> SS[StageSlot]
    SS -->|mountPlan + reserveBox| T[(stage-layout.json<br/>committed row)]
    SS -->|high: current stage<br/>low, idle: next stages| C[stageClient cache]
    C -->|GET /runner/stage/render| R
    SS -->|stageFragment allowlist| DOM[slot DOM]
    ES[EventSource /runner/stage/events] -->|version bump| C
    W[WebMCP board_stage_render] -->|POST /runner/stage/spec| R
  end
  M[MCP stage_render<br/>visualizer start mcp] -->|POST + bearer| R
  subgraph Runner["Runner (Vite dev middleware or pnpm start)"]
    R[/runner/stage/*/] --> A{admitStageSpec}
    A -->|refused| X[400 + issues + rules]
    A -->|admitted| S[StageSpecStore]
    S --> H[renderSpec + renderToStaticMarkup]
    H --> R
    S -->|version| ES
  end
```

```mermaid
sequenceDiagram
  participant P as Person
  participant B as Board (StageSlot)
  participant R as Runner
  participant G as Agent (MCP/WebMCP)
  P->>B: opens board (flow = composing)
  B->>B: reserve box from solved row (no content yet)
  B->>R: GET render composing/review (priority high)
  B-->>R: idle: GET render reviewing/review (priority low)
  R-->>B: HTML (0.09 ms p50 render)
  B->>B: allowlist copy into slot, CSS reveals steps
  G->>R: stage_render {stage, component, spec}
  R->>R: envelope → slot → catalog → static eval → error nodes
  R-->>B: SSE version
  B->>R: GET render (cache cleared)
  P->>B: Review
  B->>B: paints reviewing slot from the prefetch cache
```

## What it costs

### Process model

There is no new process and no new server. The stage routes are a module inside the runner (`packages/runner/src/stage/`), dispatched before `/runner/events` in `createRunnerRoutes`. In `pnpm dev` they run inside the Vite dev middleware through `ssrLoadModule`, and in `pnpm start` inside the CLI's runner. Every request passes the same `checkRequest` guard (Host, Origin and `Sec-Fetch-Site`) as the other runner routes. Specs live in memory per runner process. A restart brings back the default specs, which are built from board facts.

I didn't add a Vite SSR entry for `apps/web`. The real `@/ui` React components never render on the server (see "What didn't").

### Bundle size

These numbers come from `pnpm exec vp run build` and `pnpm check:budget` on mac-mini, before and after the change.

| Measure                       | Before           | After            | Delta         |
| ----------------------------- | ---------------- | ---------------- | ------------- |
| JS, all chunks (159), raw     | 11,751,553       | 11,759,731       | +8,178        |
| JS, all chunks, gzip          | 4,001,362        | 4,004,133        | +2,771        |
| Entry chunk `index-*.js`, raw | 1,232,235        | 1,235,386        | +3,151        |
| Entry chunk, gzip             | 390,537          | 391,471          | +934          |
| CSS raw / gzip                | 328,430 / 53,357 | 330,563 / 53,772 | +2,133 / +415 |

`grep evaluateStaticSpec|defineCatalog|renderToStaticMarkup|StaticEvalError` finds nothing in `apps/web/dist`. json-render, its Zod catalog and the React server renderer stay out of the browser. The only client additions are the slot component in the lazy `BoardView` chunk, the fetch cache, a 30-line sanitizer, the tool schemas in the SDK, and the `stage-*` CSS.

On the server, the runner loads `@json-render/core` (150,846 raw / 35,741 gzip), `@json-render/react/server` (2,050 / 752) and `react-dom/server`, which it already resolves through React. These packages are added to `packages/runner` only, at pinned versions, all public.

### Timings

Measured on mac-mini: the dev server, Chromium through Playwright, and loopback to the runner.

| What                                                              | Measured                                                                        |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Server render, first call (module warm-up)                        | 8.7 ms                                                                          |
| Server render, p50 / p95 over 2,000 calls                         | 0.088 / 0.187 ms                                                                |
| Admit (all checks), p50 / p95                                     | 0.041 / 0.070 ms                                                                |
| `mountPlan` + `prefetchQueue` (the solve lookup), p50 / p95       | 0.006 / 0.011 ms                                                                |
| Current-stage fetch, high priority, first load                    | 31–76 ms (first `ssrLoadModule` in dev; 1280 is cold)                           |
| Next-stage prefetch, low priority, at idle                        | 3.4–41 ms                                                                       |
| First contentful paint → stage slot painted (`stage:first-paint`) | FCP 296–464 ms, slot 606–867 ms                                                 |
| Agent `POST /runner/stage/spec` → person's slot repainted         | 13–37 ms (SSE version → refetch → paint)                                        |
| Click Review → reviewing slot ready (prefetch hit)                | 156 ms; the slot load is 3–4 ms, the rest is the board's own Review transition  |
| Layout shift caused by the slot subtree                           | 0 entries at 1280 and 390, light and dark                                       |
| Page CLS with the slot                                            | 0.0003 at 1280; 0.018 at 390, from `MAIN,DIV` and span sources outside the slot |

The solve itself isn't on the request path. The committed table is the solve result, so the request path only looks up a row, and `stage_layout { resolve: true }` stays the way to re-solve.

### Security boundary

What a model can emit is one JSON envelope `{ stage, component, spec }`. The spec is a json-render flat spec whose elements may use six types: `Card`, `Alert`, `Badge`, `MetricReadout`, `StatusPill` and `Separator`. Each name is an `@/ui` export. Every prop is a bounded string, a bounded integer or an enum. Props can read board facts with `{ "$state": "/board/…" }`. The catalog has no events, actions, bindings, URLs, HTML strings, class names, style props or slots other than the Card's default slot.

How the catalog and the admit step constrain it, cheapest check first (`admitStageSpec`):

1. Strict envelope (Zod `strictObject`): unknown keys are refused, `stage` must be in `STAGE_IDS`, and the body is capped at 16.5 KB before parsing (`readCapped`, 413 above that).
2. Slot: `component` must be a dynamic component that the solved table mounts for that stage (`review` or `handoff`).
3. Spec bytes: at most 16,384.
4. `stageCatalog.validate`: element shape, catalog types only, and props through `z.strictObject`, so `className`, `style`, `href` and `dangerouslySetInnerHTML` are refused.
5. Root must be a `Card`, so every slot has one frame and ordered reveal steps.
6. `evaluateStaticSpec` with `clientFeatures: "error"`, `maxNodes: 40`, `maxDepth: 4`, `maxValues: 400` and `hasComponent` limited to the server registry.
7. Walk the evaluated tree and refuse any error node (see "What didn't" for why step 6 alone isn't enough).

How injection is prevented:

- Server components (`stage/components.ts`) only call `createElement` with fixed tags, fixed class names and `data-*` values drawn from enums. React escapes every text value, and nothing takes raw HTML.
- The browser never assigns `innerHTML`. `stageFragment` parses the response in an inert `DOMParser` document and rebuilds it from an allowlist: the tags `section`, `h3`, `p`, `div`, `span` and `hr`; classes matching `stage-*` or `type-*` only; four `data-*` attributes with `[a-z0-9-]` values; and `role="note"`. A tampered runner response still can't add script, handlers, links or styles.
- Writes go through the runner's existing guard: cross-site POSTs get 403 and wrong content types get 415. MCP calls carry the runner bearer token, and a spec only ever changes text inside a reserved box. `board_stage_render` is marked `consequentialHint: false` because a `null` spec undoes it.

## What worked

- **Server-only json-render.** `@json-render/react/server` + `renderToStaticMarkup` inside the existing runner is about 100 lines, and the browser gets markup only (+934 B gzip on the entry chunk).
- **Table-driven mounting.** `mountPlan(stage, width)` picks the bucket and the dynamic slot from the solved row, and `visibleDynamic` counts open drawers against the cap (1). Open Questions, Agent or Workspace and the slot gives way.
- **Zero layout shift by construction.** `reserveBox` takes no content input. The slot is `position: fixed` with an explicit size and an inner scroller. The reveal is opacity-only CSS staggered per Card child (`data-step`), and the global reduced-motion rule turns it off. Playwright saw the same bounding box before and after content, and no layout-shift entries from the slot.
- **Prefetch by priority.** The current stage loads with `fetch(…, { priority: "high" })`. `STAGE_NEXT` stages load with `priority: "low"` on `requestIdleCallback`, so Review paints from cache.
- **One route for people and agents.** MCP `stage_catalog` / `stage_render`, WebMCP `board_stage_catalog` / `board_stage_render` and the board all use `/runner/stage/*`. An agent write reaches every open board in tens of milliseconds through one small SSE stream.
- **Properties instead of examples.** fast-check generated hostile specs and found nothing that leaks through the catalog or the sanitizer. The hand-written "state binding" case caught the error-node gap.

## What didn't

- **`status: "ok"` isn't clean.** `evaluateStaticSpec` reports per-element failures (`client_feature`, `invalid_props`) as error nodes inside an `ok` result with empty `warnings`. With `onError: () => null` those elements would silently disappear. Admit now walks the tree (`errorNodes`). This is worth raising upstream.
- **The solved geometry isn't the AppShell geometry.** The table puts the dock at y=732 (1280) and y=776 (390), but the real `BoardDock` starts near y=640. The first browser run had the slot covering the dock's own **Review** button (Playwright: "subtree intercepts pointer events"). I added a `floor` from the real dock's top edge, which is static chrome and never slot content, plus a property test. The real fix is to feed the AppShell's measured chrome into the manifest so the solver knows it.
- **Mobile companion.** At 390 the solved slot (12,504 366×260) is clamped by the dock to 144 px. It overlays the companion's Agent panel and reads cramped (`docs/spikes/img/stage-390-*.png`). On the calm mobile profile the slot should be a companion tab, not an overlay.
- **Real `@/ui` components don't render on the server.** The runner can't import `apps/web` components without inverting the package boundary, so the server components copy the `data-slot` names and use `stage-*` CSS. A Vite SSR build of a tiny `apps/web` entry that the runner loads would close that gap. I didn't try it here.
- **The catalog prompt doesn't fit this use.** `catalog.prompt()` teaches JSONL patch streaming. For a whole-spec tool call, the JSON Schema and four rules (`stageCatalogPayload`) are the useful parts.
- **The CLI bundle broke.** esbuild inlines `react-dom/server` (CommonJS) into the ESM `bin.js`, and `visualizer start` died with `Dynamic require of "util"`. The `cwd.test.ts` check that runs the built CLI caught it. The CLI build banner now defines `require` through `createRequire`.
- **No streaming.** The renders are tiny (under 0.2 ms), so streaming HTML wasn't worth it. Progressive reveal is CSS, not network.

## What to harvest

1. `packages/sdk/src/stageMount.ts`: `mountPlan`, `reserveBox(…, floor)`, `visibleDynamic` and `prefetchQueue`, plus their properties. These are pure and work with any renderer.
2. The admit pipeline order and the error-node walk from `packages/runner/src/stage/render.ts`, for any json-render or A2UI surface that takes model output.
3. The allowlist rebuild in `apps/web/src/features/stage/sanitize.ts` as the second boundary for any server HTML.
4. Measured chrome → manifest: make `scripts/stage-layout-manifest.json` take the AppShell's dock and header heights so the solver and the screen agree, then drop `floor`.
5. MCP and WebMCP tool pairs that share one schema from the SDK and one runner route.

Leave behind: the overlay placement on the mobile companion, and the hand-copied server components in place of real `@/ui` server rendering.

## Invariants

| Invariant                                                                              | Where it is enforced                                                                                       |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Zero shift: the reserved box never depends on content                                  | `reserveBox` signature; `stageMount.test.ts` "zero shift"; `stage.test.tsx` box equal before/after content |
| Zero shift across stages: static chrome and the dynamic box keep one rect per viewport | `stageMount.test.ts` "zero shift across stages"; solver static-slot constraints                            |
| The slot never covers the chrome below it                                              | `reserveBox` `floor`; `stageMount.test.ts` "floor"; `StageSlot` `useDockTop`                               |
| Required components mounted (header, canvas, review/handoff where required)            | Solver hard constraints; `stageMount.test.ts` "required"; `stage.test.tsx` "required component"            |
| Dynamic cap: at most 1 visible dynamic component, drawers count                        | Solver `dyn_cap`; `visibleDynamic`; `stageMount.test.ts` "dynamic cap"; `stage.test.tsx` "dynamic cap"     |
| Catalog-only specs: six `@/ui` types, strict props, Card root, no client features      | `admitStageSpec`; `render.test.ts` "catalog-only specs" (400 generated hostile specs)                      |
| No script, handlers, links or styles in slot markup                                    | Server components; `render.test.ts`; `sanitize.ts` allowlist; `stage.test.tsx` sanitizer property          |
| Bounded cost per spec                                                                  | `STAGE_SPEC_LIMITS`, `readCapped` (413); `render.test.ts` "caps nodes"; `routes.test.ts` "oversized"       |
| Same guard for people and agents                                                       | `checkRequest` ahead of `stage.handle`; `routes.test.ts` cross-site 403; `mcp-stage-render.test.ts`        |
| Mount rules match the solver inputs and `boardMachine`                                 | `stageMount.test.ts` manifest equality and `STAGE_NEXT` replayed through `stepMachine`                     |
| No json-render in the client bundle                                                    | Measured with a `grep` of `apps/web/dist` (not yet a check)                                                |

`flowMachine`, its events, the view map and the Liturgy fixtures didn't change. The slot reads `state.flow` only.

## Screenshots

| 1280 light                              | 1280 dark                             |
| --------------------------------------- | ------------------------------------- |
| ![1280 light](img/stage-1280-light.png) | ![1280 dark](img/stage-1280-dark.png) |
| 390 light                               | 390 dark                              |
| ![390 light](img/stage-390-light.png)   | ![390 dark](img/stage-390-dark.png)   |

This one shows an agent-written spec, posted through `/runner/stage/spec`: ![agent spec at 1280](img/stage-1280-light-agent.png)
