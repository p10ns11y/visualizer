# Visualizer Design Contract

This document is the binding UI contract for `apps/web`. Every contributor follows it when adding, updating, or removing screens.

## 1. Tokens, Themes, Typography & Motion

All visual tokens live in `apps/web/src/index.css`. Components consume semantic Tailwind utilities (`bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `ring-ring`) or gem/phase utilities (`bg-gem-wash`, `text-gem`, `border-gem`, `text-phase`, `bg-phase-wash`).

- **Semantic surfaces, ink & accent:** Light (`:root`) maps warm paper (`--background`), elevated card (`--card`), warm ink (`--foreground`), muted ink (`--muted-foreground`), a single deep-teal primary (`--primary`), soft teal wash (`--accent`), destructive (`--destructive`), border/input (`--border`, `--input`), and focus ring (`--ring`). Dark (`.dark`) remaps every token onto dark warm surfaces with light teal `--primary`. `apps/web/src/index.css` imports `@ui-sdk/core/layer.css` (headless structural/a11y rules only), never `@ui-sdk/core/web.css`, and wraps every style rule in explicit CSS cascade layers (`@layer base`, `@layer components`, `@layer utilities`) so Tailwind v4 utilities always win (`INV-045`).
- **Why `@ui-sdk/core/web.css` was dropped (PR #253) & optional backfill note:** `@ui-sdk/core/web.css` (89.5 KB standalone theme for non-Tailwind apps) was removed in PR #253 while keeping `@ui-sdk/core/layer.css` (1.7 KB structural/SSR/hidden-slot plumbing) because `@ui-sdk` behavior lives in JavaScript and `web.css` default rules collided with Tailwind v4 utilities. Three minor convenience rules carried by `web.css` were intentionally not backfilled: (1) global `touch-action: manipulation` and `-webkit-tap-highlight-color: transparent` on interactive elements for mobile tap feel, (2) a fallback `:focus-visible` outline on bare `<a>` / `<summary>` elements outside shadcn primitives, and (3) `overscroll-behavior: contain` on scrollable overlays. Any of these can be added later as a ~6-line `@layer base` rule in `apps/web/src/index.css` if needed; do not re-import `web.css`.
- **12 gem tokens:** `pearl`, `topaz`, `aquamarine`, `sapphire`, `citrine`, `emerald`, `amethyst`, `garnet`, `peridot`, `ruby`, `onyx`, `rosequartz` (each defines `--gem-<name>`, `--gem-<name>-light`, and computed `--gem-glow` in OKLCH). Set `data-gem="<name>"` on a container and style with `bg-gem-wash`, `text-gem` (icons/pips only), `border-gem`, and `.gem-halo`. Phase chrome uses `data-phase` / `data-flow` with `text-phase`, `bg-phase-wash`, `border-phase`, and `.phase-halo`. Text sits only on paper, card, or `--gem-wash` (`>= 4.5:1`); Teal (`--primary`) remains the sole primary CTA.
- **8 dual-theme diagram presets & 7 semantic roles:** `apps/web/src/index.css` defines `--diagram-*` tokens for both light (`:root[data-preset="..."]`) and dark (`:root.dark[data-preset="..."], .dark[data-preset="..."]`) across eight calibrated presets (`editorial` default). The 8 dual-theme preset palettes, 7-role semantic color system, and live-flow visual treatment are adapted with attribution from [Archify](https://github.com/tt-a1i/archify). Selection persists in `localStorage` under `visualizer.preset.v1` via `apps/web/src/shell/preset.ts`, applies `data-preset` to `document.documentElement`, and is exposed in Settings as **Canvas preset**. Each preset provides canvas/lane/edge tokens (`--diagram-bg`, `--diagram-grid`, `--diagram-mask`, `--diagram-lane-fill`, `--diagram-lane-stroke`, `--diagram-arrow`, `--diagram-arrow-emphasis`, `--diagram-arrow-security`, `--diagram-arrow-dashed`, `--diagram-edge-label`) plus `--diagram-<role>-fill`, `--diagram-<role>-stroke`, and contrast-safe `--diagram-<role>-card-fill` for all seven semantic diagram roles (`frontend`, `backend`, `database`, `cloud`, `security`, `messagebus`, `external`). Opt-in live canvas motion uses `.archify-live .archify-comet` (`archify-comet-flow`) and `.archify-live .archify-node-pulse` (`archify-node-ripple`), both disabled under `@media (prefers-reduced-motion: reduce)`.

  | Preset        | Group       | Light Canvas | Dark Canvas | Character                |
  | :------------ | :---------- | :----------- | :---------- | :----------------------- |
  | `editorial`   | Engineering | `#f2eee5`    | `#181611`   | Warm paper & ruled ink   |
  | `classic`     | Engineering | `#f4f5f7`    | `#020617`   | Crisp neutral cards      |
  | `signal-flow` | Engineering | `#f4f9fc`    | `#030711`   | Motion-forward telemetry |
  | `blueprint`   | Engineering | `#edf7fa`    | `#06131f`   | Technical drafting grid  |
  | `sketch`      | Illustrated | `#ffffff`    | `#162922`   | Whiteboard & chalk       |
  | `pastel`      | Illustrated | `#f7f8fb`    | `#171920`   | Soft modern sketch       |
  | `playbook`    | Illustrated | `#fcfcfd`    | `#13161d`   | Crisp illustrated cards  |
  | `notebook`    | Illustrated | `#faf6ee`    | `#151c27`   | Graph paper & ink wash   |

- **Typography (codified voices, weights & italics):**

  | Voice                | Font Family                               | Weight / Style                    | Tracking & Line-Height            | Utility / Component                | When to Use                                             |
  | :------------------- | :---------------------------------------- | :-------------------------------- | :-------------------------------- | :--------------------------------- | :------------------------------------------------------ |
  | **Display Serif**    | `--font-heading` (`Newsreader Variable`)  | `400`–`500` (never `700`)         | `-0.02em`, `1.05`–`1.15`          | `.type-display` (`h1`, `h2`)       | Page headings, surface titles, section headers          |
  | **Editorial Italic** | `--font-heading` (`Newsreader Variable`)  | `400 italic`                      | normal                            | `.type-emphasis`                   | Subtle hints, conceptual callouts, quotes               |
  | **UI Body**          | `--font-sans` (`Inter Variable`)          | `400`                             | `-0.011em` light / `0.012em` dark | default body                       | Descriptions, helper text, prose                        |
  | **UI Control**       | `--font-sans` (`Inter Variable`)          | `500`                             | `-0.011em` light / `0.012em` dark | `.type-ui-label`                   | Buttons, pills, tabs, nav items, form labels            |
  | **UI Strong**        | `--font-sans` (`Inter Variable`)          | `600`                             | `-0.011em`                        | `.type-strong`                     | High-signal emphasis inside body copy or alerts         |
  | **Mono Label**       | `--font-mono` (`JetBrains Mono Variable`) | `500` uppercase                   | `+0.07em`, `0.72rem`              | `.type-eyebrow` / `MonoLabel`      | Section kickers, status badges (`SAVED`, `IN PROGRESS`) |
  | **Mono Data**        | `--font-mono` (`JetBrains Mono Variable`) | `500` `tabular-nums`              | normal                            | `.type-mono-num` / `MetricReadout` | Timestamps, counts, metrics, diffs, JSON                |
  | **Agent Log Mono**   | `--font-mono` (`JetBrains Mono Variable`) | `300` (light/thin) `tabular-nums` | `0.78rem`, `1.5`                  | `.type-log`                        | Streaming agent logs, tool traces, console output       |

- **Strict token rules:**
  - Never write raw hex color literals (`#...`) in `apps/web/src/**` outside `apps/web/src/index.css`.
  - Meet WCAG AA contrast in both light and dark themes: at least `4.5:1` for normal text and `3:1` for large text, UI controls, and focus indicators.
  - Limit each screen to at most one visible primary CTA (`bg-primary text-primary-foreground`); secondary actions use `variant="outline"` or `variant="ghost"`.
  - Never rely on `border-border` alone to convey state or selection; pair borders with surface wash, text/icon change, or `aria-pressed` / `data-checked`.
  - Keep interactive controls at least `44 × 44 px` on touch roles (`data-role="tablet"` / `data-role="mobile"`) and narrow viewports (`min-h-11 min-w-11`; `min-h-12` for segmented controls).
  - Keep motion calm (`--ease-gem`, 150–200 ms transitions) and instant under `@media (prefers-reduced-motion: reduce)`.
  - Never place a visible focus ring on a non-input element during initial page load.

## 2. Design-System Swap Boundary (`@/ui`)

All UI controls, layout primitives, and `@ui-sdk/react` bindings sit behind a single internal barrel: `apps/web/src/ui/index.ts` (`@/ui`).

- **Feature code (`src/features/**`, `src/shell/**`, `src/App.tsx`, `src/main.tsx`, `src/layout-fixture.tsx`) imports UI exclusively from `@/ui`.** Never import `@ui-sdk/*`, `@radix-ui/*`, or `@/components/ui/*` directly inside features.
- **Swapping design systems** touches only:
  1. `apps/web/src/ui/` (the adapter barrel and composite wrappers) and `apps/web/src/components/ui/` (the `ui-sdk-nova` primitives)
  2. `apps/web/src/index.css` (semantic color, radius, typography, and motion tokens)
- **Install missing primitives from `ui-sdk-nova`:** run `pnpm dlx shadcn@latest add <name>` inside `apps/web`, then re-export the primitive from `apps/web/src/ui/index.ts`. Never pull non-`ui-sdk` Radix copies.
- **Custom markup scope:** Only app-specific surfaces (the Excalidraw canvas host, calendar grid cells, and chat transcript body) may use custom markup, and they still compose semantic tokens and `@/ui` primitives.

### Installed Primitives (`@/ui`)

- **Controls & feedback:** `Alert`, `AlertDialog`, `Badge`, `Button`, `Card`, `Collapsible`, `Dialog`, `DropdownMenu`, `Empty`, `Field`, `FileInput`, `Input`, `Popover`, `Radio`, `RadioGroup`, `RadioGroupItem`, `RadioIndicator`, `SegmentedControl`, `Separator`, `Switch`, `SwitchThumb`, `SwitchField`, `Textarea`, `Toast`, `Toggle`, `ToggleGroup`, `TokenInput`, `TriggerMenu`, `ChoiceGroup` / `ChoiceItem`, `Segmented`, `createConfirm`, `toast`, `OverlayHost`. Every styled visual `@ui-sdk/react/*` primitive lives exclusively in `apps/web/src/components/ui/` (`ui-sdk-nova`) and is re-exported through `apps/web/src/ui/index.ts` (`INV-046`). `Switch` thumb geometry is verified strictly contained inside its track in both checked and unchecked states (`INV-047`).
- **Observatory & surface primitives:** `MonoLabel`, `StatusPill`, `SurfaceCard`, `MetricReadout`, `ErrorFallbackCard`. Adaptate surface, payload, or action rejects fail closed in `SurfaceView` with `ErrorFallbackCard`, `role="alert"`, and the exact reject reason in visible text plus `data-adaptate-reason`.
- **Layout:** `ViewShell`, `ToolbarRow`, `FilterBar`, `SectionHeader`, `Stack`, `Inline` (`SpaceToken = 1 | 2 | 3 | 4 | 5 | 6 | 8`).
- **Agent bridge:** `createAgent`, `registerTools`, `createHistory`, `definePrimitive`, `createTokenInputController`.

## 3. AppShell & Feature-Slice Contract

`apps/web/src/shell/AppShell.tsx` renders the single canonical full-viewport frame (`flex h-dvh flex-col gap-3 overflow-hidden bg-background p-3 text-foreground`) with one shell chrome bar (`<header className="shell-header grid min-h-9 shrink-0 items-center gap-2">`) placed at the top on Surface 1 (`phase === "empty"`) and anchored cleanly below the multimodal input dock on active boards (`phase !== "empty"`).

- **`headerStart` (Left):** `Questions` toggle (Sapphire) followed by the board phase pill (`Drafting` / `Picked` / `Refining` / `Reviewing` / `Handed off`) on Desktop/Tablet; compact Home (`Start`) + phase pill on Mobile.
- **`headerCenter` (Center):** `Start` (Home) pill paired with `Zen` (Onyx) on Desktop/Tablet.
- **`headerEnd` (Right):** `Agent` toggle (Amethyst), `Workspace` projects toggle (Pearl), and `Settings` (`Theme`: System / Light / Dark; `Canvas preset`: Engineering — Editorial / Classic / Signal Flow / Blueprint; Illustrated — Sketch / Pastel / Playbook / Notebook).
- **Mutually exclusive panels & consistent `Esc ×` controls:** Managed by `workspaceUiMachine`. Across desktop and tablet viewports, `Questions`, `Agent` (with a dedicated bottom-center Full view footer), and `Workspace` open as transform-based overlay drawers (`clamp(320px, 34vw, 460px)`, default closed) with safe insets above the canvas sheet bar so opening or switching drawers never shifts or resizes the canvas. Rapid `Questions` → `Agent` → `Projects` switches keep a 0 px canvas delta and skip render-time `getComputedStyle`. `Questions` enters from the left margin, `Agent` and `Workspace` from the right. Opening any panel closes any other active panel, and every drawer and popover exposes a consistent `Esc ×` close control.
- **Blocking confirms:** `HostConfirm` and `DialogContent` use `fixed inset-0 m-auto h-fit` so every blocking modal centers in the viewport and its backdrop blocks background pointer events. Anchored popovers stay next to their trigger.
- **Agent connect sidebar:** The Agent panel keeps harness status from a PATH check (`Installed`, `Not installed`, or `Only on mac-mini`), a Grok / Claude Code / Claude Agent / Gemini selector, the exact command (`grok agent stdio` and the matching executable plus flags for each harness) labelled **Command to run** / **Running command** / **Last command**, and one primary button whose label matches the one connection state (**Connect**, **Connecting…**, **Disconnect**, **Try again**). Rows and the button use `aria-disabled` at full opacity, never `disabled`. The heading and status stay fixed, and the command plus the primary button stay pinned in a footer under the harness list, which scrolls with a chevron cue when it overflows. An unavailable Claude Code names its reason in a note pinned between the harness list and the footer, even when another row is selected, with “Claude Agent uses the same Claude adapter here.” The note never scrolls away, so it shows at 320 × 568. Scroll edges never slice a text line: rows show whole or not at all (`INV-023`). Once connected, the conversation replaces the harness list, fills the drawer, and scrolls inside it, with any pending approval first (“Grok needs your answer.”), then each dock prompt and its streamed reply in a polite live region labelled “Conversation with Grok”. Tool rows keep their status word at every width; Allow, Decline, and the dock Send/Stop are 44 px tall. The footer reads **Full view** (or the back label) and is hidden under 768 px. Listing never starts ACP. A bundle staged by **Start in agent** shows above the harness list as **Handoff attached** (artifact chips, a **Send to … on connect** switch, and **Clear**); once connected, a one-line handoff row with **Update handoff** sits above the running command. Permission tabs, ACP / MCP / SDK disclosures, New session, and the Web folder picker stay out of this panel.
- **Static bottom-right canvas sheet bar (`Design | Preview | System | + | Unsaved / Saving / Saved`):** The cue tracks the project file write. An edit shows `Unsaved` at once, the write shows `Saving`, and `Saved` appears only after that project write succeeds. A later session write cannot cover a failed project save.
  - **Design (first tab):** Dedicated read-only Elyx canvas (`ElyxCanvas`) rendering 2x Retina `--no-annotations --max-size 2880` PNGs with `appearance` + multi-axis `@context` switching, 1x document-aligned layer hitboxes, trackpad/wheel pan & pinch zoom, Semantic Passport inspection (copyable `meta.code`, tokens, on-demand Resolved CSS), and **Markup in Freehand** handoff. Unkeyed custom prompts show a Design empty state with Freehand and Open Local agent actions instead of a worked-example screen. A board opened through **Open folder** adds a slim folder bar (name, kind, opt-in **Start dev server**, rescan, design source) and, for a codebase without design files, the Design choice screen (library, Figma link, `.elyx`, or None). The **Open folder** entry is an outline chip beside the examples, never a second primary CTA. Opening a worked example binds the matching `design/screens/*.elyx` file when preflight and `/integrations/elyx` report those screens. Code Components preview via `ElyxRenderRoot` (`apps/web/package.json` `elyx.root`), and team SI workflows live in `.agents/elyx/workflows/`.
  - **System:** Dedicated `ArchifyLiteCanvas` with top-left semantic role legend, top-right zoom/export HUD, bottom-left `READ | % | Still · Live | Visual identity | KB` HUD, and a separate bottom-right `View | Edit` mode container. System diagram edits persist on the project snapshot and restore on reload or project switch. **Download SVG (.svg)** writes a self-contained standalone file with zero `var(--` references and concrete `#rrggbb` hex colors resolved from the active preset and light/dark appearance (`INV-035`), plus machine-readable `data-node-id` / `data-kind` / `data-edge-id` / `data-from` / `data-to` groups and plain `<text>` labels. The export menu also offers **Download Mermaid (.mmd)** and **Copy Mermaid** via `projectToMermaid` (`INV-036`), alongside **Copy IR JSON**. On mobile (`<= 599 px`), selecting **System** under the companion **Notes** tab renders the read-only System canvas with `44 × 44 px` touch targets and full SVG + Mermaid export.
  - **Built page viewer:** Artifact HTML opens in an inline `@/ui` dialog with `Esc ×` close. The preview iframe uses `sandbox="allow-scripts"` only.
  - **Handoff JSON:** Deterministic export includes trimmed prompt text when present, attachment metadata, the System spec, `systemMermaid`, and the active Elyx file ref. Reviewing boards offer Download Mermaid beside Download JSON. The Start harness receives the same Mermaid in its handoff JSON. Once handed off, the Handoff section offers **Start in agent** (primary, full width, 44 px) and **Export handoff** (outline) under the summary; the icon downloads stay in the footer.
  - **Freehand images:** Excalidraw image insert calls `addFiles` for every binary sync, skips item commits while `pendingImageElementId` is set, and returns the tool to selection as soon as the picture lands.
  - **Live surface models:** Admitted A2UI `dataModels` persist on the project snapshot, restore fail-closed, and clear on `leaveProject`. Catalog names stay `Field` / `Switch` / `Select`; A2UI 0.9.1 maps them as `Field`↔`TextField`, `Switch`↔`CheckBox`, `Select`↔`ChoicePicker`.
  - **Freehand (`+`):** Dedicated Excalidraw canvases keyed by sheet ID, each with a `×` button. Removal asks through `createConfirm()` on the app `OverlayHost` (`Remove {sheet}?` / `Delete sheet` with destructive confirm, `Esc ×` dismiss, and `data-agent-confirm` on Delete sheet), then `toast()` reports the result. The toast viewport sits at the top center (`top-4 left-1/2 -translate-x-1/2 z-50`) so it clears desktop header controls and the mobile Home / Picked / Settings bar.
- **`children`:** The active feature view. Never invent a second top-level application header bar inside a feature view.

### Geometry kernel & RoleContract locks

`apps/web/src/shell/geometry-kernel.ts` is the Layer 2 math prover for AppShell geometry. It provides an original six-op branchless circuit (`input`, `const`, `affine`, `mul`, `relu`, `step`) with exact, forward-mode AD, interval arithmetic, and 1D Taylor evaluators, plus Breakpoints isolation, interval-bisection Prove, piecewise-linear Differentiate (`f + JΔ`), and Direction (`∂f/∂p`).

```mermaid
flowchart LR
  inputs["viewportW / viewportH / header slots / dynamicReveal"] --> circuit["buildShellGeometryCircuit"]
  circuit --> prove["proveShellRoleContracts"]
  circuit --> jac["verifyZeroStaticShift"]
  circuit --> parity["Playwright 1px DOM parity"]
```

`ROLE_CONTRACTS` budgets:

| Role      | `viewportW` | `viewportH` | `headerCenterW` | `headerEndW` | `dynamicReveal` |
| :-------- | :---------- | :---------- | :-------------- | :----------- | :-------------- |
| `mobile`  | `280–767`   | `560–932`   | `0–0`           | `36–80`      | `0–1`           |
| `tablet`  | `768–1023`  | `768–1366`  | `0–120`         | `36–120`     | `0–1`           |
| `desktop` | `1024–3840` | `720–2160`  | `0–120`         | `36–120`     | `0–1`           |

Shell constants follow `AppShell` and `index.css`: `p-3` = 12 px padding, `gap-3` = 12 px vertical gap, `min-h-9` = 36 px header, `gap-2` = 8 px header gap, the `@media (max-width: 359px)` grid switch at `360px`, and the mobile-role 44 px touch header at widths `<=599`. Violation outputs `viol.headerContainment`, `viol.headerOverflow`, `viol.stageMinWidth`, `viol.stageMinHeight`, `viol.touchTargetMin`, and `viol.staticShift` stay `<= 0` when the lock holds. `reveal.opacity` and `reveal.offset` follow `dynamicReveal`; static must-show header and shell geometry do not.

Invariants: `INV-048` interval-proves every RoleContract with zero `"violated"` or `"unknown"` boxes; `INV-049` locks `|∂(staticControl)/∂(dynamicReveal)| === 0`; `INV-050` checks Playwright 1 px parity between DOM bounding boxes and the kernel.

### Device Surface Profiles & Workspace Layers

`packages/sdk/src/capabilities.ts` resolves every viewport into one of three profiles:

- **Desktop:** Deep focus — sidebar-free Surface 1 (with compact `Continue` pill for returning users). A custom free-text prompt stays on Surface 1 until the person picks a ranked type, and `ProductFlow` yields that slot in place. After a pick, the full-viewport Surface 2 canvas (`100% × 100%`) sits above the multimodal dock and bottom workspace bar, with transform-based overlay drawers for `Questions` / `Agent` / `Workspace` (`clamp(320px, 34vw, 460px)`, default closed, safe insets clearing the bottom canvas sheet bar so the canvas never shifts or resizes). `Questions` opens once on a fresh explicit type pick and stays closed on reload. `Zen` mode (`100vw × 100vh` isolated canvas with a bottom-center `Talk | Exit Zen` pill). Entering Zen unmounts `VoiceDock` and stops every live microphone session.
- **Tablet:** Pen-first full-viewport canvas hero with floating overlays.
- **Mobile:** Calm companion — Surface 1 shows the single latest session and a prompt field. A custom free-text prompt reveals a horizontal ranked type rail with a peeking next card. Resuming a session opens the **Mobile Companion** with a clean 3-item header (`Start`, Stage pill, `Settings`), full-height `Agent` (default) / `Questions` / `Notes` companion tabs, and a thumb-zone tweak dock (zero squished Excalidraw strip, zero colliding header controls).
- **Start-screen bundle:** Surface 1 renders without loading `BoardView`, Excalidraw, Mermaid, or the Design / System canvases. Those chunks load after a workspace opens. Settings Light theme keeps unselected `System` / `Dark` labels, the dialog close `×`, and the `Refining` status pill on semantic tokens at WCAG AA (`4.5:1` text, `3:1` UI).

### Archive-First Rule

When simplifying a surface or removing unbacked UI, move the code to `apps/web/src/archive/` rather than deleting it or leaving dead controls visible. Every visible click must work end-to-end.

### Declarative Feature Registry (`apps/web/src/shell/registry.ts`)

Each product area lives in `apps/web/src/features/<name>/` and exports a `FeatureDef`:

```ts
export type FeatureDef = {
  id: FeatureId;
  order: number;
  matches?: (ctx: AppContext) => boolean;
  headerStart?: (ctx: AppContext) => ReactNode;
  headerEnd?: (ctx: AppContext) => ReactNode;
  render?: (ctx: AppContext) => ReactNode;
};
```

Adding, updating, or removing a feature touches only its folder under `src/features/<name>/` and its entry in `FEATURES` inside `src/App.tsx`.

### Journey surface (spike)

`features/journey` takes the whole stage while a journey runs. The top always shows one status line in plain words, the path (Start · Understand · Shape · Build · Run) with the current stage marked, and at most one primary action. The body changes with the stage: Understand shows SI's goal and plan, Shape grows the architecture, flow and three looks in place, Build lights the parts as SI writes files with a side column of writes and checks, Run shows the live app with one change box and Finish. The side column opens only when the stage needs it. Below 1024 px it stacks; below 640 px the path shows only the current label. The six views (past, present, futures, system, cost, risk; solid and skeletal) stay behind **More views** and keys 1–6, and Escape returns to the same place. The live app keeps one iframe for the whole journey. Motion is 0.24 s and turns off for reduced motion.

### Layout & Spacing Rules

- Allowed spacing scale (parent-owned only): `4, 8, 12, 16, 20, 24, 32 px` (`gap-1` through `gap-8`).
- Compose `Stack` and `Inline` for vertical and horizontal rhythm; never put child margin utilities (`mt-*`, `mb-*`, `ml-*`, `mr-*`) on feature children.
- Keep paired controls (`Previous`/`Next`, `Segmented`) on one line with `flex-nowrap` across all viewports.
- Use `break-words` for prose (`break-all` only for unbroken URLs/tokens/paths).
- Never render a duplicate Back control alongside the shell Back button.
- Never render local raw `<button>`, `<input>`, `<select>`, `<dialog>`, or `<textarea>` elements outside `src/ui/` and `src/components/ui/`.
- Do not render secondary overview filters or banners on item detail views.
- Mark every screen's primary interactive content (board dock/canvas, calendar grid/empty/agenda) with `data-slot="primary-content"`.

## 4. One-Viewport & Zero-Overflow Mandate

Every screen is verified across four canonical viewports in both light and dark themes and in both default and reduced motion:

- **Desktop:** `1280 × 800`
- **Mobile:** `390 × 844`, `360 × 800`, `320 × 568`

Mandatory invariants:

1. **First-viewport fit:** `[data-slot="primary-content"]` must start above `0.55 * viewport.height` on desktop and `0.65 * viewport.height` on mobile.
2. **Zero horizontal overflow:** `document.documentElement.scrollWidth <= window.innerWidth` on all four widths, with filters closed and open.
3. **Single-line paired controls:** Paired nav buttons share the same `y` band (`<= 1 px` delta) with no clipping.
4. **Single primary CTA:** At most one visible `bg-primary` control per screen.
5. **No initial non-input focus ring:** No non-input element displays a visible focus ring on initial load.
6. **Zero WCAG AA violations:** `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`) passes with zero tracked exceptions.

