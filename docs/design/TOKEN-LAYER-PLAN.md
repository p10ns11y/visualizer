# Visualizer: token layer and primitives plan

> Code paths named in this file, such as `packages/core` and `apps/web`, are on the [`prototype` branch](https://github.com/p10ns11y/visualizer/tree/prototype). They are reference reading, not code to reuse: the build starts from a clean `main`.

> Rebuild: [docs/handoff/06-design-system.md](../handoff/06-design-system.md) is the current reference. Where this file disagrees with it or with `tokens.ts`, those win.

> This is the plan. `apps/web/src/tokens.css` on main is the truth for what exists today; where the two differ, main wins. Token names below such as `--p-*`, `--bg`, `--surface`, `--fg`, `--primary`, `--ring`, `--edge-control`, `--button-*` and `--ui-*` are planned for token PRs 2 to 6 and are not on main yet.

**Status: revision 3 (palette, fonts and dark mode decided).** Token PR 1 (#76) and 1b (#80) are merged; PRs 2 to 6 follow this plan, and the theme switch goes live in PR 4.
**Written against:** `p10ns11y/visualizer` main, first at `72331b7`; section 0 was refreshed at `f553294` (after #80). Date: 9 Dec 2026 (Europe/Stockholm).
**Evidence** (all in `../evidence/token-layer/`): `gem-contrast.py` and `gem-ratios.txt` (light theme: gems, teal, audit and ui-sdk pairs); `gem-contrast-dark.py` and `gem-ratios-dark.txt` (dark theme, 132 checks). `../diagrams/gems.png` shows the gem values on main in both themes. The earlier neutral and periwinkle draft is retired (section 2.5) and its scripts are not kept.

**Was / now:** Was: tokens grew screen by screen in one light theme, gem colours reached text and controls by hand (garnet and aquamarine mid as text, a third red for errors, 1.2:1 input edges), nothing mapped them to ui-sdk, and there was no dark theme. Now: paper, teal, ink and the twelve gems are the one colour system, set as three token tiers where every colour carries a light and a dark value through `light-dark()`, with a lint lock and a theme switch, and primitives with every state rendered in both themes come before any screen work. Features stay paused until then.

**Decisions (all answered by the owner, none open):**

1. **Look:** keep the warm paper `#F3EDE4` and teal `#0F5C50` look. The gems are the colour system. The neutral and periwinkle choices from an earlier draft are dropped.
2. **Fonts:** keep Newsreader, Inter and JetBrains Mono, self-hosted. Instrument Sans and Geist Mono are dropped from the plan (section 2.6).
3. **Dark mode:** ships with the first round. Tokens carry `light-dark()` values from PR 1, the state sheet renders both themes from PR 3, and the theme switch goes live in PR 4 (sections 2.14 and 5).

---

## 0. What main has today (at `f553294`, after #80)

| Area                                  | Where                                                                                         | What is there                                                                                                                                                                                                                                                                                            |
| ------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Token source                          | `packages/core/src/view/tokens.ts` (`colorPairs`, `gems`, `gemGroups`, `cssTokens`, `themes`) | Every colour token holds `{ light, dark }`. `pnpm tokens:write` (`scripts/write-tokens.ts`) writes `apps/web/src/tokens.css`.                                                                                                                                                                            |
| Token output                          | `apps/web/src/tokens.css`                                                                     | `:root` with `color-scheme: light` and `light-dark()` colours. `:root[data-theme="dark"]` sets `color-scheme: dark`. An `@supports not (color: light-dark(white, black))` block carries hex fallbacks. Nothing sets `data-theme` in the app yet.                                                         |
| Colour                                | same                                                                                          | `--paper`, `--card`, `--surface-raised`, `--inset`, `--tint`, `--tint-strong`, `--teal`, `--teal-hover`, `--line-ui`, `--teal-line`, `--warm-line`, `--ink`, `--muted`, `--disabled`, `--on-teal`, `--scrim` and the shadow tones.                                                                       |
| Gems                                  | same                                                                                          | `--gem-<id>`, `--gem-<id>-light` and `--gem-<id>-glow` for the twelve gems, except `--gem-garnet-light` and `--gem-rose-quartz` (mid), which #80 dropped. Role aliases: `--stage-*`, `--actor-agent-*`, `--moment-*`.                                                                                    |
| Type, spacing, radius, shadow, motion | same                                                                                          | `--font-*`, `--size-*`, `--weight-*`, `--space-1` to `--space-7`, `--pad-*`, `--r-*`, `--shadow-soft`, `--shadow-bar`, `--ease-out`, `--ease-settle`, `--dur-press`, `--dur-move`, `--dur-morph`, `--dur-stage`, `--dur-reduce`, `--burst-duration`. `--danger`, `--dur-hover` and `--ease-in` are gone. |
| Contrast and token-use tests          | `packages/core/src/view/*.test.ts`                                                            | Contrast checks on both themes, and a token-use test that catches dead tokens and unused aliases.                                                                                                                                                                                                        |
| Not on main                           | n/a                                                                                           | The primitive and component tiers (`--p-*`, `--button-*`, `--input-edge`, `--log-pip-*`), the semantic names `--bg`, `--surface`, `--fg`, `--primary`, `--ring` and `--edge-control` (today `--line-ui` carries that edge), the `--ui-*` mapping, the lint lock, the theme switch and the state sheet.   |

Everything else in this plan was read at `72331b7` and `93c01bd` and may have moved; check `tokens.css`, `styles.css` and `motion.css` on main before building from a line below.

---

## 1. Principles

1. Tokens, then primitives, then screens. A screen may only use semantic or component tokens, never primitives or literals.
2. Pixel-identical first. The new tiers ship with aliases that resolve to today's light values, so PR 1 changes no pixel in light. The only visible changes before the primitives pass are the contrast and rule repairs in the separate audit-fix PR, and dark itself when PR 4 turns it on. Palette, fonts and dark mode are decided (section 6).
3. `tokens.ts` stays the single source. `tokens.css` stays generated. The contrast test reads the same source.
4. Both themes, always. No colour token ships with one value, and no check passes in only one theme.
5. The core path stays at 10 clicks and 4 steps. The skeleton golden (`e18905ce…f784`), handoff determinism and TTV stay within noise on every PR.

---

## 2. Token layer spec

### 2.1 Tiers

| Tier      | Name pattern                  | Who may use it         | Example                                                                                                              |
| --------- | ----------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Primitive | `--p-<family>-<step>`         | Only the semantic tier | `--p-gem-sapphire-mid`, `--p-paper`, `--p-teal`                                                                      |
| Semantic  | `--<role>`                    | Primitives and screens | `--bg`, `--surface`, `--fg`, `--primary`, `--ring`, `--edge-control`, `--gem-sapphire-light`, `--stage-asking-light` |
| Component | `--<component>-<part>-<prop>` | Only that primitive    | `--button-height`, `--input-edge`, `--log-pip-garnet`                                                                |

Aliases: every current name (`--paper`, `--card`, `--teal`, `--ink`, `--muted`, `--line-ui`, `--warm-line`, `--gem-<id>`, `--r-card`, `--dur-press` …) stays as a semantic alias that resolves to today's value. Each is listed in a deprecation table in `tokens.ts` and is removed only after the last screen stops using it. Brand values stay hex in `tokens.ts`, because the palette is defined in hex and every ratio below was checked on those hex values. Derived states use `color-mix(in oklch, …)` with a hex fallback.

### 2.2 Colour: paper, ink, teal (light and dark)

Every colour token holds a pair in `tokens.ts`: `{ light, dark }`. The light column is today's value, so light stays pixel-identical. The dark column was tuned in OKLCH on the same warm hue (about 72°) as the paper, so dark paper and card are warm brown-black, not neutral grey (section 2.14.2 gives the recipe).

| Semantic                    | Light (today's alias)      | Dark                     | Use                                                                               |
| --------------------------- | -------------------------- | ------------------------ | --------------------------------------------------------------------------------- |
| `--bg`                      | `#F3EDE4` (`--paper`)      | `#16120D`                | Page ground                                                                       |
| `--surface`                 | `#FFF9F0` (`--card`)       | `#221D18`                | Cards, panels, field fill                                                         |
| `--surface-raised`          | `#FFF9F0`                  | `#29241F`                | Popovers, menus, dialogs (a step up in dark, same as card in light)               |
| `--inset`                   | `#F6F0E5`                  | `#1C1712`                | Quiet inset areas, hover fill                                                     |
| `--tint`                    | `#E2EEE7`                  | `#172F2A`                | Selected fill, gap card fill                                                      |
| `--tint-strong`             | `#CFE3DA`                  | `#1A3832`                | Stronger selected fill                                                            |
| `--fg`                      | `#1F1B16` (`--ink`)        | `#F1ECE4`                | Text                                                                              |
| `--fg-muted`                | `#5E574C` (`--muted`)      | `#BBB3A6`                | Quiet text                                                                        |
| `--fg-disabled`             | `#8A8376` (`--disabled`)   | `#7A736A`                | Disabled text (exempt from 1.4.3)                                                 |
| `--primary`                 | `#0F5C50` (`--teal`)       | `#55AA9A`                | Main action fill, selected edge, focus ring, links                                |
| `--primary-hover`           | `#0B4A40` (`--teal-hover`) | `#64BEAD`                | Hover and pressed (pressed adds an inset shadow, no new colour)                   |
| `--on-primary`              | `#FFF9F0` (`--on-teal`)    | `#081613`                | Text on primary                                                                   |
| `--ring`                    | `#0F5C50`, full strength   | `#55AA9A`, full strength | Focus outline                                                                     |
| `--edge-control`            | `#5E8782` (`--line-ui`)    | `#658E89`                | Input, textarea, select, toggle and unchecked box edges                           |
| `--edge-hairline`           | `#E3D9C9` (`--warm-line`)  | `#322D26`                | Dividers and card outlines that carry no meaning                                  |
| `--edge-soft`               | `#A4C3C0` (`--teal-line`)  | `#335450`                | Decoration only                                                                   |
| `--scrim`                   | `rgba(31, 27, 22, 0.18)`   | `rgba(6, 4, 2, 0.6)`     | Modal backdrop                                                                    |
| `--danger` (removed in #80) | `#A33A2E`                  | `#E29098`                | Was a third red outside the system. No longer on main; kept here for the history. |

Teal is the only primary and the only selected colour in both themes. In dark it is lighter (`#55AA9A`, OKLCH 0.68 0.086 180) and its text is dark (`#081613`), because a dark teal fill would not hold 3:1 against a dark page. A selected chip, card or tab has the `--tint` fill, a 2px `--primary` edge and a check or label, so selection never rests on a fill alone. Derived states, with both themes in one declaration:

```css
:root {
  --danger-wash: light-dark(#e4c9cd, #432528);
  --danger-wash-hover: light-dark(color-mix(in oklch, #e4c9cd, #9a3a48 12%), color-mix(in oklch, #432528, #d06d78 10%));
  --danger-wash-pressed: light-dark(
    color-mix(in oklch, #e4c9cd, #9a3a48 24%),
    color-mix(in oklch, #432528, #d06d78 18%)
  );
}

@supports not (color: color-mix(in oklch, red, blue)) {
  :root {
    --danger-wash-hover: light-dark(#dbb8bd, #502c2f);
    --danger-wash-pressed: light-dark(#d2a7ad, #5a3135);
  }
}
```

The dark mix is lighter-touch (10% and 18%) because mixing a bright dark-theme mid into the wash lifts it faster: at 24% the ruby border on the pressed wash fell to 2.94:1 and failed, so the dark percentages were cut until it passed (section 2.4).

### 2.3 Gems: the semantic tier

**Where they live today.** `packages/core/src/view/tokens.ts` holds `gemIds`, `gems` (each with `id`, `name`, `meaning`, `where`, `mid`, `light`, `glow`), `gemGroups` (legacy group labels: stages, actors, moments) and `cssTokens`, which writes `--gem-<id>`, `--gem-<id>-light` and `--gem-<id>-glow`. `tokens.css` is generated from it. Glow is mid at 32% alpha, written as an `rgba()` string.

| Tier       | Names                                                                                | Notes                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Primitive  | `--p-gem-<id>-mid`, `-light`, `-glow`                                                | The 36 values from `tokens.ts`.                                                                               |
| Semantic   | `--gem-<id>-mid`, `--gem-<id>-light`, `--gem-<id>-glow` (TS: `gem.<id>.mid`)         | `--gem-<id>` (today's mid name) stays as an alias of `-mid`. The explicit `-mid` name makes misuse greppable. |
| Role alias | `--stage-<name>-*`, `--actor-<name>-*`, `--moment-<name>-*` (TS: `stage.asking.mid`) | Map onto the semantic names. Screens use roles, never gem names.                                              |

| Role                   | Gem      | Mid / light           | Role                       | Gem         | Mid / light           |
| ---------------------- | -------- | --------------------- | -------------------------- | ----------- | --------------------- |
| `stage.asking`         | sapphire | `#3A5680` / `#CAD4E2` | `moment.open-decision`     | peridot     | `#5F702C` / `#DDE3C9` |
| `stage.editing`        | emerald  | `#2A6840` / `#C9E3D3` | `moment.first-answer`      | citrine     | `#8F7A18` / `#E9E2C4` |
| `stage.choosing-tools` | amethyst | `#6A4A78` / `#DACDDF` | `moment.error` (also stop) | ruby        | `#9A3A48` / `#E4C9CD` |
| `stage.building`       | topaz    | `#8F5A22` / `#E7D7C6` | `moment.paused`            | onyx        | `#3A3530` / `#D6D3CE` |
| `stage.done`           | pearl    | `#7E756A` / `#E4DCCF` | `moment.template-change`   | rose quartz | `#9A606C` / `#DFCDD1` |
| `actor.you`            | garnet   | `#6E3336` / `#E2CBCC` | `actor.agent`              | aquamarine  | `#1E6A72` / `#C6E3E6` |

`tokens.ts` also exports a typed `stageGem` map (`asking` to sapphire, `editing` to emerald, `choosingTools` to amethyst, `building` to topaz, `done` to pearl). Code that needs the gem for a stage reads that map, and never builds `--gem-${name}` strings by hand.

**Rules (from the palette sheet, enforced in section 4).**

1. **Mid** is only for sprites, pips, borders, outlines and glows. Never a text colour and never a control fill.
2. **Light** is a wash that can hold ink. Ink or muted text on any light passes AA.
3. **Citrine mid** is never used behind type, nor as any fill that could carry type.
4. **Glow** is decoration only. It is mid at 32% alpha and measures 1.44 to 1.81:1 against paper, so it never carries meaning alone.
5. Meaning never rests on hue alone: each gem use has a label, a shape or a position that says the same thing.

**Dark.** The same five rules hold for the dark variants (section 2.14.3), and every dark ratio is in section 2.4b.

### 2.4 Contrast: every claim checked (light; dark follows in 2.4b)

Script: `../evidence/token-layer/gem-contrast.py` (WCAG 2 ratio on the hex values). Paper `#F3EDE4`, card `#FFF9F0` (read in `tokens.css`), ink `#1F1B16`, muted `#5E574C`. **Every claim in the palette sheet holds; none fails.** The repo's `contrast.test.ts` agrees (its min and max values match mine to two decimals).

| Gem         | ink on light | muted on light | mid on paper | mid on card | mid on own light |
| ----------- | ------------ | -------------- | ------------ | ----------- | ---------------- |
| sapphire    | 11.44        | 4.77           | 6.39         | 7.11        | 4.97             |
| emerald     | 12.56        | 5.24           | 5.72         | 6.36        | 4.89             |
| amethyst    | 11.23        | 4.68           | 6.30         | 7.01        | 4.81             |
| topaz       | 12.17        | 5.07           | 4.94         | 5.49        | 4.09             |
| pearl       | 12.59        | 5.24           | 3.89         | 4.32        | 3.33             |
| garnet      | 11.13        | 4.64           | 8.24         | 9.16        | 6.23             |
| aquamarine  | 12.66        | 5.28           | 5.37         | 5.97        | 4.62             |
| peridot     | 12.97        | 5.40           | 4.70         | 5.22        | 4.14             |
| citrine     | 13.16        | 5.48           | **3.63**     | 4.04        | 3.25             |
| ruby        | 11.03        | 4.60           | 5.87         | 6.53        | 4.40             |
| onyx        | 11.47        | 4.78           | 10.42        | 11.58       | 8.12             |
| rose quartz | 11.24        | 4.69           | 4.23         | 4.70        | 3.23             |
| **Needs**   | 4.5          | 4.5            | 3.0          | 3.0         | 3.0              |

- Lowest text ratio on a wash: muted on ruby light 4.60. Lowest mid on paper: citrine 3.63 (matches the sheet). Thin margins: muted on the ruby, garnet, rose quartz and amethyst washes (4.60 to 4.69), and mid on its own light for citrine, rose quartz and pearl (3.23 to 3.33).
- Forbidden uses that fail by design: ink on citrine mid 4.05 and card on citrine mid 4.04. That is why citrine mid never sits behind type.
- **Contrast alone would allow some forbidden uses.** Ruby mid as text on card measures 6.53 and white on ruby mid 6.83. The ban on mid as text and as control fill is a system rule, not a ratio limit. I follow the rule. A solid ruby button would be a rule change for the owner to make, and I have not proposed it.

| Teal and neutrals                                       | Ratio                                 | Needs                                                                                                |
| ------------------------------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| teal on paper / card / inset / tint / tint-strong       | 6.77 / 7.52 / 6.94 / 6.61 / 5.87      | 4.5 as text, 3.0 as ring, fill or selected edge                                                      |
| white on teal / `#FFF9F0` on teal / white on teal-hover | 7.87 / 7.52 / 10.16                   | 4.5                                                                                                  |
| ink on paper / card / inset / tint / tint-strong        | 14.71 / 16.35 / 15.09 / 14.36 / 12.76 | 4.5                                                                                                  |
| muted on paper / card / inset / tint / tint-strong      | 6.13 / 6.82 / 6.29 / 5.99 / 5.32      | 4.5                                                                                                  |
| `--edge-control` on paper / card / inset / tint         | 3.43 / 3.81 / 3.52 / 3.35             | 3.0                                                                                                  |
| `--edge-control` on tint-strong                         | **2.97**                              | 3.0. Fails by 0.03, so control edges never sit on tint-strong. Selected edges use teal there (5.87). |
| ink on the scrim over paper                             | 10.20                                 | 4.5                                                                                                  |

The "full-strength focus ring" and "3:1 input edge" fixes I proposed for the periwinkle draft are already met by teal and `--line-ui` on paper. The one place main misses them is the input and textarea edge, which uses `--warm-line` (section 2.8). Disabled text is exempt from 1.4.3 and is not in the table.

#### 2.4b Contrast, dark theme

Script: `../evidence/token-layer/gem-contrast-dark.py`, output `gem-ratios-dark.txt` (132 checks). It computes the dark values from the OKLCH recipe and checks them with the same WCAG 2 formula as the light script. Dark paper `#16120D`, card `#221D18`, inset `#1C1712`, ink `#F1ECE4`, muted `#BBB3A6`.

| Gem (dark)  | ink on wash | muted on wash | mid on paper | mid on card | mid on own wash |
| ----------- | ----------- | ------------- | ------------ | ----------- | --------------- |
| sapphire    | 11.36       | 6.43          | 6.00         | 5.38        | 4.30            |
| emerald     | 11.14       | 6.31          | 6.74         | 6.04        | 4.74            |
| amethyst    | 11.53       | 6.53          | 5.99         | 5.36        | 4.35            |
| topaz       | 11.49       | 6.51          | 6.60         | 5.91        | 4.78            |
| pearl       | 11.41       | 6.46          | 6.99         | 6.26        | 5.03            |
| garnet      | 11.56       | 6.55          | 5.10         | 4.57        | 3.72            |
| aquamarine  | 11.23       | 6.36          | 6.70         | 6.01        | 4.75            |
| peridot     | 11.24       | 6.36          | 7.13         | 6.39        | 5.05            |
| citrine     | 11.37       | 6.44          | 7.80         | 6.99        | 5.60            |
| ruby        | 11.64       | 6.59          | 5.45         | 4.89        | 4.00            |
| onyx        | 11.41       | 6.46          | 4.34         | 3.89        | 3.12            |
| rose quartz | 11.56       | 6.55          | 6.44         | 5.78        | 4.70            |     | **Needs** | 4.5 | 4.5 | 3.0 | 3.0 | 3.0 |

All 12 gems pass every column. Lowest values: ink on a wash 11.14 (emerald), muted on a wash 6.31 (emerald), mid on paper 4.34 and on card 3.89 (onyx), mid on its own wash 3.12 (onyx). The dark washes have far more margin for text than the light ones (muted is 6.3 to 6.6 here against 4.6 to 5.5 in light).

| Dark teal and neutrals                                                 | Ratio                                         | Needs                                           |
| ---------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------------------- |
| teal on paper / card / inset / tint / tint-strong / raised             | 6.75 / 6.05 / 6.44 / 5.15 / 4.59 / 5.56       | 4.5 as text, 3.0 as ring, fill or selected edge |
| `--on-primary` `#081613` on teal / on teal-hover                       | 6.70 / 8.38                                   | 4.5                                             |
| ring (teal) on paper / card / inset / tint / tint-strong               | 6.75 / 6.05 / 6.44 / 5.15 / 4.59              | 3.0                                             |
| ink on paper / card / inset / tint / tint-strong / raised              | 15.85 / 14.21 / 15.13 / 12.10 / 10.79 / 13.07 | 4.5                                             |
| muted on paper / card / inset / tint / tint-strong / raised            | 8.98 / 8.04 / 8.56 / 6.85 / 6.11 / 7.40       | 4.5                                             |
| `--edge-control` on paper / card / inset / tint / tint-strong / raised | 5.13 / 4.60 / 4.90 / 3.92 / 3.49 / 4.23       | 3.0                                             |
| Ink over paper under the dark scrim                                    | 16.82                                         | 4.5                                             |
| Destructive control: ink on wash / hover / pressed                     | 11.64 / 10.25 / 9.27                          | 4.5                                             |
| Destructive control: ruby mid border on wash / hover / pressed         | 4.00 / 3.52 / 3.19                            | 3.0                                             |
| Ruby mid border on card / paper                                        | 4.89 / 5.45                                   | 3.0                                             |
| Removed `--danger` `#E29098` on card / ruby wash                       | 6.90 / 5.66                                   | 4.5                                             |
| Glow (mid at 26% on dark paper), all 12                                | 1.36 to 1.62                                  | decoration only                                 |

**Failures while tuning, and the fixes** (four; the first three are real, the fourth is a deliberate negative check):

1. The first dark `--edge-control` (OKLCH L 0.590) measured **2.93** on tint-strong (needs 3.0, the same near-miss light has at 2.97). Fixed by raising it to L 0.615 (`#658E89`): 3.49 on the final tint-strong, and at least 3.49 on every surface. Dark therefore has no "never put a control edge on tint-strong" exception.
2. Teal text on `--tint-strong` measured **4.28** (needs 4.5) with tint-strong at OKLCH L 0.335. Fixed by darkening tint-strong to L 0.315 (`#1A3832`): now 4.59. Ink on it is 10.79 and the edge on it 3.49.
3. The ruby mid border on the pressed destructive wash measured **2.94** (needs 3.0) with a 24% mix. Fixed by using 10% and 18% mixes in dark: hover 3.52, pressed 3.19.
4. Ink `#F1ECE4` on citrine mid `#BCA753` measures **2.03**. This is the "citrine mid never behind type" rule showing up as a number. It is not a defect. Note that dark ink `#16120D` on that mid would measure 7.80, so contrast alone would allow dark text on a citrine fill in this theme. The rule bans it anyway, in both themes, and the lint lock enforces it.

Two things the dark ratios would permit but the rules forbid, so the lint lock must hold in dark too: ruby mid as text on card (4.89) and any mid as a control fill with dark text on it.

### 2.5 Neutral, periwinkle and coral: what happens

| From the earlier draft                                | Decision                                                                                                                                             |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cool neutral base (background, card, muted, accent …) | Dropped. Paper, card, inset, tint, ink and muted are the neutral tier.                                                                               |
| Periwinkle primary and ring                           | Dropped. Teal is primary, selected and ring.                                                                                                         |
| Coral destructive                                     | Dropped. Ruby carries error, stop and destructive meaning, within the gem rules (section 2.9).                                                       |
| Pastel chart colours                                  | Replaced by gem lights and mids (section 2.12).                                                                                                      |
| Kept from the draft                                   | The 4px spacing base, control heights 26/32/38/44, the radius and type scales as proposals, the 3px ring width, and the elevation and motion scales. |
| Old `--danger` `#A33A2E`                              | A third red outside the system. Removed in #80.                                                                                                      |

### 2.6 Type

The fonts are the three already on main. Nothing new is added, nothing is hosted elsewhere.

| Token            | Value                                                                                                                                                                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--font-display` | `"Newsreader", "Newsreader Fallback", Georgia, "Times New Roman", serif`. Weight 500. Display and the questions only.                                                                                                                                                                                  |
| `--font-ui`      | `"Inter", "Inter Fallback", system-ui, -apple-system, "Segoe UI", sans-serif`. Weights 400, 500, 600. The UI.                                                                                                                                                                                          |
| `--font-mono`    | `"JetBrains Mono", "JetBrains Mono Fallback", ui-monospace, "SF Mono", Menlo, Consolas, monospace`. Weights 400, 500. Code, keys and ids.                                                                                                                                                              |
| Hosting          | Self-hosted from `@fontsource/newsreader`, `@fontsource/inter` and `@fontsource/jetbrains-mono` (5.3.0 today), bundled by Vite, Latin subset, `font-display: swap`. No Google Fonts or other CDN.                                                                                                      |
| Fallback faces   | `Newsreader Fallback`, `Inter Fallback` and `JetBrains Mono Fallback` are local `@font-face` faces (`src: local("Georgia")`, `local("Arial")`, `local("Courier New")`) with `size-adjust`, `ascent-override` and `descent-override` set to match each web font, so the swap moves no text (section 7). |
| Scale            | `--text-xs` 12/16, `--text-sm` 14/20, `--text-base` 16/24, `--text-lg` 18/28, `--text-xl` 20/28, `--text-2xl` 24/32 (size/line height, px)                                                                                                                                                             |
| Weights          | 400, 500, 600. No weight change in dark.                                                                                                                                                                                                                                                               |
| Floor            | No text below 12px. Today's `--size-micro` (0.656rem, about 10.5px) and `--size-mono-min` move up to `--text-xs`.                                                                                                                                                                                      |
| Dense UI body    | `--text-sm` (14px); questions `--text-base`.                                                                                                                                                                                                                                                           |
| Inputs on touch  | 16px under `pointer: coarse` so iOS doesn't zoom on focus (ui-sdk docs, "Mobile").                                                                                                                                                                                                                     |

Light text on a dark ground looks heavier than dark text on paper. I have not seen the real fonts in dark (the swatch sheet used system fonts), so PR 3's state sheet renders body text in Newsreader, Inter and JetBrains Mono in dark at 14 and 16px, and design review can lower the dark body weight only if it looks heavy.

### 2.7 Spacing, radius, heights

- Spacing: `--space-1..12` on a 4px base: 4, 8, 12, 16, 20, 24, 32, 40, 48. The current `--space-1..7` values are the same up to 32, so they alias cleanly.
- Radius: `--radius-sm 6px` (checkbox), `--radius-md 8px` (controls), `--radius-lg 10px` (cards, panels), `--radius-xl 14px` (dialogs), `--radius-full` (switch, avatar, toggle chips only). `--r-card 16px` and `--r-frame 20px` become aliases until screens move.
- Control heights: `--control-xs 26px`, `--control-sm 32px`, `--control-md 38px`, `--control-lg 44px`.
- Density: `[data-density="compact"]` uses xs/sm (toolbars, canvas chrome), the default uses sm/md, and `@media (pointer: coarse)` raises every control to at least md, with primary actions at lg. WCAG 2.5.8 needs 24px, so xs (26) passes, with no hit areas below 24 × 24.

### 2.8 Focus ring, edges, elevation

**Focus ring.** `:focus-visible` gets a solid outline of `--ring-width` at `--ring-offset`. `--ring` is teal at full strength in both themes: light 7.52 on card, 6.77 on paper, 6.94 on inset; dark `#55AA9A` 6.05 on card, 6.75 on paper, 6.44 on inset, 5.15 on tint. Today's ring is already a 2px teal outline at a 2px offset, so PR 1 keeps `--ring-width: 2px` and PR 5 moves it to 3px. In forced colours the outline colour is `Highlight`. The aquamarine ring on `[data-agent-touch]` is a different, deliberate mark for "the agent touched this". It stays (aquamarine mid on paper 5.37 in light and 6.70 in dark, outline only, with ink on the aquamarine wash 12.66 and 11.23).

```css
:root {
  --ring-width: 2px;
  --ring-offset: 2px;
}

:focus-visible {
  outline: var(--ring-width) solid var(--ring);
  outline-offset: var(--ring-offset);
}

@media (forced-colors: active) {
  :focus-visible {
    outline-color: Highlight;
  }
}
```

Sticky bars and scroll frames get `scroll-padding` equal to their height, for WCAG 2.4.11.

**Edges.**

- `--edge-control` (light `#5E8782`, dark `#658E89`; at least 3:1 on paper, card, inset and tint in both themes, and on tint-strong in dark only) goes on every input, textarea, select, toggle and unchecked box edge.
- `--edge-hairline` goes on dividers and meaningless outlines only. In light it measures 1.33 on card, 1.20 on paper and 1.23 on inset, so it can never identify a control.
- Buttons that carry a text label may keep the hairline, because the label identifies them.
- Error edges use ruby mid plus an error message (section 2.9).

**Elevation** (chrome only; canvas content gets no shadow). `light-dark()` takes colours only, so each shadow tone is a colour token and the shadows reference it. Light keeps today's warm tone. Dark uses near-black at higher alpha, because a shadow on a dark page needs more weight to show at all. Dark popovers and dialogs also sit on `--surface-raised` (one step lighter than card), which does more of the separating than the shadow.

```css
:root {
  --shadow-tone-1: light-dark(rgb(74 58 34 / 0.06), rgb(0 0 0 / 0.3));
  --shadow-tone-2: light-dark(rgb(74 58 34 / 0.1), rgb(0 0 0 / 0.4));
  --shadow-tone-3: light-dark(rgb(74 58 34 / 0.18), rgb(0 0 0 / 0.5));
  --shadow-tone-4: light-dark(rgb(74 58 34 / 0.28), rgb(0 0 0 / 0.6));
  --shadow-0: none;
  --shadow-1: 0 1px 0 var(--shadow-tone-1);
  --shadow-2: 0 1px 2px var(--shadow-tone-1), 0 4px 12px -6px var(--shadow-tone-2);
  --shadow-3: 0 8px 24px -8px var(--shadow-tone-3);
  --shadow-4: 0 24px 56px -16px var(--shadow-tone-4);
}

@media (forced-colors: active) {
  :root {
    --shadow-1: none;
    --shadow-2: none;
    --shadow-3: none;
    --shadow-4: none;
  }
}
```

Use: 1 for resting controls, 2 for panels and the rail, 3 for popovers, menus, the palette and tooltips, 4 for dialogs. Elevated surfaces also keep a hairline edge so they still separate when shadows are off. `--shadow-soft` and `--shadow-bar` stay as aliases. Dark edge on `--surface-raised`: `--edge-control` 4.23.

### 2.9 Destructive control and error text (ruby, within the rules)

Ruby mid cannot be a button fill or a text colour, so destructive meaning comes from a **wash button with a ruby edge**:

| Part     | Value                                                                      | Ratio                                                                           |
| -------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Fill     | `--danger-wash` = ruby light `#E4C9CD`; hover `#DBB8BD`; pressed `#D2A7AD` | n/a                                                                             |
| Text     | `--fg` (ink), weight 600, label says the action ("Delete board")           | 11.03 / 9.46 / 8.05                                                             |
| Edge     | 1.5px ruby mid `#9A3A48`                                                   | on wash 4.40, hover 3.78, pressed 3.21, on card 6.53, on paper 5.87 (needs 3.0) |
| Icon     | ruby mid sprite beside the label                                           | 4.40 on wash (needs 3.0)                                                        |
| Focus    | teal ring, offset 2px, so it sits on the page                              | 6.77 on paper                                                                   |
| Disabled | `--fg-disabled` text, hairline edge, `--inset` fill                        | exempt                                                                          |

- Muted text is not allowed on the hover and pressed washes: muted on `#DBB8BD` measures 3.94 and fails.
- It differs from a quiet secondary button by its ruby edge and icon, and by its label, so it never relies on colour alone.
- Every destructive action is also marked `data-agent-confirm`, and the confirm button inside an AlertDialog uses this same style.
- **Error text** (`[data-error]`, field errors): ink text on `--danger-wash`, with a ruby mid edge or pip. Plain inline errors on card or paper use ink text and a ruby pip, plus a ruby mid edge on the field.
- The old `#A33A2E` text on ruby light measures **4.23** and fails, which is the audit finding in section 5.

**In dark** the same recipe holds with the dark tokens: wash `#432528`, ruby mid border `#D06D78`, ink `#F1ECE4` text. Ink on the wash, hover and pressed is 11.64, 10.25 and 9.27, and the border on them is 4.00, 3.52 and 3.19. Muted would pass on the dark hover wash (5.80) but fails in light (3.94), so the rule stays one rule for both themes: only ink on the destructive wash.

### 2.10 Motion

| Token             | Value                         | Use                             | Maps from today                     |
| ----------------- | ----------------------------- | ------------------------------- | ----------------------------------- |
| `--motion-fast`   | 100ms                         | press, hover, colour            | `--dur-press` 120                   |
| `--motion-base`   | 160ms                         | popover, tooltip, toast in      | new                                 |
| `--motion-slow`   | 240ms                         | panel, stage change             | `--dur-move` 220, `--dur-stage` 240 |
| `--motion-canvas` | 280ms                         | fit and zoom                    | `--dur-morph` 280                   |
| `--ease-standard` | cubic-bezier(0.2, 0, 0, 1)    | default                         | new                                 |
| `--ease-out`      | cubic-bezier(0.16, 1, 0.3, 1) | enter                           | kept                                |
| `--ease-settle`   | kept as is                    | celebrate moments only (bursts) | kept, never on controls             |

```css
@media (prefers-reduced-motion: reduce) {
  :root {
    --motion-fast: 0ms;
    --motion-base: 80ms;
    --motion-slow: 0ms;
    --motion-canvas: 0ms;
  }
}
```

Under reduced motion: no transform, scale or position animation, and no bursts beyond today's `--burst-duration-reduced` 80ms fade. `--motion-base` stays as an 80ms opacity fade so popups don't flash. State changes stay visible through colour and outline. Popups animate only through ui-sdk's `data-starting-style` and `data-ending-style`. **No sound by default.** Any sound is opt-in in Settings and off for new sessions.

Changing durations may move `test:design-motion` and TTV, so PR 1 aliases the old names to their current values. New values apply when primitives adopt them in PR 5 and PR 6.

The stage change flash uses the destination stage's glow (`--stage-<name>-glow`, decoration only, 1.44 to 1.81:1 on paper) over `--motion-slow`. Under reduced motion it is the 80ms opacity fade. Fix F4 (section 5.1) makes `goStep` pass it.

### 2.11 Excalidraw mapping

Excalidraw is fixed as the canvas engine, but **it is not on main today** (code search for `excalidraw` returned 0 results, and no package names it). The mapping comes from Excalidraw's `excalidrawAPI` docs, which I read earlier. Items marked "unverified" come from general knowledge and need a check in the PR that adds Excalidraw.

| Token                              | Maps?                         | How                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Canvas background                  | Yes, as a literal             | `appState.viewBackgroundColor` through `updateScene`. The canvas paints pixels, so it takes a hex string, not `var()`. Use the hex of `--bg` or `--surface` that the board has today (I did not read which).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Gems on elements                   | Yes, directly                 | Gems are already hex. `strokeColor` takes a gem **mid** (at least 3:1 on paper and card), and `backgroundColor` takes a gem **light**. This follows the gem rules: mid for edges, light for washes. Text on canvas elements is ink.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Teal                               | Yes, as a literal             | Selection and handles, if Excalidraw's own accent can be set (unverified).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Excalidraw's own UI chrome         | Partly                        | Its CSS variables under `.excalidraw` (unverified) can take `--primary`, `--surface`, `--fg`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Theme                              | Light canvas, our own colours | **Verified in Excalidraw's source today (9 Dec 2026):** with `theme="dark"`, Excalidraw runs every stroke, fill and text colour through `applyDarkModeFilter`, which is `invert(93%)` then `hue-rotate(180deg)` in code (`packages/common/src/colors.ts`), and since January 2026 it does this per colour instead of with a CSS filter. Passing our dark gem hex into a dark canvas would therefore transform it again. I ran that transform on the light gems: garnet mid `#6E3336` becomes `#DDABAD` (a pastel pink, close to ruby's `#E896A2`), onyx mid `#3A3530` becomes `#C3BEBA` (a pale grey, close to pearl's `#8F877E`), and citrine mid `#8F7A18` becomes `#9B8934`. Hue identity is lost. So the canvas always gets `theme="light"` and our own colours: on a theme change, `updateScene` sets `viewBackgroundColor` and the element colours from `themes.light` or `themes.dark` in `tokens.ts` (exact hex, so a dark gem on the canvas is the same `#7094C8` as everywhere else). Excalidraw's own chrome is themed through CSS variables, or hidden if the board draws its own controls (unverified; the PR that adds Excalidraw checks it). If `theme="light"` with dark colours proves unworkable there, the fallback is Excalidraw's own dark transform with the canvas gem colours accepted as Excalidraw-derived, and design review re-checks them. |
| Focus ring, control edges, heights | No                            | The canvas has no DOM controls. Node cards and overlays drawn in the DOM above the canvas use the tokens.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Shadows                            | No                            | Canvas elements have no shadow token.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Motion                             | Partly                        | `scrollToContent(…, { animate, duration })` takes `--motion-canvas` as a number, and `animate: false` under reduced motion.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Fonts                              | No                            | Excalidraw uses its own canvas fonts (hosting: section 7).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

### 2.12 Chart and pastel slots

The earlier draft's five chart colours and its pastel idea map onto gem lights (fills) and gem mids (strokes). I did not find a chart on main, so this is reserved for when one exists.

| Slot      | Draft hue | Gem         | Fill (light) | Stroke or marker (mid) |
| --------- | --------- | ----------- | ------------ | ---------------------- |
| `chart-1` | cyan      | aquamarine  | `#C6E3E6`    | `#1E6A72`              |
| `chart-2` | pink      | rose quartz | `#DFCDD1`    | `#9A606C`              |
| `chart-3` | yellow    | citrine     | `#E9E2C4`    | `#8F7A18`              |
| `chart-4` | blue      | sapphire    | `#CAD4E2`    | `#3A5680`              |
| `chart-5` | violet    | amethyst    | `#DACDDF`    | `#6A4A78`              |

Rules: a filled bar or area also gets a 1.5px mid stroke, because a light wash alone is under 3:1 against paper. Labels are ink and sit direct on the series or in a legend with a mid pip, never in mid colour. Series are told apart by label and position too, not hue alone. Because each gem already means a stage, actor or moment, a chart must not share a view with that gem's own pip unless it labels the series. Mids hold at least 3.63 on paper and 4.04 on card in light. In dark the same five slots use the dark mids and washes through the same tokens (aquamarine, rose quartz, citrine, sapphire, amethyst), and the mids hold at least 5.99 on dark paper (amethyst) and 5.36 on dark card (amethyst).

### 2.13 Mapping to ui-sdk `--ui-*`

**Audit finding, confirmed.** The gems are in `tokens.ts` and copied to `tokens.css` as `--gem-*`, and nothing maps any token to a `--ui-*` variable (code search for `--ui-` over CSS: 0 hits). `web.css` is not imported, so gems reach ui-sdk parts only through hand-written `data-slot` CSS. PR 1 adds the mapping at the semantic tier. It is inert until `web.css` is imported, so PR 1 stays pixel-identical.

ui-sdk's documented tokens (from the `ui-sdk` skill's `styles.md`, matched against the installed `web.css`, beta.24):

| `--ui-*`                                                                 | Maps to                                         | Pairs ui-sdk says to check                                     | Ratio                    |
| ------------------------------------------------------------------------ | ----------------------------------------------- | -------------------------------------------------------------- | ------------------------ |
| `--ui-background`                                                        | `--surface` (`#FFF9F0`)                         | `--ui-foreground` on it                                        | 16.35                    |
| `--ui-foreground`                                                        | `--fg`                                          |                                                                |                          |
| `--ui-muted`                                                             | `--inset`                                       | `--ui-muted-foreground` on `--ui-background` / on `--ui-muted` | 6.82 / 6.29              |
| `--ui-muted-foreground`                                                  | `--fg-muted`                                    |                                                                |                          |
| `--ui-border`                                                            | `--edge-hairline`                               | dividers and popup edges, not controls                         | n/a                      |
| `--ui-input`                                                             | `--edge-control`                                | on `--ui-background`                                           | 3.81                     |
| `--ui-primary`                                                           | `--primary`                                     | `--ui-primary-foreground` on it                                | 7.52                     |
| `--ui-primary-foreground`                                                | `--on-primary`                                  |                                                                |                          |
| `--ui-ring`, `--ui-ring-border`                                          | `--ring`                                        | on `--ui-background`; `--ui-ring` on `--ui-muted`              | 7.52; 6.94               |
| `--ui-destructive`                                                       | ruby mid (`--moment-error-mid`)                 | borders only, see below                                        | 6.53 on card (dark 4.89) |
| `--ui-overlay`                                                           | `--scrim`                                       |                                                                |                          |
| `--ui-shadow`                                                            | `--shadow-3`                                    |                                                                |                          |
| `--ui-radius`, `--ui-spacing`                                            | `--radius-md`, `0.25rem`                        |                                                                |                          |
| `--ui-font-sans`, `--ui-font-mono`, `--ui-font-size`, `--ui-line-height` | `--font-ui`, `--font-mono`, `--size-ui`, `1.45` |                                                                |                          |

`web.css` defaults to `light dark`, which matches the dark theme, so the root follows section 2.14: `color-scheme: light` through PR 3 and `light dark` from PR 4. Every `--ui-*` value is a semantic token, so it carries both themes. The seven ui-sdk pairs also pass in dark: ink on surface 14.21, muted on surface 8.04, muted on inset 8.56, on-primary on primary 6.70, edge on surface 4.60, primary on surface 6.05 and primary on inset 6.44.

**A trap I found in `web.css`.** I grepped the installed `web.css`. It uses `--ui-destructive` for borders, but it also sets `color: var(--ui-destructive)` on `[data-slot="field-error"]`, `[data-destructive]` and `[data-drag-reject]`. With ruby mid mapped in, those would paint text in ruby mid, which breaks the gem rule. So: whoever imports `web.css` (PR 4 decides, inside a cascade layer) must also add component-tier overrides setting those three selectors to `color: var(--fg)`. The runtime check in section 4 (item 8c) fails the build if any text node computes to a gem mid, which catches this.

### 2.14 Dark theme and the theme switch

Dark is decided and ships in the first round. It keeps the warm character: the surfaces are brown-black on the paper's hue, not grey, and teal stays the primary. This section is the mechanism, the tuning, the gem variants and the switch. Every ratio is in section 2.4b.

#### 2.14.1 How the tokens carry both themes

`tokens.ts` holds `{ light, dark }` for every colour token and the generator writes two things from that one source, so they cannot drift. A test parses both and fails if they differ.

1. **`light-dark()` form** (the main output). `color-scheme` on the root decides which side applies.
2. **Hex fallback** (a generated `@supports not` block) for browsers without `light-dark()`: the light values on `:root`, the dark values inside `@media (prefers-color-scheme: dark)` for a root without a forced light theme, and again under `[data-theme="dark"]`.

```css
:root {
  color-scheme: light;
  --bg: light-dark(#f3ede4, #16120d);
  --surface: light-dark(#fff9f0, #221d18);
  --fg: light-dark(#1f1b16, #f1ece4);
  --primary: light-dark(#0f5c50, #55aa9a);
  --gem-sapphire-mid: light-dark(#3a5680, #7094c8);
  --gem-sapphire-light: light-dark(#cad4e2, #223043);
  --gem-sapphire-glow: light-dark(rgb(58 86 128 / 0.32), rgb(112 148 200 / 0.26));
}

:root[data-theme="light"] {
  color-scheme: light;
}

:root[data-theme="dark"] {
  color-scheme: dark;
}

@supports not (color: light-dark(white, black)) {
  :root {
    --bg: #f3ede4;
    --surface: #fff9f0;
    --fg: #1f1b16;
    --primary: #0f5c50;
  }

  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) {
      --bg: #16120d;
      --surface: #221d18;
      --fg: #f1ece4;
      --primary: #55aa9a;
    }
  }

  :root[data-theme="dark"] {
    --bg: #16120d;
    --surface: #221d18;
    --fg: #f1ece4;
    --primary: #55aa9a;
  }
}
```

(The snippet shows four neutrals and one gem; the generated file has every token.) Notes for the build:

- PR 1 leaves the root at `color-scheme: light`, so no user sees dark yet. Dark is reachable only through `data-theme="dark"`, which the tests and the state sheet set. PR 4 changes the root to `color-scheme: light dark` and turns on the switch.
- `light-dark()` accepts colours, so shadows use colour tokens (section 2.8), and the destructive wash mixes use `color-mix()` inside it (section 2.2). Percentages cannot go through `light-dark()`, so they are written out per theme.
- Code that needs a literal (Excalidraw, the burst effects, the lint lock, the tests) reads `themes.light` and `themes.dark`, two plain hex maps that `tokens.ts` exports. A `useResolvedTheme()` hook returns `"light"` or `"dark"` for components that need to choose.
- `<meta name="color-scheme" content="light dark">` and `color-scheme` on the root also theme native form controls, scrollbars and the canvas background before CSS paints.
- Print stays light: `@media print { :root { color-scheme: light; } }`.

#### 2.14.2 How the dark values were tuned

The recipe is in `gem-contrast-dark.py` (the OKLCH-to-hex conversion is in the script, so every value can be regenerated).

| Part           | OKLCH recipe                                                                                                            | Result                                                                                                       |
| -------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Surfaces       | hue 72°, chroma 0.011 to 0.012. Lightness: paper 0.185, inset 0.210, card 0.235, raised 0.265.                          | `#16120D`, `#1C1712`, `#221D18`, `#29241F`. Warm brown-black, ordered the same way as light (card lightest). |
| Selected fills | hue 178°, chroma 0.032 and 0.038. Lightness 0.285 and 0.315.                                                            | `#172F2A`, `#1A3832`. A dark teal tint.                                                                      |
| Ink and muted  | hue 80°. Ink L 0.945, chroma 0.012. Muted L 0.770, chroma 0.020.                                                        | `#F1ECE4` (a warm off-white, not pure white, to avoid glare), `#BBB3A6`.                                     |
| Teal           | hue 180°, L 0.680, chroma 0.086. Hover L 0.740.                                                                         | `#55AA9A`, `#64BEAD`. Text on it `#081613`.                                                                  |
| Control edge   | hue 186°, L 0.615, chroma 0.046.                                                                                        | `#658E89`.                                                                                                   |
| Gem mids       | the same hue as the light mid (within 2°), chroma close to the light mid's (never above 0.125), lightness 0.58 to 0.73. | Section 2.14.3.                                                                                              |
| Gem washes     | the same hue, L about 0.305, chroma 0.010 to 0.048.                                                                     | Dark, desaturated tints that hold light ink.                                                                 |
| Glows          | mid at 26% alpha (light uses 32%).                                                                                      | 1.36 to 1.62:1 against dark paper, close to light's 1.44 to 1.81.                                            |

#### 2.14.3 Dark gems

Same rules as light, written for dark:

1. **Mid** is only for sprites, pips, borders, outlines and glows. Never a text colour and never a control fill.
2. **Light** (the wash) holds ink and muted at 4.5:1 or better. In dark it is a deep tint, not a pale one.
3. **Citrine mid** is never behind type.
4. **Glow** is decoration only.
5. Meaning never rests on hue alone.

| Gem         | Role                     | Dark mid (L C H)            | Dark light, the wash (L C H) | Dark glow                 | Hue drift from light mid |
| ----------- | ------------------------ | --------------------------- | ---------------------------- | ------------------------- | ------------------------ |
| sapphire    | `stage.asking`           | `#7094C8` (0.66 0.088 258°) | `#223043` (0.31 0.039 256°)  | `rgba(112,148,200, 0.26)` | 1°                       |
| emerald     | `stage.editing`          | `#65AA7B` (0.68 0.099 153°) | `#1C3624` (0.31 0.046 153°)  | `rgba(101,170,123, 0.26)` | 0°                       |
| amethyst    | `stage.choosing-tools`   | `#A985B9` (0.67 0.085 315°) | `#37293E` (0.31 0.041 314°)  | `rgba(169,133,185, 0.26)` | 0°                       |
| topaz       | `stage.building`         | `#C78E56` (0.69 0.100 64°)  | `#3F2A16` (0.31 0.045 63°)   | `rgba(199,142,86, 0.26)`  | 1°                       |
| pearl       | `stage.done`             | `#A79D90` (0.70 0.022 75°)  | `#342E26` (0.30 0.016 75°)   | `rgba(167,157,144, 0.26)` | 2°                       |
| garnet      | `actor.you`              | `#BC7173` (0.63 0.095 18°)  | `#412727` (0.31 0.039 20°)   | `rgba(188,113,115, 0.26)` | 0°                       |
| aquamarine  | `actor.agent`            | `#56A7B0` (0.68 0.080 205°) | `#103539` (0.30 0.042 205°)  | `rgba(86,167,176, 0.26)`  | 0°                       |
| peridot     | `moment.open-decision`   | `#94A860` (0.70 0.099 122°) | `#2B3318` (0.31 0.046 123°)  | `rgba(148,168,96, 0.26)`  | 0°                       |
| citrine     | `moment.first-answer`    | `#BCA753` (0.73 0.107 96°)  | `#362F10` (0.31 0.048 97°)   | `rgba(188,167,83, 0.26)`  | 0°                       |
| ruby        | `moment.error`           | `#D06D78` (0.65 0.125 14°)  | `#432528` (0.30 0.046 14°)   | `rgba(208,109,120, 0.26)` | 0°                       |
| onyx        | `moment.paused`          | `#7F7973` (0.58 0.012 68°)  | `#332E2A` (0.31 0.010 61°)   | `rgba(127,121,115, 0.26)` | 0°                       |
| rose quartz | `moment.template-change` | `#C78693` (0.69 0.081 6°)   | `#40272C` (0.31 0.038 7°)    | `rgba(199,134,147, 0.26)` | 0°                       |

**Taste check** (I looked at a swatch sheet of both themes side by side; `../diagrams/gems.png` shows the values on main). The twelve gems still read as twelve gems in dark: sapphire is a clear cornflower blue, emerald a green, amethyst a soft lavender, topaz an amber-orange, peridot an olive-lime, citrine a muted gold, aquamarine a teal-cyan, and the red family (garnet, ruby, rose quartz) steps from brick to coral to dusty pink. Nothing is neon: the highest chroma is ruby at 0.125, the same as light ruby (0.128). The glows are calm halos, not lights. Two honest weak spots, shared with light and covered by labels and shapes (rule 5): garnet, ruby and rose quartz are neighbours in hue, and pearl and onyx are both warm greys, told apart only by lightness (pearl lighter). I rendered the sheet in headless Chrome and did not see it on a phone or a real display.

#### 2.14.4 The theme switch

| Part                      | Spec                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Modes                     | Three: **System** (the default), **Light**, **Dark**.                                                                                                                                                                                                                                                                                                                                                                                                        |
| Follows the system        | With no stored choice the app follows `prefers-color-scheme`, live: if the system flips while the app is open, the app flips too.                                                                                                                                                                                                                                                                                                                            |
| Manual toggle             | A three-option control in the settings sheet (a ui-sdk `ToggleGroup`, single choice, labelled "Theme", one option always selected) with the line "Your choice is remembered on this device" under it, plus a command palette entry "Theme: system, light, dark". No new button in the control bar, so the core path stays at 10 clicks and 4 steps. No default key binding. An agent action `theme.set` takes `system`, `light` or `dark` (not destructive). |
| Stored locally            | `localStorage` key `vz-theme`, value `light` or `dark`. It is written only when the user picks Light or Dark. Picking System deletes the key. Reads and writes sit in `try/catch`: if storage is blocked, the choice lasts for the session in memory. The `storage` event keeps other open tabs in step.                                                                                                                                                     |
| Where it lands in the DOM | `data-theme="light"` or `data-theme="dark"` on `<html>` only for an explicit choice. For System there is no attribute and CSS follows the system.                                                                                                                                                                                                                                                                                                            |
| Fade                      | Colours fade over 200ms (`--motion-theme: 200ms`, with `--ease-standard`). The script adds `data-theme-fade` to `<html>` just before the change and removes it after 220ms, and while it is set, `background-color`, `color`, `border-color`, `outline-color`, `fill`, `stroke` and `box-shadow` transition. The fade never runs on page load, only on a switch (by the user, or by the system while following it).                                          |
| Reduced motion            | Under `prefers-reduced-motion: reduce`, `--motion-theme` is `0ms` and the script does not add the fade attribute at all: the swap is instant.                                                                                                                                                                                                                                                                                                                |
| Sound                     | None.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Canvas                    | The Excalidraw canvas swaps in one `updateScene` call, so it changes instantly even when the page fades (section 2.11).                                                                                                                                                                                                                                                                                                                                      |
| `theme-color`             | Two `<meta name="theme-color">` tags with `media="(prefers-color-scheme: light)"` (`#F3EDE4`) and `(prefers-color-scheme: dark)` (`#16120D`). After an explicit choice that differs from the system, the script keeps one tag without `media`.                                                                                                                                                                                                               |

```css
:root {
  --motion-theme: 200ms;
}

@media (prefers-reduced-motion: reduce) {
  :root {
    --motion-theme: 0ms;
  }
}

html[data-theme-fade],
html[data-theme-fade] *,
html[data-theme-fade] *::before,
html[data-theme-fade] *::after {
  transition:
    background-color var(--motion-theme) var(--ease-standard),
    color var(--motion-theme) var(--ease-standard),
    border-color var(--motion-theme) var(--ease-standard),
    outline-color var(--motion-theme) var(--ease-standard),
    fill var(--motion-theme) var(--ease-standard),
    stroke var(--motion-theme) var(--ease-standard),
    box-shadow var(--motion-theme) var(--ease-standard) !important;
}
```

**No flash on load.** A small blocking script in `<head>`, before any stylesheet, sets the stored choice on `<html>` before the first paint:

```html
<script>
  try {
    var t = localStorage.getItem("vz-theme");
    if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
  } catch (e) {}
</script>
```

If `index.html` has a Content-Security-Policy (I did not read it), the script needs its sha256 hash added to `script-src`, and Vite should inline it as written. The system-default case needs no script: `color-scheme: light dark`, `<meta name="color-scheme" content="light dark">` and `html { background: var(--bg); color: var(--fg) }` in the first stylesheet paint the right theme on their own.

## 3. Primitives, in build order

ui-sdk parts are used where they exist. "Custom" means a `definePrimitive` with an `agent` key.

| #   | Primitive           | Base                                                                               | Notes                                         |
| --- | ------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------- |
| 1   | Button              | ui-sdk `Button`                                                                    | variants primary, secondary, quiet, danger    |
| 2   | IconButton          | `Button` + `aria-label` + `Tooltip`                                                | square, same heights                          |
| 3   | Input and Textarea  | `Field`, `FieldLabel`, `FieldDescription`, `Input`, `Textarea`                     | label always visible                          |
| 4   | Select              | ui-sdk `Select`                                                                    | new to the repo                               |
| 5   | Chip and Toggle     | `Toggle`, `ToggleGroup`, `Radio` (choice cards), `SegmentedControl`                | the question chips and template strip         |
| 6   | Tabs                | ui-sdk `Tabs`                                                                      |                                               |
| 7   | Card and Panel      | plain `section` with a heading; not interactive                                    | layout tokens only                            |
| 8   | Toolbar             | ui-sdk `Toolbar`                                                                   | control bar, board tools                      |
| 9   | Dialog and Sheet    | `Dialog`, `AlertDialog`, `Drawer` on narrow screens                                | settings sheet today                          |
| 10  | Command palette     | `Command` + `useShortcut`, help sheet from `shortcuts.list()`                      | new                                           |
| 11  | Toast               | ui-sdk `Toast`                                                                     | save and error notices                        |
| 12  | Tooltip             | ui-sdk `Tooltip`                                                                   | teaches keys                                  |
| 13  | Node card on canvas | Custom (today `wire-board` with `createMove`; later a DOM overlay over Excalidraw) | gem accent, ports when the canvas work starts |

Existing parts (Progress, Meter, Collapsible) get state sheets in the same PR as their nearest neighbour (Toast for Progress, Card for Meter and Collapsible).

### State matrix

✓ = required in the state sheet. n/a = cannot occur. Every ✓ is rendered in light and in dark (section 2.14), at each listed density.

| Primitive          | default | hover    | focus-visible                 | active     | disabled   | loading            | error              | selected        | Densities                  |
| ------------------ | ------- | -------- | ----------------------------- | ---------- | ---------- | ------------------ | ------------------ | --------------- | -------------------------- |
| Button             | ✓       | ✓        | ✓                             | ✓          | ✓          | ✓                  | n/a                | n/a             | xs, sm, md, lg             |
| IconButton         | ✓       | ✓        | ✓                             | ✓          | ✓          | ✓                  | n/a                | ✓ (pressed)     | xs, sm, md                 |
| Input and Textarea | ✓       | ✓        | ✓                             | n/a        | ✓          | ✓ (async check)    | ✓                  | n/a             | sm, md, lg                 |
| Select             | ✓       | ✓        | ✓                             | ✓ (open)   | ✓          | ✓                  | ✓                  | ✓ (item)        | sm, md                     |
| Chip and Toggle    | ✓       | ✓        | ✓                             | ✓          | ✓          | n/a                | ✓ (required group) | ✓               | xs, sm, md                 |
| Tabs               | ✓       | ✓        | ✓                             | ✓          | ✓          | n/a                | n/a                | ✓               | sm, md                     |
| Card and Panel     | ✓       | n/a      | ✓ (when it holds focus)       | n/a        | n/a        | ✓ (skeleton)       | ✓                  | ✓ (decided)     | default, compact           |
| Toolbar            | ✓       | ✓        | ✓ (roving)                    | ✓          | ✓          | n/a                | n/a                | ✓               | xs, sm                     |
| Dialog and Sheet   | ✓       | n/a      | ✓ (first focus, return focus) | n/a        | n/a        | ✓ (pending action) | ✓                  | n/a             | default; sheet under 600px |
| Command palette    | ✓       | ✓ (item) | ✓                             | ✓          | ✓ (item)   | ✓ (async)          | ✓ (empty)          | ✓ (highlighted) | default                    |
| Toast              | ✓       | ✓        | ✓                             | n/a        | n/a        | ✓                  | ✓                  | n/a             | default                    |
| Tooltip            | ✓       | n/a      | ✓ (from keyboard focus)       | n/a        | n/a        | n/a                | n/a                | n/a             | default                    |
| Node card          | ✓       | ✓        | ✓                             | ✓ (moving) | ✓ (locked) | ✓                  | ✓                  | ✓               | default, compact           |

Each sheet also shows the forced-colors and reduced-motion renderings, plus the agent-touched mark for parts an agent can change (today's `agent-touch-indicator`).

---

**Additions from the palette and theme decisions.**

- **Theme control** (settings sheet) is a ui-sdk `ToggleGroup` with three options (System, Light, Dark) and the line "Your choice is remembered on this device". It takes its states from the Chip and Toggle row.
- **Button variants** are primary (teal fill, `--on-primary` text, 7.52), secondary (surface fill, ink text, hairline edge), quiet (no fill) and **danger** (wash button with ruby edge, section 2.9). There is no solid ruby variant.
- **Log entry** (today's `.log-actor` and gem pip) becomes a primitive with `actor.you` and `actor.agent`: an 8px gem sprite in the actor mid, and the label in ink at 12px or larger.
- **Error text and chip** (today's `[data-error]`) is part of Input and Field: ink on the ruby wash.
- **Stage mark, build tick, gem mark** are sprites: they may take a mid colour through `currentColor` and must contain no text.
- **Node card** takes a gem accent only as a mid edge or pip, with a light wash behind its title in ink.

---

## 4. Preflight checks before any screen work

A primitive counts as done only when all of these pass in CI and design review signs off on the sheet.

1. **State sheet screenshot.** A dev-only route (for example `/?sheet=<primitive>`, left out of the production bundle) renders the full matrix. Playwright saves one PNG per primitive × density × theme (light and dark) at 1280 and 390 wide. Reviewers compare against the previous PNG.
2. **axe 0, including target-size and colour-contrast.** `@axe-core/playwright` (already a devDependency) with the WCAG 2.2 AA tags, on each sheet and in every state that can be held open, including error states.
3. **Contrast ratios.** A browser check reads computed colours from each sheet and asserts the section 2.4 table in light and the section 2.4b table in dark. `contrast.test.ts` grows from today's paper, teal and gem checks to both full tables, with the same hex values, read from `themes.light` and `themes.dark`.
4. **Keyboard paths.** One Playwright test per primitive: Tab in and out, arrows and Home and End where ui-sdk defines them, Escape closes, focus returns to the trigger, and the ring stays visible and unclipped (WCAG 2.4.11).
5. **Reduced motion.** `emulateMedia({ reducedMotion: "reduce" })`: no running transform animation, durations at or below 80ms, state still visible.
6. **Forced colours.** `emulateMedia({ forcedColors: "active" })` (run in both themes): focus ring visible, edges visible, and nothing carried by colour alone (gem meaning also shows as a label or shape).
7. **Agent check.** ui-sdk's agent test per primitive: every entry has a label, the expected actions, and `data-agent-confirm` on destructive actions.
8. **Lint lock** (three parts, below).
9. **No regressions.** `test:critical-flows`, `test:mbt`, `verify:formal`, `test:handoff` (determinism), `test:ttv` (median of 10 interleaved pairs, within noise) and the skeleton golden unchanged.
10. **Theme.** Both themes render every sheet with no `data-theme` attribute under `colorScheme: "light"` and `"dark"` emulation, and with the attribute forced. No flash on load, the switch, the fade and the stored preference pass the PR 4 checks (section 5.2). Every check above runs in both themes.

### 8. The lint lock, concretely

This is the DS Manager idea (Restyling, Raw colors, Made-up sizes) built from what the repo already has: Node, `tsx`, Vitest and Playwright. It adds no linter package and installs nothing globally. A Stylelint plugin is possible later as a devDependency, but the checks below need to resolve `var()` chains against `tokens.ts`, which a plain Stylelint value rule does not do.

**8a. `scripts/check-tokens.mjs`** (run as `pnpm check:tokens`; CI enforces it through `test:critical-flows`, not `pnpm test`, because `apps/web` has no `test` script). It imports `gems` and `cssTokens` from `tokens.ts`, builds the set `MID` of every name or value that resolves to a gem mid (`--gem-<id>`, `--gem-<id>-mid`, `--p-gem-*-mid`, `--stage-*-mid`, `--actor-*-mid`, `--moment-*-mid`, and both hex values of each mid, light and dark), then scans `apps/web/src/**/*.{css,ts,tsx}` and `packages/*/src/**/*.{ts,tsx}` except `tokens.ts` and the generated `tokens.css`. Rules:

| Id                          | Fails when                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mid-as-text-or-fill`       | A declaration of `color`, `background`, `background-color`, `background-image`, `caret-color`, `text-decoration-color` or `-webkit-text-fill-color` resolves (through any `var()` chain) to a name in `MID`. `fill` is allowed only inside selectors on the sprite allowlist. In TS and TSX the same keys (`color`, `background`, `backgroundColor`, `fill`) fail when set from `gems.*.mid`, `gem.*.mid`, or a string containing a `MID` name. |
| `mid-laundering`            | A custom property is assigned a `MID` value and its name does not end in `-edge`, `-pip`, `-glow`, `-ring` or `-sprite`. This stops `--x: var(--gem-ruby)` followed by `color: var(--x)`.                                                                                                                                                                                                                                                       |
| `citrine-behind-type`       | The citrine mid name or hex appears in any property other than `border*`, `outline*`, `box-shadow` or an allowlisted sprite `fill`, or in any `background*` at all.                                                                                                                                                                                                                                                                             |
| `raw-colour`                | A hex colour, `rgb(`, `rgba(`, `hsl(`, `oklch(` or a named colour other than `transparent`, `currentColor` and `inherit` appears outside `tokens.ts` and `tokens.css`.                                                                                                                                                                                                                                                                          |
| `primitive-in-screen`       | A `--p-*` name is used outside the token files.                                                                                                                                                                                                                                                                                                                                                                                                 |
| `hairline-as-control-edge`  | `--edge-hairline` or `--warm-line` is used for `border`, `border-color` or `outline` on `input`, `textarea`, `select`, `[data-slot="input"]`, `[data-slot="textarea"]` or `[data-slot="select-trigger"]`.                                                                                                                                                                                                                                       |
| `light-dark-outside-tokens` | `light-dark(` appears outside `tokens.ts` and the generated `tokens.css`. Screens use tokens, never their own light and dark pairs.                                                                                                                                                                                                                                                                                                             |
| `missing-dark-value`        | A colour token in `tokens.ts` has a `light` value without a `dark` value (or the reverse), or a hex fallback block differs from the `light-dark()` pairs.                                                                                                                                                                                                                                                                                       |
| `deprecated-alias`          | A name on the deprecation table (starting with `--danger`) is used more times than the count in `check-tokens.allow.json`. The count may only go down.                                                                                                                                                                                                                                                                                          |

The allowlist (`scripts/check-tokens.allow.json`) holds the sprite selectors (`[data-stage-mark]`, `.build-tick`, `[data-gem]`, the gem mark) and the deprecated-alias counts, each with a one-line reason. Sprite elements must contain no text, and 8c checks that.

**8b. Acceptance for the lock.**

- `scripts/check-tokens.fixtures/` holds one planted violation per rule (9 files) and 3 look-alikes that must pass: a mid in `border-color`, a mid through `--log-pip-garnet` used as `color` on an allowlisted sprite, and a light wash behind ink text.
- `check-tokens.test.ts` asserts each violation exits non-zero with its rule id, each look-alike exits 0, and the real tree exits 0 once PR 2 has merged.
- Replay check: run the script against main's files at `93c01bd`. It must report exactly these known breaches, and nothing is allowed to be missed: `.log-actor` garnet, `.log li[data-actor="agent"] .log-actor` aquamarine, and the input and textarea edges (`mid-as-text-or-fill`, `hairline-as-control-edge`), plus `--danger` in `[data-error]` (`deprecated-alias`, counted).

**8c. Runtime backstop** (Playwright `primitives` project and `test:design`, on the sheets and on the screens, run in light and in dark). In the browser it:

- walks every element with a direct text node and fails if its computed `color` equals any gem mid;
- fails if any ancestor behind text computes a background equal to a gem mid, with citrine mid checked first;
- fails if a text node's contrast against its resolved background is under 4.5 (3.0 for large text), on every state sheet including error;
- fails if an `input`, `textarea` or `select` has a computed border colour under 3:1 against both its own fill and its parent's background;
- fails if a sprite on the allowlist contains a text node.

This catches both a rule slip the static check cannot see (a `web.css` text rule using `--ui-destructive`, section 2.13) and the 4.23 error text. The dark theme gets the same walk, because a dark mid is lighter and a dark-tuned fill could slip past a ratio test that only looks at light.

## 5. PR plan (7 PRs, none optional)

Features pause from PR 1 until PR 6 is merged. Each PR body stays about 120 words. The audit fixes F1 to F4 are **not** in this sequence: they are built in a separate PR (see the update note at the end of the plan). They use names that exist on main today (`--ink`, `--line-ui`, `--gem-ruby-light`, the stage glow vars), so they need none of PRs 1 to 7 and conflict with none. When PR 1 lands, those names gain dark values and the fixes become dark-correct without a second change.

### 5.0 Audit of main (gem audit), claim by claim

I checked each point read only through GitHub tools, at `93c01bd`, with my own ratios (`gem-ratios.txt`).

| #     | Claim                                                                                                                                                        | Verdict                      | What I saw and measured                                                                                                                                                                                                                                                                                                                                                                                                     | Fixed in ("Fix PR" is the separate audit-fix PR) |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| A1    | Gems are in `tokens.ts`, copied to `tokens.css` as `--gem-*`; nothing maps them to ui-sdk `--ui-*`, so they reach ui-sdk parts only through `data-slot` CSS. | **Confirmed**                | `tokens.ts` has `gems`, `gemIds`, `gemGroups`, `cssTokens`. `tokens.css` is identical at `72331b7` and `93c01bd`, and defines `--gem-*` only. Neither `tokens.css` nor the `styles.css` and `motion.css` I read set any `--ui-*`, and `web.css` is not imported. Gems reach parts through rules such as `[data-slot="gap-card"]` and `[data-stage-mark]`.                                                                   | PR 1                                             |
| A2    | `.log-actor` uses garnet and aquamarine mid as text, which breaks the rule.                                                                                  | **Confirmed**                | `styles.css` line 931: `.log-actor { color: var(--gem-garnet); font-size: var(--size-micro) }`, plus the agent rule `.log li[data-actor="agent"] .log-actor` with aquamarine. (The agent override came from a code search, since the file was cut at line 936.) Contrast alone passes (garnet 9.16, aquamarine 5.97 on card), so it is a rule breach, not a ratio failure.                                                  | Fix PR                                           |
| A3    | `motion.css` `[data-error]` is `#A33A2E` on ruby light at 4.23:1, which fails AA.                                                                            | **Confirmed**                | `motion.css` line 263: `[data-error="true"] { color: var(--danger); background: var(--gem-ruby-light) }`. `#A33A2E` on `#E4C9CD` measures **4.23**. On card it measures 6.27, so only the wash fails it.                                                                                                                                                                                                                    | Fix PR                                           |
| A4    | Input and textarea edges use `--warm-line` at about 1.2:1.                                                                                                   | **Confirmed**                | `.wire input`, `.model-line input`, `.model-line [data-slot="input"]` and `[data-slot="note-field"] textarea` use `1px solid var(--warm-line)`. `#E3D9C9` measures **1.33** on card, **1.20** on paper and **1.23** on inset. (Part of `styles.css` past line 936 was cut by the tool output limit, so other fields may exist.)                                                                                             | Fix PR                                           |
| A5    | `goStep` in `App.tsx` passes `transparent`, so no gem for the destination state shows.                                                                       | **Confirmed**                | `App.tsx` line 482 onward: `goStep` calls `commit(…, [backward ? "stageReset" : "stageForward"], "transparent")`. `.wire`'s `button` rule at line 39 also uses `--warm-line`, which is allowed because a label names the button. The sibling `apply()` passes `var(--gem-${named.gem}-glow)` when a gem is named. I did not read `motion/commit.ts`, so the visual effect of the third argument is inferred from `apply()`. | Fix PR                                           |
| A6    | Correct as is: teal focus and selected, the peridot border, the citrine, rose quartz and onyx washes, and the aquamarine ring.                               | **Confirmed**, with notes    | Teal ring 2px on paper 6.77, card 7.52. Peridot 1.5px border on the gap card: 4.59 on its tint fill, 4.70 on paper. Citrine, rose quartz and onyx washes (`motion.css`): ink on them 13.16, 11.24 and 11.47. Aquamarine ring: 5.37 on paper, as an outline only, with ink on its wash 12.66.                                                                                                                                | none needed                                      |
| extra | Mid colours on `[data-stage-mark]`, `.build-tick` and `[data-gem]` rules                                                                                     | **Not confirmed either way** | They set `color` to a mid, but those rules use `line-height: 0`, which suggests icon-only elements. I did not read the components. The runtime check (8c) proves it, and these selectors go on the sprite allowlist.                                                                                                                                                                                                        | PR 2                                             |

### 5.1 The fixes, specified (F1 to F4 in the separate audit-fix PR, F0 in PR 1)

Each fix is theme-safe by construction (it uses tokens that carry both themes once PR 1 lands). Acceptance for each also runs in dark from PR 3 on, when the harness exists. Until then the separate PR is checked in light.

The fixes below are written in the new token names. On main today the separate PR uses the old names for the same values: `--fg` is `--ink`, `--danger-wash` is `--gem-ruby-light`, `--edge-control` is `--line-ui`, `--actor-you-mid` is `--gem-garnet`, `--actor-agent-mid` is `--gem-aquamarine`, and `--stage-<name>-glow` is `--gem-<id>-glow`, with a small local stage-to-gem lookup in `App.tsx` for F4 until the typed `stageGem` map arrives in PR 1. PR 1 then renames nothing the fixes depend on, because every old name stays as an alias.

**F1 `.log-actor`** (A2). Label text is `--fg` (ink, 16.35 on card) at 12px or larger, replacing the 0.656rem micro size. The actor colour lives only in the existing 8px gem sprite: `--actor-you-mid` (garnet, 9.16 on card) and `--actor-agent-mid` (aquamarine, 5.97). One rule replaces the two `.log-actor` colour rules. A chip variant (ink on `--actor-*-light`, 11.13 and 12.66, with a 1px mid edge) is allowed if design review finds the pip too small.
_Acceptance:_ computed `color` of `.log-actor` is `rgb(31, 27, 22)` for both actors; the pip's computed colour is the garnet or aquamarine mid; `mid-as-text-or-fill` is clean; text contrast at least 4.5; the pixel diff of the log strip changes only that text colour and size.

**F2 `[data-error]`** (A3). Text is `--fg` on `--danger-wash` (ruby light): **11.03** against the failing 4.23. `--danger` leaves `motion.css`, and the `deprecated-alias` count drops by one.
_Acceptance:_ computed `color` is ink and the measured ratio is at least 11.0; axe `color-contrast` returns 0 on an error state sheet; planted `#A33A2E` on ruby light fails the runtime check.

**F3 input and textarea edges** (A4). `--edge-control` (`#5E8782`) replaces `--warm-line` on `.wire input`, `.model-line input`, `.model-line [data-slot="input"]` and `[data-slot="note-field"] textarea`. It measures 3.81 against the card fill and 3.43 or 3.52 against the paper or inset behind. Fill, radius and focus ring are unchanged.
_Acceptance:_ each field's computed border colour is `rgb(94, 135, 130)` and at least 3:1 against both fill and parent; `hairline-as-control-edge` is clean; a planted `input` with `--warm-line` fails; design review confirms the edge does not look heavy (1px, no wider).

**F4 `goStep`** (A5). It passes the destination stage's glow, from the typed `stageGem` map: `var(--stage-<name>-glow)` (for example `var(--stage-building-glow)`), for forward, backward and popstate moves. It never passes `"transparent"` for a stage change.
_Acceptance:_ a unit test spies on the third argument of `commit` and expects the matching `--stage-*-glow` for all five stages through the step trail, a back move and `popstate`; `test:design-motion` shows the glow; under reduced motion it is the existing 80ms fade; handoff sha, goldens and TTV are unchanged.

**Dark acceptance for F1 to F4** (added from PR 3, when the harness exists): in dark, `.log-actor` computes to `rgb(241, 236, 228)`; the error chip is ink on `#432528` at 11.64:1; the field edges compute to `rgb(101, 142, 137)` and are at least 3:1 against fill and parent (4.60 on card, 5.13 on paper); and the stage glow on a step move is the dark glow (mid at 26%).

**F0 `--ui-*` mapping** (A1). Section 2.13.
_Acceptance:_ all documented `--ui-*` tokens resolve on `:root`; the seven ui-sdk pairs meet their thresholds on resolved values; `web.css` is still not imported (a grep test); pixel-identical.

### 5.2 PR sequence

| PR                                                                                    | Scope                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Acceptance checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | What design review checks                                                                                             |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **1. Token tiers, gems, dark values, `--ui-*` mapping. Light unchanged, dark inert.** | Restructure `tokens.ts` into primitive, semantic and component tiers, with `{ light, dark }` on every colour token. The generator writes `light-dark()` plus the `@supports not` hex fallback, and exports `themes.light` and `themes.dark`. Add `gem.<id>.{mid,light,glow}`, the role aliases (`stage.*`, `actor.*`, `moment.*`), `stageGem`, `--surface-raised`, the shadow tone tokens, `--ui-*` (F0), and the font stacks with fallback faces (section 2.6). Root stays `color-scheme: light`; `[data-theme="dark"]` sets `color-scheme: dark`. Aliases for every current name. | Light is pixel-identical at 1280, 390, 360 and 320 against main, for all five stages. Goldens, handoff sha and TTV unchanged. `tokens.test.ts`: every colour token has both values; dark values equal the section 2.14 tables; the `light-dark()` output and the fallback block parse to the same pairs; every role alias resolves to its gem; every old name keeps its light value; F0 acceptance. The checks from `gem-contrast-dark.py` (132 rows; the rows marked info assert the expected failure, for example ink on citrine mid) run as Vitest on `themes.dark`, and the light table runs on `themes.light`. A grep test confirms no user path sets `data-theme="dark"`. Fonts: the three stacks match section 2.6 and no font URL leaves the bundle.                                                                                                                                                                                                                                              | Tier naming, the alias table, the role map, the dark tables against the swatch sheet. Nothing visible moved in light. |
| **2. Contrast tests for both themes, and the lint lock.**                             | Extend `contrast.test.ts` to the section 2.4 and 2.4b tables. Add `check-tokens.mjs` with its 9 rules, fixtures, allowlist and the replay check. Move literals in `styles.css` and `motion.css` to tokens or the allowlist. Lands after the audit-fix PR (the lock expects F1 to F3 done). If it lands first, the four known breaches go on the allowlist by exact selector, and a stale-entry test fails when a listed breach disappears.                                                                                                                                          | Lock acceptance (8b) and runtime backstop (8c) green in light and dark. Planted fixtures for `light-dark-outside-tokens` and `missing-dark-value` fail as expected. Pixel diff against main is zero for light. axe 0 including target-size.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | The allowlist is short and justified.                                                                                 |
| **3. State sheet harness, both themes.**                                              | Dev-only sheet route. Playwright `primitives` project, run twice per primitive: `data-theme="light"` and `data-theme="dark"`, plus one run with `emulateMedia({ colorScheme: "dark" })` and no attribute to prove the system path. Screenshots, axe, keyboard, reduced motion, forced colours, agent check and the 8c runtime check, for Button, Field, Input, Radio, Toggle and Dialog, including error states. Body text in the three real fonts at 14 and 16px in dark.                                                                                                          | Every sheet renders in both themes. axe 0 in both. 8c green in both. Not in the production bundle (bundle hash check). Screenshots are stored per theme.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Sheet layout in dark, error and selected states, the real fonts in dark.                                              |
| **4. Theme switch, and dark goes live.**                                              | The inline init script, the two `theme-color` tags, `<meta name="color-scheme">`, root `color-scheme: light dark`, the settings `ToggleGroup`, the palette command, `theme.set`, the `vz-theme` storage and `storage` event, the 200ms fade and the reduced-motion instant swap, print stays light.                                                                                                                                                                                                                                                                                 | **No flash:** with stored `dark` and system light, and stored `light` and system dark, a Playwright init script records `data-theme` and the computed `html` background at every animation frame until `load`, and neither ever changes. With nothing stored and system dark, the first paint is dark. **Switch:** System, Light and Dark each apply and persist after reload; System removes the key; the `storage` event updates a second tab; blocked storage falls back to the session; `vz-theme` does not exist after load or after only viewing the settings, and exists only after an explicit pick; the line "Your choice is remembered on this device" is present under the control. **Fade:** a computed `transition-duration` of 200ms on a switch and 0 under reduced motion, and no transition on load. **Screens:** the five stages at 1280, 390, 360 and 320 in dark, axe 0, the 8c runtime check, and the core path still 10 clicks and 4 steps. Handoff sha, goldens and TTV unchanged. | This is the first time dark is user-visible, so design review covers every stage screen in dark before merge.         |
| **5. Primitives, part one.**                                                          | Button (with the danger wash variant), IconButton, Input and Textarea, Select, Chip and Toggle (plus Segmented), Tabs. Full matrix, all densities, both themes. Component-tier tokens for heights, radii, ring (3px) and edges. Decide whether to import `web.css` inside a layer, with the three `--ui-destructive` text overrides (section 2.13).                                                                                                                                                                                                                                 | Section 4 checks 1 to 10 green for all six, in both themes. No screen file changed except imports.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Every state in the PNGs, light and dark. Taste can block.                                                             |
| **6. Primitives, part two.**                                                          | Card and Panel, Toolbar, Dialog and Sheet, Command palette with shortcut help, Toast, Tooltip, plus Progress, Meter and Collapsible sheets, and the Log entry.                                                                                                                                                                                                                                                                                                                                                                                                                      | Same as PR 5. The palette opens with `mod+k`, `?` lists keys, Escape returns focus.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Density, keyboard paths, elevation in both themes, and motion feel.                                                   |
| **7. Node card, aliases removed.**                                                    | Node card primitive on today's board, with the Excalidraw theme mapping if Excalidraw has landed by then (section 2.11 check). Remove aliases no screen uses.                                                                                                                                                                                                                                                                                                                                                                                                                       | Sheets re-shot in both themes. All section 4 checks green. Core path stays at 10 clicks and 4 steps. If Excalidraw is present: the 12 gems drawn on the canvas read back the exact `themes.*` hex in both themes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Before and after for each primitive and the Editing view, in both themes.                                             |

Screen work starts after PR 7, one screen per PR, using only semantic and component tokens.

**Migration note for existing screens.** No screen restyling until PRs 5 and 6 pass. Screens keep working through the aliases: `--paper`, `--card`, `--teal`, `--ink`, `--muted`, `--line-ui`, `--warm-line`, `--gem-<id>`, `--r-card`, `--r-frame`, `--dur-*` and the Newsreader, Inter and JetBrains Mono stacks stay mapped until the screen that uses them moves to primitives. Because the screens already take every colour from tokens (0 raw hex in `styles.css` and `motion.css` at `72331b7`), they switch to dark when PR 4 turns it on, with no per-screen change. After a screen's own PR its aliases leave the deprecation table, and a final PR removes the table when it is empty. The only deliberate visual changes before the primitives pass are the contrast and rule repairs in the separate audit-fix PR, and dark itself at PR 4. The three fonts stay self-hosted throughout.

---

## 6. Decisions

None open. The owner answered all three on 9 Dec 2026:

| Decision  | Answer                                                                                              | Where it lands                                                                                                         |
| --------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Look      | Warm paper and teal stay. The gems are the colour system.                                           | Sections 2.2 and 2.3                                                                                                   |
| Fonts     | Keep Newsreader, Inter and JetBrains Mono, self-hosted. Instrument Sans and Geist Mono are dropped. | Section 2.6, section 7                                                                                                 |
| Dark mode | Ships with the first round, not an optional last PR.                                                | Section 2.14. `light-dark()` tokens in PR 1, both themes on the state sheet in PR 3, the switch and dark live in PR 4. |

---

## 7. Production and hidden layers

**Needed at all?** Yes, but thin. This is a front-end design system. It adds no server, account or data store. The hidden layers that matter are theme loading, font hosting, failure modes, the lint lock and the dev-only sheet route.

**Abuse, spam and rate limits:** N/A. Tokens, primitives and the theme switch take no user input to a server and call no API. The command palette runs local actions only, and `theme.set` changes one local value. If a palette command ever calls a server, it inherits that endpoint's existing limits.

**Backend contract:** none new. The handoff file format and its determinism are untouched: token and theme changes must not change the handoff sha. Exports (a handoff file, any PNG or SVG the app makes) must not depend on the active theme: they use the light set, so a file looks the same wherever it is opened. I did not check whether the app makes image exports today. Whether the session is stored in localStorage or sessionStorage is still an open item from earlier rounds, and this plan does not settle it.

**GDPR, data and consent:**

- **Stored theme preference.** `vz-theme` holds one word (`light` or `dark`) in `localStorage`, on the user's device only. It is written only after the user picks Light or Dark in the settings or the palette, never before, and picking System deletes it. It is never sent to a server, never read for analytics and never combined with anything else. It is a functional preference that the user chose, not tracking, so **no consent banner is needed for it**. The EU regulators' guidance on exempt storage (Article 29 Working Party Opinion 04/2012, section 3.6, which I read) names user-interface customisation that the user explicitly requests, such as a language flag, and the same rule covers `localStorage` as well as cookies. One condition from that same section matters: on its own the exemption covers a choice kept for a session or a few hours. To keep the choice for longer, the guidance says a short note next to the control is what makes the user's action informed. So the Theme control carries one line under it, "Your choice is remembered on this device", and the privacy note gets the same sentence. With that line, the stored choice is both exempt and informed. I am not a lawyer, so the owner should confirm once. Reading `prefers-color-scheme` is local and stores nothing.
- **Fonts.** Newsreader, Inter and JetBrains Mono are self-hosted today through `@fontsource` files bundled by Vite. They stay that way. No Google Fonts or other third-party font CDN calls, so no IP address leaves to a font host and no consent is needed for fonts. `check-tokens.mjs` also flags `fonts.googleapis.com` and `fonts.gstatic.com` in CSS and HTML.
- **Excalidraw**, when it lands, may fetch its own canvas fonts and assets from a CDN by default (unverified). Self-host them through its asset path setting before it ships, or ask for consent first.
- The state sheet route holds no personal data and is excluded from the production bundle.

**How it fails:**

- **Flash of the wrong theme (FOUC):** three layers stop it. (1) The blocking script in `<head>` sets an explicit choice before first paint. (2) With no stored choice, `color-scheme: light dark`, the `color-scheme` meta tag and the root `background` in the first stylesheet make the browser paint the system theme on its own. (3) The fade is added only on a switch, never on load. The Playwright frame recorder in PR 4 proves it for the stored-light-system-dark, stored-dark-system-light and nothing-stored cases.
- **Storage blocked or throwing** (private mode, a locked-down browser): every access is in `try/catch`, the app follows the system, and a manual choice lasts for the session in memory.
- **System theme changes mid-session:** while on System, the `matchMedia` listener flips the app with the 200ms fade (or instantly under reduced motion).
- **Font fallback metrics:** `font-display: swap` stays. The three fallback `@font-face` faces use `size-adjust`, `ascent-override` and `descent-override` matched to each web font, so text doesn't shift when the font arrives. CLS stays at 0 on the core path.
- **No JS:** the app is a React SPA, so without JS there is no UI. A plain `<noscript>` message in system fonts on `--bg` is the target (I did not read `index.html`; confirm what is there today). It follows the system theme through `color-scheme`, with no script needed.
- **Older browsers:** without `light-dark()`, the generated `@supports not` hex block gives the same two themes through `prefers-color-scheme` and `data-theme`. Without `color-mix()` or `oklch()`, the hex fallbacks give the same washes. Brand colours are plain hex, so they never depend on new colour functions. The PR 1 tests prove the two outputs hold identical pairs.
- **High contrast and forced colours:** the browser's forced colours override both themes. Shadows are off, the focus ring uses `Highlight`, and system colours replace fills and edges. The danger wash button keeps its label and icon, and a gem pip loses its colour, so no meaning rests on hue (rule 5, section 2.3). The runtime checks run once with `forcedColors: "active"`.
- **Reduced motion:** section 2.10 and the theme fade (section 2.14.4). **No sound** by default.
- **Print:** always the light theme.
- **Lint lock drift:** a rule that goes stale would stop protecting. The replay check against `93c01bd` and the planted fixtures make a silent loss visible. The allowlist is reviewed in every PR that touches it.
- **Excalidraw canvas colours:** the canvas takes hex, and Excalidraw's own dark theme would transform them (section 2.11). The canvas stays on its light theme and takes `themes.light` or `themes.dark` from `tokens.ts` on every theme change, never typed by hand.
- **One theme drifting from the other:** a retune of a light value without its dark partner would break the pair. `tokens.ts` makes both values required, and the dark checks run on every PR.

## Update 9 Dec 2026, 13:21

Audit fixes F1 to F4 (log-actor ink plus pip, error ink on ruby light, --line-ui edges, goStep stage glow) are moving out of PR 2 and PR 3. They are built in a separate PR, where review pays particular attention to how heavy the --line-ui edges look. PR 1 (the tiers plus the --ui-* mapping) and the check-tokens lock still go ahead.

## Update 9 Dec 2026, 13:46 (decisions answered, dark theme specified)

The owner closed all open decisions: warm paper and teal stay, the three current fonts stay (Instrument Sans and Geist Mono are dropped), and dark mode ships in the first round. This revision adds the dark theme (sections 2.2, 2.4b and 2.14), the `light-dark()` token mechanism with a hex fallback, the theme switch (follows the system, manual toggle stored locally, 200ms fade, instant under reduced motion, no sound), a PR sequence of seven mandatory PRs with the switch in PR 4, a decisions section with nothing open, and updated production notes for no flash on load and for the stored preference. The audit-fix note above still stands: F1 to F4 stay in the separate audit-fix PR.
