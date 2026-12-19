import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyAnswer, applyPick } from "../../packages/sdk/src/apply.ts";
import { APP_TYPES } from "../../packages/sdk/src/catalog.ts";
import { parseOp } from "../../packages/sdk/src/ops.ts";
import { activeGaps, progress, startPhase } from "../../packages/sdk/src/phase.ts";
import { restoreSession } from "../../packages/sdk/src/session.ts";
import { ADMIT_BYTE_CAP, admitJson } from "../../packages/sdk/src/surface-actions.ts";
import { validateSurface } from "../../packages/sdk/src/surfaces.ts";
import { emptySnapshot } from "../../packages/sdk/src/types.ts";
import { checkRequest } from "../../packages/runner/src/guard.ts";

function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe("PBT declared invariants", () => {
  it("INV-006 startPhase stays inside the four named phases", () => {
    const next = rng(7);
    const phases = new Set(["empty", "drafting", "picked", "refining"]);
    for (let i = 0; i < 40; i += 1) {
      const type = next() > 0.5 ? APP_TYPES[Math.floor(next() * APP_TYPES.length)] : undefined;
      const board = {
        ...emptySnapshot(),
        text: next() > 0.5 ? "idea" : "  ",
        attachments: next() > 0.7 ? [{ name: "a.md", type: "text/markdown", size: 1, lost: false }] : [],
        type,
        answers: next() > 0.6 ? { who: { choice: "users", by: "human" } } : {},
        decisions: next() > 0.8 ? [{ card: "auth", choice: "later", by: "human", seq: 1 }] : [],
      };
      assert.equal(phases.has(startPhase(board)), true);
    }
  });

  it("INV-007 auth gap tracks type and hold", () => {
    const next = rng(11);
    for (const type of APP_TYPES) {
      for (const hold of ["nothing", "files", "records"]) {
        const board = applyAnswer(applyPick(emptySnapshot(), type, "human").state, "hold", hold, "human").state;
        const open = activeGaps(board).some((gap) => gap.id === "auth");
        const expectOpen = (type === "webApp" || type === "saas") && hold === "records";
        assert.equal(open, expectOpen);
      }
    }
    assert.equal(next() >= 0, true);
  });

  it("INV-008 validateSurface never throws on random junk", () => {
    const next = rng(13);
    const samples = [null, 0, "x", [], {}, { type: "A2UI_SURFACE" }, { nodes: next() }];
    for (const sample of samples) {
      const result = validateSurface(sample);
      assert.equal(typeof result.ok, "boolean");
    }
  });

  it("INV-009 parseOp rejects unknown names across samples", () => {
    for (const name of ["", "PICK", "drop", "run", "unknown"]) {
      assert.equal(parseOp(name, { appType: "website" }).ok, false);
    }
  });

  it("INV-010 restoreSession rejects non-snapshots", () => {
    for (const sample of [undefined, null, 1, "board", [], { version: 0 }, { version: 1 }]) {
      assert.equal(restoreSession(sample), undefined);
    }
  });

  it("INV-011 checkRequest rejects foreign hosts for random methods", () => {
    for (const method of ["GET", "HEAD", "POST", "PUT"]) {
      const verdict = checkRequest({ method, host: "evil.example:4317", contentType: "application/json" }, 4317);
      assert.equal(verdict.ok, false);
    }
  });

  it("INV-012 progress stays bounded for every app type", () => {
    for (const type of APP_TYPES) {
      const picked = applyPick(emptySnapshot(), type, "human").state;
      const counts = progress(picked);
      assert.ok(counts.answered >= 0);
      assert.ok(counts.total >= 0);
      assert.ok(counts.answered <= counts.total);
    }
  });

  it("INV-014 admitJson rejects oversize and non-JSON", async () => {
    const encoder = new TextEncoder();
    const junk = await admitJson(encoder.encode("{"), () => ({ ok: true, value: null }));
    assert.equal(junk.ok, false);
    const oversize = await admitJson(new Uint8Array(ADMIT_BYTE_CAP + 8), () => ({ ok: true, value: null }));
    assert.equal(oversize.ok, false);
  });
});