## 5. Toolchain & Verification (`Vite+`)

The monorepo uses **Vite+** (`vite-plus`) configured in root `vite.config.ts`:

- **`pnpm check:ui-architecture`** — runs `scripts/check-css-and-primitives.mjs`, failing the build if `@ui-sdk/core/web.css` is imported, any unlayered style rule appears in `apps/web/src/index.css`, any visual `@ui-sdk/react/*` or `@radix-ui/*` primitive is imported outside `apps/web/src/components/ui/`, any raw HTML form/dialog control appears in feature/surface/shell/flow/UI code (except hidden `FileInput`), or any ad-hoc hex color literal appears outside `index.css` (`INV-045`, `INV-046`).
- **`pnpm exec vp check`** — runs Oxfmt, Oxlint (including type-aware rules and `tsrs-lint` type checking), and custom UI rules (`scripts/oxlint-ui-rules.mjs`) enforcing `error`-level bans on raw HTML controls, arbitrary Tailwind brackets, child margins, and direct `@ui-sdk/*` / `@radix-ui/*` imports with zero view-level overrides.
- **`pnpm exec vp test`** — runs Vitest across all workspace projects (`apps/web`, `packages/sdk`, `packages/runner`, `packages/cli`).
- **`pnpm exec vp run build`** (or `pnpm build`) — runs the production Vite/Rolldown web build and CLI bundle.
- **`pnpm test:handoff`** — verifies `boardMachine`, Snapshot v1, and deterministic handoff SHA-256.
- **`pnpm docs:mermaid`** — parses every Mermaid diagram in `README.md` and `docs/`.
- **`pnpm preflight`** — checks the Elyx CLI, the six worked-example `.elyx` screens, and the six HTML previews before install, build, `dev`, or `start`.
- **`pnpm test:parity`** — starts the built app and the Vite dev server and checks that both expose the same Design screens and example previews.
- **`pnpm check:ui`** — runs `apps/web/ui-check/preflight.spec.ts`, `apps/web/ui-check/geometry-containment.spec.ts`, and `apps/web/ui-check/geometry-kernel-parity.spec.ts` (static raw-hex scan, bounding-box containment for `Switch` thumbs / `Radio` indicators / interactive cards, geometry, overflow, first-viewport fit, CTA count, initial focus ring, touch targets, WCAG AA axe checks, and 1 px kernel parity). Set `UI_SCREENSHOTS=<dir>` or `UI_CASCADE_SHOTS=<dir>` to emit fresh light/dark screenshots.

