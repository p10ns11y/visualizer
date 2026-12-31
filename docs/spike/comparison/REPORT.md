# Direct Harness vs Visualizer Comparison (`opencode` / `opencode/iceman-free`)

Both tracks ran on `laptop-1` using the exact same harness (`opencode`) and model (`opencode/iceman-free`, zero marginal spend).

---

## Track 1 — Fresh Empty Folder: Building Plan Studio

**Prompt:**

> `App that draws building plans, 2D and 3D with surrounding weather and seasonal light and wind and other environmental and interior details`

### Metrics & Outcomes

| Metric                               | Direct (Verbatim Prompt)                                   | Direct (Explicit Build Nudge)                                                                        | Visualizer (Staged ACP Journey)                                                                                                                    |
| ------------------------------------ | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Wall-clock time**                  | `19.7s`                                                    | `470.9s` (`7m 51s`)                                                                                  | `1,033.6s` (`17m 14s`, 6 turns)                                                                                                                    |
| **Result builds & runs**             | **No** (`0` files created; stopped to ask what to produce) | **Partial** (manual `python3 -m http.server`; requires internet CDN for Three.js)                    | **Yes** (auto-booted local Vite dev server, offline bundled deps)                                                                                  |
| **Files & stack**                    | `0` files                                                  | `3` static files (`index.html`, `styles.css`, 1,582-line `app.js`, no `package.json`, no TypeScript) | `26` modular TypeScript/React/Tailwind/Three.js files + `3` design references (`design/direction.md` + 2 candidates)                               |
| **Console / page errors**            | N/A                                                        | `0` / `0`                                                                                            | `0` / `0`                                                                                                                                          |
| **Horizontal overflow (1280 / 390)** | N/A                                                        | `0 px` / `0 px`                                                                                      | `0 px` / `0 px`                                                                                                                                    |
| **2D plan quality**                  | N/A                                                        | Clipped off right edge; oversized furniture protrudes outside walls                                  | Auto-fitted with margins, dimensions, door swings, windows, furniture inside rooms, trees outside, scale bar, compass, sun-path arc                |
| **3D & atmosphere quality**          | N/A                                                        | Building clipped in corner; solid flat roof obscures interiors                                       | Centered 3D building with exterior trees, live weather/temperature atmosphere shift, cutaway roof toggle, wind toggle, orbit controls              |
| **Mobile `390x844` first fold**      | N/A                                                        | Entire first screen consumed by Tools panel; canvases pushed below fold                              | Both 2D Floor Plan and 3D View visible immediately above the fold                                                                                  |
| **Visual design & carryover**        | None                                                       | Generic system-font white cards + raw HTML `<select>` controls                                       | Dedicated Design stage (`impeccable` skill) produced `Daylight Vellum` vs `Night Draft`, faithfully carried into the real app                      |
| **Live browser verify & revise**     | None                                                       | None                                                                                                 | Caught 1 defect in live Chromium, attached both 1280px & 390px PNGs over ACP (`imagesAttached: 2`), revised 4 TSX files, passed `7/7` interactions |

### Side-by-Side Screenshots — Building Plan Studio

#### Desktop `1280x800`

| Direct (`opencode/iceman-free`)                                                    | Visualizer (`opencode/iceman-free`)                                                  |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| ![Direct Desktop 1280](../comparison/screenshots/building-direct-desktop-1280.png) | ![Visualizer Desktop 1280](../building-plan-studio/screenshots/app-desktop-1280.png) |

#### 3D / Weather Interaction `1280x800`

| Direct (`opencode/iceman-free`)                                          | Visualizer (`opencode/iceman-free`)                                                        |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| ![Direct 3D 1280](../comparison/screenshots/building-direct-3d-1280.png) | ![Visualizer 3D Weather 1280](../building-plan-studio/screenshots/app-3d-weather-1280.png) |

#### Mobile `390x844`

