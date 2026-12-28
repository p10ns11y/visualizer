---
name: design-principles
description: "Apply when you change or review Visualizer UI taste, layout, or interaction."
---

# Design principles

General engineering-design principles come from pstack, through flowingstack. The visual spec is root `DESIGN.md`.

- A calm interface: one primary surface and at most one secondary panel. Panels and docks mount only while in use. Judged by the driver.
- Classify each element as static (always visible) or dynamic (progressive reveal). Weigh space and layout shift for every placement. Judged by the driver.
- Geometry, symmetry, and ratios matter. Micro-interactions must have a purpose and never flash. Judged by the driver.
- Build slowly, like construction. No teardown-later hacks. Judged by the driver.
- Native first: HTML semantics, then CSS (Tailwind v4, shadcn), then ui-sdk, then JS only when it is the best choice. Check: `pnpm check:ui-architecture`.