All preflight fixtures and screenshots use synthetic data only.

## 6. Screenshot Review Checklist

Before opening a UI change, inspect fresh light and dark screenshots at `1280` and `320 px`:

- [ ] At most one clear primary teal CTA; Newsreader heading leads the screen; secondary controls stay quiet.
- [ ] Header, toolbar, filter bar, and primary content share one left edge with zero jagged indents.
- [ ] Spacing comes from `Stack` / `Inline` on the `4..32 px` scale with no orphaned child margins.
- [ ] Primary content begins inside the first-viewport threshold on `1280`, `390`, `360`, and `320 px`.
- [ ] Zero clipped text, zero two-line `Previous`/`Next` pairs, and zero horizontal scrollbars.
- [ ] Empty, loading, partial, offline, and error states use `Alert` / `Card` / `Empty` with a clear recovery action.
- [ ] Reduced motion swaps instantly; Tab order is logical; no non-input element shows a focus ring on initial load.

## Future Ideas (Study First — Not Scoped Yet)

- **Interactive Calculus-of-Interfaces geometry overlay mode (do not implement yet):** Explore an optional Visualizer mockup view that renders the app with live interval-math overlays highlighting the exact pixel breakpoints where layout jumps or bends, powered by the `geometry-kernel.ts` interval-bisection engine. Hold implementation until further study of the Calculus of Interfaces site is complete.
