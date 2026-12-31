# Building Plan Studio — Design Direction

## Product feel

A professional but inviting architectural studio for homeowners, designers, and students. The interface should feel like a working desk: precise, spatial, calm, and confident. The 2D plan is the source of truth; the 3D view and environmental simulation are live reflections of it.

## Shared domain language

- **Primary workspace:** left tool rail + central 2D drafting canvas + right 3D/environment context pane.
- **Core objects:** walls, rooms, doors, windows, furniture, sun path, wind direction, weather state, season.
- **Interaction model:** select tool -> draw/edit on plan -> see immediate 3D/environment update -> inspect details in side panel.
- **Data cues:** dimensions in meters, compass orientation (N marker), time-of-day, season label, temperature, wind speed/direction.

## Design tokens (carry into build)

```css
:root {
  /* Candidate A (Daylight Vellum) overrides these defaults */
  --bg: #f6f1e8;
  --bg-panel: #fffaf2;
  --bg-canvas: #f3ede2;
  --ink: #2b2a27;
  --ink-muted: #6a665f;
  --line: #d8d1c4;
  --accent: #b86a3c; /* terracotta */
  --accent-2: #6f8a5f; /* sage */
  --accent-cool: #5b7c8f; /* steel blue */
  --sun: #e7b35a;
  --danger: #c45b4d;
  --radius: 14px;
  --radius-sm: 8px;
  --shadow: 0 8px 24px rgba(43, 42, 39, 0.08);
  --font-display: "Fraunces", "Iowan Old Style", Georgia, serif;
  --font-ui: "IBM Plex Sans", "Avenir Next", "Segoe UI", sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, SFMono-Regular, monospace;
}
```

## Typography

- **Display/headings:** expressive serif for studio title and section headings (candidate-specific).
- **UI/body:** clean humanist sans for controls, labels, inspectors.
- **Technical values:** mono for dimensions, coordinates, time, temperature, wind speed.
- Hierarchy: page title 28-32px, panel title 13-14px uppercase/letterspaced or small caps, body 13-14px, metrics 12px mono.

## Layout grammar

- **App frame:** full-height viewport; header 56-64px; main 3-column workspace.
- **Columns (desktop 1280px):** tool rail 72-88px | 2D plan canvas flex 1.2 | 3D+environment pane flex 1.
- **2D canvas:** dominant surface with grid, compass, scale bar, room labels, dimension lines. Light paper/blueprint texture appropriate to theme.
- **3D viewport:** framed card with orbit hint, time/season badge, weather overlay.
- **Control surfaces:** segmented tool buttons, sliders for time/season, toggles/chips for weather, property inspector rows.
- **Panels:** soft radius, 1px borders, subtle shadow; no nested cards.

## Component rules

- Tool rail buttons: 44px min touch target, icon + tooltip/label, active state clearly filled.
- Inspector fields: label left, value right; sliders with numeric readout.
- Environment chips: icon + label (Sunny/Overcast/Rain/Snow, Calm/Breezy/Gusty).
- Status bar: cursor position, zoom, units, save state.

## Lighting/material rules (3D)

- Floor slabs matte, walls semi-matte with soft shadow falloff.
- Sunlight warm directional; shadows lengthen at morning/evening.
- Glass/windows tinted cool; interior lights warm at dusk/night.
- Weather: rain streaks/fog overlay subtle; wind shown via animated arrows/particles (visual cue, not clutter).

## Responsive behavior

- **1280px desktop:** 3-column layout as above; 3D pane stacked (3D view over environment/inspector).
- **390px mobile:** single column, sticky top bar, tool rail becomes horizontal scroll row, 2D canvas first (55vh), 3D view second, environment/inspector accordion below. Keep primary actions thumb-reachable; no hover-only controls.

## Accessibility & craft

- Contrast >= 4.5:1 for text; visible focus rings.
- Icons paired with text in inspectors/chips.
- Motion restrained: gentle sun-path/wind animation, no gratuitous transitions.
- Realistic sample plan content (living, kitchen, bed, bath) with believable dimensions.
