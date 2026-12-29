# MiniZinc WASM CLI glue

`minizinc.cjs` is the Emscripten CLI glue from the MiniZinc 2.11.1 WebAssembly build (`minizinc-compiler-only-wasm32-emscripten`). The matching `minizinc.wasm` and `minizinc.data` files ship in the `minizinc@4.6.1` npm package and are byte-identical to that tarball.

MiniZinc and this glue are Mozilla Public License 2.0. The vendored glue is modified: the default home placeholder `/home/web_user` is rewritten to `/home/user`, and those edits are marked inline. The file keeps the MPL-2.0 notice. The generator loads the glue in Node and points it at the npm WASM files. Every solve passes `--solver gecode`.
