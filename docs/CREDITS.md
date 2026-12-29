# Credits

Attribution for Visualizer diagram palettes, the interactive docs hub, and the local Elyx integration.

- Diagram preset palettes (`Classic`, `Signal Flow`, `Blueprint`, `Editorial`, `Sketch`, `Pastel`, `Playbook`, `Notebook`), semantic role color system, live-flow motion treatment, and interactive docs hub inspired by and adapted from [Archify](https://github.com/tt-a1i/archify).
- Interactive `.elyx` screen rendering (`appearance` + multi-axis `@context` switching), semantic layer trees, on-demand resolved CSS/token inspection, Code Component previews (`elyx.root` → `ElyxRenderRoot`), WebMCP tools (`board_elyx_render`, `board_elyx_inspect`, `board_elyx_diagnostics`), and shareable `.agents/elyx/workflows/` recipes powered by the local [`@elyx-design/cli`](https://elyx.design) integration (`pnpm check:elyx`).
- Stage layout generation (`pnpm gen:stage-layout`) solves with the MiniZinc 2.11.1 WebAssembly CLI in Node. The `minizinc.wasm` and `minizinc.data` files come from the [`minizinc`](https://www.npmjs.com/package/minizinc) npm package 4.6.1. The CLI glue in `scripts/vendor/minizinc.cjs` comes from the same MiniZinc 2.11.1 WASM build. MiniZinc and the `minizinc` JS library are Mozilla Public License 2.0. The generator always passes `--solver gecode`. The WASM build used here reports Gecode 6.6.2 (`org.minizinc.gecode_presolver`). Gecode is MIT-licensed ([gecode.dev](https://www.gecode.dev/)). The same WASM build also ships Chuffed 0.14.0 (MIT), HiGHS 1.16.1 (MIT), and COIN-BC 2.10.13 (Eclipse Public License 2.0). CI runs the packaged WASM and does not compile Gecode.

ui-sdk pattern credits are in the root [CREDITS.md](../CREDITS.md). Handoff-pack credits are in [handoff/00-credits.md](handoff/00-credits.md).
