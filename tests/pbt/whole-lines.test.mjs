import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { wholeLineBand } from "../../apps/web/src/lib/whole-lines.ts";

function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const straddles = (l, top, bottom) =>
  l.bottom > top + 0.5 && l.top < bottom - 0.5 && (l.top < top - 0.5 || l.bottom > bottom + 0.5);

describe("PBT whole lines", () => {
  it("INV-023 no text line straddles the visible band of a scroll container", () => {
    for (let seed = 1; seed <= 500; seed += 1) {
      const next = rng(seed);
      const height = 120 + Math.floor(next() * 480);
      const lines = Array.from({ length: Math.floor(next() * 40) }, () => {
        const top = Math.floor(next() * 1000) - 200;
        return { top, bottom: top + 12 + Math.floor(next() * 16) };
      });
      const band = wholeLineBand(lines, height);
      assert.ok(band.top >= 0 && band.bottom <= height && band.top <= band.bottom, `seed ${seed} bounds`);
      if (band.top >= band.bottom) continue;
      assert.deepEqual(
        lines.filter((l) => straddles(l, band.top, band.bottom)),
        [],
        `seed ${seed} straddling line`,
      );
    }
  });
});