| Direct (`opencode/iceman-free`)                                                | Visualizer (`opencode/iceman-free`)                                              |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| ![Direct Mobile 390](../comparison/screenshots/building-direct-mobile-390.png) | ![Visualizer Mobile 390](../building-plan-studio/screenshots/app-mobile-390.png) |

---

## Track 2 — Existing Project (`p10ns11y/collab-finder`): Discover Quick Intake Change Request

**Change request:**

> `On the Discover screen, add a Quick Intake card above the opportunity empty state where you can enter a role title or URL, choose a priority (High, Normal, Watch), and click Stage Role to add it to a local staged-roles list with remove buttons so the browser preview is immediately useful offline, keeping desktop 1280px and mobile 390px clean with zero horizontal overflow.`

### Metrics & Outcomes

| Metric                                    | Direct (`opencode/iceman-free`)                                              | Visualizer (`opencode/iceman-free`)                                                                                                    |
| ----------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Change request time**                   | `170.2s`                                                                     | **`164.9s` (`5.3s` faster)** (+ `100.2s` one-time Open folder onboarding: understanding, `archify-lite` architecture, live dev server) |
| **Builds & runs**                         | Yes (`pnpm type-check` & `pnpm run build` pass; dev server started manually) | Yes (`pnpm type-check` pass, `pnpm run dev` restarted and verified automatically)                                                      |
| **Console / page errors**                 | `0` / `0`                                                                    | `0` / `0`                                                                                                                              |
| **Horizontal overflow (1280 / 390)**      | `0 px` / `0 px`                                                              | `0 px` / `0 px`                                                                                                                        |
| **Survives page reload (`localStorage`)** | **No** (`false`)                                                             | **Yes** (`true`)                                                                                                                       |
| **Visual & responsive craft**             | `offline` label floated mid-header on desktop; URL truncated on 390px mobile | Clean right-aligned `offline`, compact single-row desktop bar, colored `High`/`Watch` badges, full multi-line wrap on 390px mobile     |
| **Live browser verification**             | None                                                                         | Automatic `1280x800` & `390x844` Chromium verification (`4/4` interactions passed)                                                     |
| **Rollback & architecture context**       | None                                                                         | Grounded 5-node `archify-lite` SVG + one-click `Rewind to v1` file snapshot + sandboxed tool boundary                                  |

### Side-by-Side Screenshots — `collab-finder` Change Request

#### Desktop `1280x800`

| Direct (`opencode/iceman-free`)                                           | Visualizer (`opencode/iceman-free`)                                                         |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| ![Direct Collab Desktop 1280](screenshots/collab-direct-desktop-1280.png) | ![Visualizer Collab Desktop 1280](../collab-finder/screenshots/app-edited-desktop-1280.png) |

#### Mobile `390x844`

| Direct (`opencode/iceman-free`)                                       | Visualizer (`opencode/iceman-free`)                                                     |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| ![Direct Collab Mobile 390](screenshots/collab-direct-mobile-390.png) | ![Visualizer Collab Mobile 390](../collab-finder/screenshots/app-edited-mobile-390.png) |

---

## What Visualizer Sent Over ACP, What It Added, What It Lost, and What We Fixed

Full redacted Building Plan ACP prompts and tool samples are committed in [`../building-plan-studio/records/acp-trace.json`](../building-plan-studio/records/acp-trace.json).

### ACP Traffic Breakdown

