# Visualizer Design Contract

Was / now: Previously, `apps/web` had CSS theme tokens without a component or layout contract, so feature views hand-rolled Tailwind wrappers and drifted on spacing, alignment, and narrow viewports; now every view composes shared layout primitives, `ui-sdk-nova` components, and a deterministic Playwright geometry preflight.

This file is the binding UI contract for `apps/web`. Every human and SI contributor MUST follow it when adding or editing screens.

## 1. Tokens, Themes, Typography & Motion

All visual tokens live in `apps/web/src/index.css`. Components consume semantic Tailwind utilities (`bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `ring-ring`) or gem/phase utilities (`bg-gem-wash`, `text-gem`, `border-gem`, `text-phase`, `bg-phase-wash`).

- **Semantic surfaces, ink & accent:** Light (`:root`) uses warm paper (`--paper` / `--background`), elevated card (`--card`), warm ink (`--foreground`), muted ink (`--muted-foreground`), single deep-teal primary (`--primary`), soft teal wash (`--accent`), destructive (`--destructive`), border/input (`--border`, `--input`), and focus ring (`--ring`). Dark (`.dark`) remaps every token onto dark warm surfaces with light teal `--primary`. `--ui-*` variables mirror the same palette for `@ui-sdk/core/web.css`.
- **12 gem tokens:** `pearl`, `topaz`, `aquamarine`, `sapphire`, `citrine`, `emerald`, `amethyst`, `garnet`, `peridot`, `ruby`, `onyx`, `rosequartz` (each defines `--gem-<name>` and `--gem-<name>-light`). Set `data-gem="<name>"` on the container and style with `bg-gem-wash`, `text-gem`, `border-gem`. Phase chrome uses `data-phase` / `data-flow` with `text-phase`, `bg-phase-wash`, `border-phase`.
- **Typography:** Headings (`h1`, `h2`) use `--font-heading` (`Newsreader Variable`); UI copy uses `--font-sans` (`Inter Variable`); code, IDs, and stage badges use `--font-mono` (`JetBrains Mono Variable`).
- **Strict token rules:**
  - NEVER write raw hex color literals (`#...`) in `apps/web/src/**` outside `apps/web/src/index.css`.
  - MUST meet WCAG AA contrast in both light and dark themes: at least `4.5:1` for normal text and `3:1` for large text, UI controls, and focus indicators.
  - MUST limit each screen to a single primary teal CTA (`bg-primary text-primary-foreground`); secondary actions use `variant="outline"` or `variant="ghost"`.
  - NEVER rely on `border-border` alone to convey state or selection; pair borders with surface wash, text/icon change, or `aria-pressed` / `data-checked`.
  - MUST keep interactive controls at least `44 × 44 px` on touch roles (`data-role="tablet"` / `data-role="mobile"`) and narrow viewports (`min-h-11 min-w-11`; `min-h-12` for segmented controls).
  - Motion MUST stay calm by default (`--ease-gem`, short 150–200 ms transitions) and MUST swap instantly under `@media (prefers-reduced-motion: reduce)` (`motion-reduce:transition-none motion-reduce:animate-none`).

## 2. Component-First Rule & `ui-sdk-nova` Inventory

`apps/web/components.json` is configured for `"style": "ui-sdk-nova"`, `"iconLibrary": "lucide"`, and `"ui": "@/components/ui"`.

- **MUST reuse installed primitives first.** Before writing custom JSX or Tailwind for any control, banner, badge, dialog, or panel, check `apps/web/src/components/ui/` and `apps/web/src/components/`.
- **Install missing standard primitives from `ui-sdk-nova`.** Run `pnpm dlx shadcn@latest add <name>` inside `apps/web`.
- **NEVER pull non-`ui-sdk` Radix copies.** `@ui-sdk/react` owns behavior and the WebMCP agent bridge. If a requested component is not yet available in `ui-sdk-nova`, skip it rather than substituting a non-`ui-sdk` implementation.
- **Custom markup scope:** Only app-specific surfaces (the Excalidraw canvas host, calendar grid cells, and chat transcript body) may use custom markup, and they MUST still compose semantic tokens and installed primitives.

### Currently Installed Primitives

| Primitive | Path | Use for | Never hand-roll instead |
| --- | --- | --- | --- |
| `Badge` | `@/components/ui/badge` | Status chips, counts, event tags, source/provider labels | Raw `<span>` or `<button>` pills with ad-hoc `rounded-full px-2` |
| `Button` | `@/components/ui/button` | Primary, outline, ghost, and icon actions | Raw `<button>` with manual padding, border, and focus rings |
| `Dialog` | `@/components/ui/dialog` | Modal confirmations, settings, focused workflows | Custom fixed-position overlays or manual focus traps |
| `Field` | `@/components/ui/field` | Labeled form controls with helper and error text | Unassociated `<div>` + `<label>` wrappers |
| `Input` | `@/components/ui/input` | Single-line text and search fields | Raw `<input>` with manual border/ring utilities |
| `Separator` | `@/components/ui/separator` | Visual section dividers | Raw `<hr>` or `border-t` utility hacks |
| `Textarea` | `@/components/ui/textarea` | Multi-line notes and prompt fields | Raw `<textarea>` with custom focus styling |
| `ChoiceGroup` / `ChoiceItem` | `@/components/choice` | Single-select option lists reporting human vs agent source | Custom radio lists that bypass `@ui-sdk/react/radio` |
| `Segmented` | `@/components/segmented` | Compact 2–4 option view switches (Board/Code/Preview, Month/Week/Day) | Row of ad-hoc toggle buttons with manual active backgrounds |

### Standard PR 1 Additions (Install from `ui-sdk-nova` Where Available)

| Component | Intended Role |
| --- | --- |
| `card` | Structured content containers, summary blocks, empty-state frames |
| `alert` | Partial-load notices, offline banners, inline error states |
| `collapsible` | Narrow-viewport filter disclosures and expandable detail sections |
| `popover` | Lightweight contextual pickers and inline detail popovers |
| `tabs` | Multi-pane view switching where `Segmented` does not fit |
| `toggle-group` | Multi-select or single-select filter pill strips |
| `select` / `dropdown-menu` | Compact option pickers and overflow action menus |
| `sheet` | Narrow-viewport drawers for filters or secondary panels |
| `tooltip` | Short labels for icon-only toolbar actions |
| `scroll-area` | Bounded scrolling panes inside fixed-height shells |
| `skeleton` | Calm loading placeholders matching final content geometry |

Skip any item above that `ui-sdk-nova` does not publish yet; do not replace it with a non-`ui-sdk` Radix copy.

## 3. Don'ts (Observed Slice 5b Drift Patterns)

The initial Slice 5b `apps/web/src/history-view.tsx` build showed every drift pattern this contract prevents. NEVER repeat these:

- **Local `Pill` helper:** Defining a file-local `function Pill` on raw `<button>` with manual `rounded-full`, `border-2`, and focus classes instead of composing `Badge` or `ToggleGroup`.
- **Hand-rolled banners, disclosures & cards:** Styling partial-load notices, `role="alert"` paragraphs, `Filters, N` disclosure wrappers, and item cards with raw `border` + `rounded-lg` Tailwind utilities instead of `Alert`, `Collapsible`, and `Card`.
- **Mixed ad-hoc spacing:** Scattering `gap-1`, `gap-2`, `gap-3`, `gap-4`, `px-1`, `px-2`, `px-3`, `mt-1`, and `mb-4` across sibling elements inside a single view.
- **Phone first-viewport stack:** Stacking a status banner, multi-row toolbar, and expanded filter pills above the first content row on phones so primary content gets pushed below the fold.
- **Two-line paired nav controls:** Letting `Previous` / `Next` wrap onto two lines at `320 px` instead of locking paired controls in a `flex-nowrap` group.
- **`break-all` in prose:** Putting `break-all` on chat text or links so normal words fracture mid-letter; use `break-words` (`overflow-wrap: anywhere` only on unbroken URLs/tokens).
- **Duplicate Back controls:** Rendering both a shell-level Back button and a second view-level Back button on the same screen.

## 4. Golden Reference Screen & Layout Primitives

### Golden Reference Screen

`apps/web/src/App.tsx` defines the canonical shell: a full-viewport container (`flex h-dvh flex-col gap-3 overflow-hidden bg-background p-3 text-foreground`) with a single top `<header className="flex min-h-9 shrink-0 items-center justify-between gap-2">`. Left chrome holds Back + stage/phase badge + panel toggles; right chrome holds top-level view switches (`History`, `Settings`).

- **MUST reuse the `App.tsx` shell and header.** NEVER invent a second top header bar inside a feature view.
- **Feature views (`apps/web/src/*-view.tsx`)** MUST compose the 6 layout primitives in `apps/web/src/components/layout/` instead of writing raw outer padding or child margin classes (`mt-*`, `mb-*`, `ml-*`, `mr-*`).

### Layout Primitives Contract (`apps/web/src/components/layout/`)

Allowed spacing scale (parent-owned only): `4, 8, 12, 16, 20, 24, 32 px` (Tailwind `gap-1`, `gap-2`, `gap-3`, `gap-4`, `gap-5`, `gap-6`, `gap-8`).

```ts
export type SpaceToken = 1 | 2 | 3 | 4 | 5 | 6 | 8;

export interface ViewShellProps {
  header?: React.ReactNode;
  toolbar?: React.ReactNode;
  filters?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export interface ToolbarRowProps {
  start?: React.ReactNode;
  nav?: React.ReactNode;
  end?: React.ReactNode;
  className?: string;
}

export interface FilterBarProps {
  activeCount: number;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
  className?: string;
}

export interface SectionHeaderProps {
  title: React.ReactNode;
  meta?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export interface StackProps {
  gap?: SpaceToken;
  children: React.ReactNode;
  className?: string;
}

export interface InlineProps {
  gap?: SpaceToken;
  align?: "center" | "baseline" | "start";
  nowrap?: boolean;
  children: React.ReactNode;
  className?: string;
}
```

- **`ViewShell`:** Outer `<main>` container with `min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto`. Owns horizontal/vertical padding for desktop vs narrow viewports and aligns `header`, `toolbar`, `filters`, and `children` on one shared left edge.
- **`ToolbarRow`:** Single-row view toolbar. Keeps control heights uniform, wraps `nav` (paired `Previous`/`Next`, segmented switches) in `flex shrink-0 flex-nowrap items-center`, and exposes a responsive collapse hook for narrow widths.
- **`FilterBar`:** Secondary filter strip. Renders inline on desktop and collapses behind a single `Filters, N` disclosure/sheet on narrow widths (`< 768 px`) so primary content remains in the first viewport.
- **`SectionHeader`:** Heading + optional count/meta + right-aligned action slot, flush with the shared left edge of `ViewShell`.
- **`Stack`:** Vertical flex/grid container owning vertical rhythm via `SpaceToken` only. Children NEVER carry `mt-*` or `mb-*`.
- **`Inline`:** Horizontal flex container owning horizontal rhythm via `SpaceToken`, with `nowrap` for paired controls and consistent `center` or `baseline` alignment.

## 5. One-Viewport Mandate (`#131`) & Zero-Overflow Rules

Every screen is verified across four canonical viewports in both light and dark themes, and in both default and reduced motion:

- **Desktop:** `1280 × 800`
- **Phones:** `390 × 844`, `360 × 800`, `320 × 568`

Mandatory invariants:

1. **First-viewport fit:** The primary workspace and first actionable content row MUST begin inside the first viewport (`firstContent.top < window.innerHeight`) on all 4 widths.
2. **Zero horizontal overflow:** `document.documentElement.scrollWidth <= window.innerWidth` MUST hold on all 4 widths, both with filters/disclosures closed and with them open.
3. **Single-line paired controls:** `Previous` / `Next` groups and `Segmented` switches MUST stay `flex-nowrap` on one line without wrapping or clipping at `320 px`.
4. **No clutter on detail views:** Secondary view filters and overview banners MUST NOT render on item/detail screens.

## 6. Automated Preflight (`pnpm check:ui`) & Geometry Checks

Run `pnpm check:ui` before opening any UI PR. All checks are deterministic DOM/geometry assertions (OS-independent, with zero flaky pixel-diff CI blockers):

1. **Zero horizontal overflow:** Assert `scrollWidth <= innerWidth` at `1280×800`, `390×844`, `360×800`, and `320×568` in both closed and open filter/disclosure states.
2. **First-viewport fit:** Assert `firstContent.boundingBox().y < viewport.height` at all 4 viewports.
3. **Shared left edges:** Assert `Math.abs(a.x - b.x) <= 1` across header, toolbar, filter bar, and primary content container.
4. **Uniform control heights & touch targets:** Assert `Math.abs(a.height - b.height) <= 1` for sibling controls inside a `ToolbarRow`, and `height >= 44 && width >= 44` on narrow viewports.
5. **Single-line nav groups:** Assert every button inside a paired nav group (`Previous`/`Next`, `Segmented`) shares the same `y` band (`Math.abs(a.y - b.y) <= 1`) with no clipping outside the viewport.
6. **Accessibility & static token check:** Run `@axe-core/playwright` for WCAG AA with zero violations, plus a static scan banning raw hex literals in `apps/web/src/**` (excluding `apps/web/src/index.css`).
7. **Fresh PR screenshots:** Capture and attach fresh light and dark screenshots at `1280×800` and narrow widths (`390×844`, `320×568`) for every touched route.

**Biome GritQL warnings:** Enable lightweight Biome GritQL warning rules on `apps/web/src/*-view.tsx` to flag arbitrary Tailwind values (`p-[...]`, `bg-[#...]`, `gap-[...]`) and raw child margin classes (`mt-*`, `mb-*`, `ml-*`, `mr-*`) inside layout primitives.

## 7. Screenshot Self-Critique Checklist (Before Opening a PR)

Inspect your fresh light and dark screenshots at `1280` and `320` before requesting review:

- [ ] **Hierarchy:** One clear primary teal CTA; Newsreader heading leads the screen; secondary controls sit visually quiet.
- [ ] **Alignment:** Header, toolbar, filter bar, and first content row share one crisp left edge with zero jagged indents.
- [ ] **Spacing rhythm:** Vertical and horizontal gaps come from `Stack` / `Inline` on the `4..32 px` scale; no cramped or orphaned margins.
- [ ] **`#131` first-viewport fit:** Primary content is immediately visible above the fold on `1280×800`, `390×844`, `360×800`, and `320×568`.
- [ ] **Density & wrapping:** No text clipped, no `break-all` word fractures, no two-line `Previous`/`Next` pairs, zero sideways scrollbars.
- [ ] **All states:** Empty, loading, partial, offline, and error states use `Alert` / `Card` / `Skeleton` primitives and keep a clear recovery action.
- [ ] **Reduced motion & keyboard:** Swaps are instant under reduced motion; Tab order is logical and every focused control shows a visible `ring-ring` outline.

## 8. `AGENTS.md` Pointer Block

Paste this exact block into the root `AGENTS.md`:

```markdown
## Design & UI

Read `DESIGN.md` before adding or editing any screen in `apps/web`.
Reuse `@/components/ui/*` and `@/components/layout/*` first; install missing standard primitives from `ui-sdk-nova` (`pnpm dlx shadcn@latest add <name>` in `apps/web`) and never hand-roll Tailwind replicas or non-`ui-sdk` Radix copies.
Keep the `App.tsx` shell and header, follow the `#131` one-viewport and zero-overflow rules across `1280 / 390 / 360 / 320 px`, and use semantic tokens from `apps/web/src/index.css` with zero raw hex literals.
Run `pnpm check:ui` and inspect fresh light/dark screenshots at `1280` and `320 px` against the checklist in `DESIGN.md` before opening a PR.
```

## 9. Production and Hidden Layers

- **Is this setup needed at all?** Yes. Slice 5b required three review rounds because layout alignment, phone first-viewport fit, and component reuse were only checked manually after implementation. Moving those rules into `DESIGN.md`, shared layout primitives, and `pnpm check:ui` removes recurring review churn.
- **Abuse, spam & rate limits:** None at runtime. `DESIGN.md`, Biome rules, and `pnpm check:ui` run locally and in CI with no external network requests or runtime endpoints.
- **Backend contract:** None. This contract is strictly a frontend UI and test layer. Requiring `ui-sdk-nova` primitives preserves `@ui-sdk/react` semantics and the WebMCP agent bridge without altering backend routes or schemas.
- **GDPR data & consent:** No personal data is collected or stored. Automated preflight runs and PR screenshots MUST use synthetic fixture data only — never real user prompts, session transcripts, or secrets.
- **How it fails:** Playwright geometry and `@axe-core/playwright` checks fail with the exact viewport, selector, and measured bounding box or violation so the author can fix the root cause in one pass. Biome GritQL rules start as warnings so they steer builders without blocking urgent hotfixes. Unavailable `ui-sdk-nova` components are skipped cleanly during install rather than breaking builds or pulling incompatible Radix packages.
