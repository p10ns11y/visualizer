# MiniZinc WASM CLI glue

`minizinc.cjs` is the Emscripten CLI glue from the MiniZinc 2.11.1 WebAssembly build (`minizinc-compiler-only-wasm32-emscripten`). The matching `minizinc.wasm` and `minizinc.data` files ship in the `minizinc@4.6.1` npm package and are byte-identical to that tarball.

MiniZinc and this glue are Mozilla Public License 2.0. The generator loads the glue in Node and points it at the npm WASM files. Every solve passes `--solver gecode`.