- **Building Plan Studio (6 ACP turns, `25,265` prompt chars total + `4` native PNG image blocks):**
  1. `understanding` (`14.0s`, `2,101` chars, `0` tools): Stack selection + 4-step plan JSON.
  2. `shaping` (`38.4s`, `2,886` chars, `0` tools): `archify-lite` v1 blueprint spec + flow graph JSON.
  3. `designing` (`225.0s`, `4,658` chars, `27` tools): Loads `impeccable` skill and authors `design/direction.md` + 2 full HTML design references (`Daylight Vellum`, `Night Draft`).
  4. `building` (`568.8s`, `11,960` chars, `127` tools): Carries over chosen design brief + `direction.md` + candidate HTML excerpts + architectural/3D/mobile requirements into a real multi-file Vite/React/TS/Tailwind/Three.js app.
  5. `verify-revise` pass 1 (`75.8s`, `1,827` chars, `2` attached PNGs, `3` tools): Sends desktop/mobile verification report and screenshots.
  6. `verify-revise` pass 2 (`79.2s`, `1,833` chars, `2` attached PNGs, `25` tools): SI fixes `App.tsx`, `ToolRail.tsx`, `PlanEditor.tsx`, `Scene3D.tsx`, rebuilds cleanly, and passes `7/7` interactions.
- **`collab-finder` Existing Project (3 ACP turns, `45,836` prompt chars total):**
  1. `folder-understanding` (`30.6s`, `39,978` chars, `0` tools): Breadth-first monorepo overview across all four workspaces.
  2. `folder-shaping` (`63.0s`, `2,279` chars, `0` tools): Cited 5-node `archify-lite` codebase architecture.
  3. `folder-edit` (`157.9s`, `3,579` chars, `81` tools): Focused change prompt with mapped architecture context, `localStorage` persistence guidance, and build/type-check requirement, followed by live Chromium verification.

### What Visualizer Added vs Lost

- **Added:** Eliminated the verbatim-prompt stall (`0` files -> real `26`-file app); real Vite/React/TS/Tailwind/Three.js architecture instead of a CDN-dependent 3-file monolith; dedicated Design stage with visible design carryover; cited `archify-lite` architecture diagrams; sandboxed per-call `allow_once` permissions with human consent outside the folder; native ACP desktop/mobile screenshot verification & revision loop; offline `localStorage` persistence and faster turn time on `collab-finder`; one-click `Rewind` checkpoints.
- **Lost (Tradeoff):** On greenfield apps, running Understanding + Shaping + Design + Multi-file Build + 2 Verify/Revise passes took `1,033.6s` vs `470.9s` for an unverified 3-file static direct build (`+562.7s` wall-clock time for dramatically higher engineering, visual, and mobile quality). On the existing-folder edit, Visualizer was `5.3s` _faster_ than direct once the folder was opened (`164.9s` vs `170.2s`), with a `100.2s` one-time onboarding step when first opening the folder.

### Fixes Made in This Round so Visualizer Beats Direct

1. **Fixed OpenCode `external_directory` (`kind: "other"`) skill read stalls (`packages/runner/src/journeySandbox.ts`):** OpenCode sent `kind: "other"` before reading read-only skill references (`impeccable/reference/craft-floor.md`), causing 30s consent timeouts per file (90s+ wasted and Design failures). Allowing non-mutating reads strictly inside `readOnlySkillRoots` eliminated all skill stalls while keeping writes and outside paths consent-protected.
2. **Fixed monorepo codebase blindness (`packages/runner/src/journey.ts`):** Replaced depth-first 120-file scanning with breadth-first scanning + sensitive-path exclusion so real monorepos like `collab-finder` surface root manifests and every workspace package accurately.
3. **Fixed deep-file edit detection & added live browser verification for existing-folder edits (`packages/runner/src/journey.ts`):** Replaced the bloated 42 KB file dump on folder edits with a compact architecture-guided prompt, tracked tool-edited paths directly inside `SandboxBoundary`, added `localStorage` guidance, and added headless Chromium `1280x800`/`390x844` verification & revision.
4. **Hardened path redaction & added `acp-trace.json` (`packages/runner/src/journeySandbox.ts`, `packages/runner/src/journey.ts`):** Redacted leading-slash-free host paths and temp sandbox prefixes so every persisted trace and failure record stays leak-free.
5. **Sharpened 2D/3D & mobile build guidance (`packages/runner/src/journey.ts`):** Added auto-fit 2D framing, exterior tree placement, cutaway roof 3D visibility, and above-the-fold mobile canvas placement.
