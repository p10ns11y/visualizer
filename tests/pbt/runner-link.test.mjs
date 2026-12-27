import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RUNNER_LINK_OFF, nextRunnerLink } from "../../apps/web/src/lib/runner-link-state.ts";

function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const LABELS = ["", "Grok", "Claude Agent", "Gemini"];

describe("PBT runner link", () => {
  it("INV-022 an ended session stays ended through any panel close and reopen until a new connection", () => {
    for (let seed = 1; seed <= 400; seed += 1) {
      const next = rng(seed);
      let link = nextRunnerLink(RUNNER_LINK_OFF, { connected: true, label: "Grok" });
      link = nextRunnerLink(link, { connected: false, label: "Grok", ended: true });
      const steps = Math.floor(next() * 24);
      for (let i = 0; i < steps; i += 1) {
        // A reopened panel publishes not connected: unknown runner, offline, no session, or ended again.
        link = nextRunnerLink(link, {
          connected: false,
          label: LABELS[Math.floor(next() * LABELS.length)],
          working: next() < 0.5,
          ended: next() < 0.3,
        });
        assert.equal(link.ended, true, `seed ${seed} step ${i}`);
        assert.equal(link.connected, false);
        assert.notEqual(link.label, "", `seed ${seed} keeps a harness name to reconnect`);
      }
      link = nextRunnerLink(link, { connected: true, label: "Grok" });
      assert.equal(link.ended, false);
      assert.equal(link.connected, true);
    }
  });
});
