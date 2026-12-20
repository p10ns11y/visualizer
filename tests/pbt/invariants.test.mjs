import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyAnswer, applyDecide, applyFlow, applyPick, applyUnpick } from "../../packages/sdk/src/apply.ts";
import { APP_TYPES, QUESTION_IDS, QUESTIONS } from "../../packages/sdk/src/catalog.ts";
import { OP_NAMES, parseOp } from "../../packages/sdk/src/ops.ts";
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

function pick(next, list) {
  return list[Math.floor(next() * list.length)];
}

function randomString(next, min = 0, max = 16) {
  const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_- /:.!?\u00e9";
  const len = min + Math.floor(next() * (max - min + 1));
  let out = "";
  for (let i = 0; i < len; i += 1) {
    out += alphabet[Math.floor(next() * alphabet.length)];
  }
  return out;
}

function randomAdversarialValue(next, depth = 0) {
  if (depth >= 2) {
    return pick(next, [undefined, null, 0, -1, 42, NaN, true, false, "", "x", randomString(next, 1, 8)]);
  }
  const kind = Math.floor(next() * 8);
  if (kind === 0) return null;
  if (kind === 1) return undefined;
  if (kind === 2) return next() > 0.5 ? Math.floor(next() * 1000) - 500 : NaN;
  if (kind === 3) return next() > 0.5;
  if (kind === 4) return randomString(next, 0, 12);
  if (kind === 5) {
    const len = Math.floor(next() * 4);
    return Array.from({ length: len }, () => randomAdversarialValue(next, depth + 1));
  }
  const obj = {};
  const keys = [
    "type",
    "surfaceId",
    "rootId",
    "nodes",
    "id",
    "component",
    "props",
    "version",
    "flow",
    "assist",
    "items",
  ];
  const count = Math.floor(next() * 4);
  for (let i = 0; i < count; i += 1) {
    obj[pick(next, keys)] = randomAdversarialValue(next, depth + 1);
  }
  return obj;
}

function runRandomBoardSequence(next, steps) {
  let board = emptySnapshot();
  const events = ["PICK", "UNPICK", "ANSWER", "DECIDE", "REVIEW", "EDIT", "HANDOFF", "RESET"];
  for (let i = 0; i < steps; i += 1) {
    const ev = pick(next, events);
    if (ev === "PICK") {
      board = applyPick(board, pick(next, APP_TYPES), next() > 0.2 ? "human" : "agent").state;
    } else if (ev === "UNPICK") {
      board = applyUnpick(board).state;
    } else if (ev === "ANSWER") {
      const qid = pick(next, QUESTION_IDS);
      const choice = pick(next, QUESTIONS[qid].options).value;
      board = applyAnswer(board, qid, choice, next() > 0.2 ? "human" : "agent").state;
    } else if (ev === "DECIDE") {
      const choice = pick(next, ["email", "none", "later"]);
      board = applyDecide(board, "auth", choice, next() > 0.2 ? "human" : "agent").state;
    } else {
      board = applyFlow(board, ev).state;
    }
  }
  return board;
}

describe("PBT declared invariants", () => {
  it("INV-006 startPhase stays inside the four named phases", () => {
    const next = rng(7);
    const phases = new Set(["empty", "drafting", "picked", "refining"]);
    for (let i = 0; i < 80; i += 1) {
      const type = next() > 0.5 ? pick(next, APP_TYPES) : undefined;
      const text = next() > 0.5 ? randomString(next, 1, 10) : " ".repeat(Math.floor(next() * 4));
      const attachments =
        next() > 0.6 ? [{ name: `${randomString(next, 1, 6)}.md`, type: "text/markdown", size: 1, lost: false }] : [];
      const answers = next() > 0.6 ? { [pick(next, QUESTION_IDS)]: { choice: "users", by: "human" } } : {};
      const decisions = next() > 0.7 ? [{ card: "auth", choice: "later", by: "human", seq: i + 1 }] : [];
      const board = { ...emptySnapshot(), text, attachments, type, answers, decisions };
      const phase = startPhase(board);
      assert.equal(phases.has(phase), true);
      if (!type && !text.trim() && attachments.length === 0) assert.equal(phase, "empty");
      if (!type && (text.trim() || attachments.length > 0)) assert.equal(phase, "drafting");
    }
  });

  it("INV-007 auth gap tracks type and hold across random event sequences", () => {
    const next = rng(11);
    for (let trial = 0; trial < 80; trial += 1) {
      const board = runRandomBoardSequence(next, 1 + Math.floor(next() * 14));
      const open = activeGaps(board).some((gap) => gap.id === "auth");
      const expectOpen = (board.type === "webApp" || board.type === "saas") && board.answers.hold?.choice === "records";
      assert.equal(open, expectOpen);
    }
    for (const type of APP_TYPES) {
      for (const hold of ["nothing", "files", "records"]) {
        const board = applyAnswer(applyPick(emptySnapshot(), type, "human").state, "hold", hold, "human").state;
        const open = activeGaps(board).some((gap) => gap.id === "auth");
        const expectOpen = (type === "webApp" || type === "saas") && hold === "records";
        assert.equal(open, expectOpen);
      }
    }
  });

  it("INV-008 validateSurface rejects adversarial random shapes without throwing", () => {
    const next = rng(13);
    const valid = validateSurface({
      type: "A2UI_SURFACE",
      surfaceId: "s-1",
      rootId: "root",
      nodes: [{ id: "root", component: "Column", props: { children: [] } }],
    });
    assert.equal(valid.ok, true);

    const adversarial = [
      null,
      undefined,
      {},
      { type: "A2UI_SURFACE", surfaceId: "s", rootId: "root", nodes: [] },
      {
        type: "A2UI_SURFACE",
        surfaceId: "s",
        rootId: "missing",
        nodes: [{ id: "root", component: "Column", props: { children: [] } }],
      },
      { type: "A2UI_SURFACE", surfaceId: "s", rootId: "root", nodes: [{ id: "root", component: "Nope", props: {} }] },
      {
        type: "A2UI_SURFACE",
        surfaceId: "s",
        rootId: "root",
        nodes: [{ id: "root", component: "Column", props: { children: 123 } }],
      },
      { __proto__: { type: "A2UI_SURFACE" } },
    ];
    for (const sample of adversarial) {
      assert.equal(validateSurface(sample).ok, false);
    }
    for (let i = 0; i < 100; i += 1) {
      const sample = randomAdversarialValue(next);
      const result = validateSurface(sample);
      assert.equal(typeof result.ok, "boolean");
      if (!result.ok) assert.equal(typeof result.code, "string");
    }
  });

  it("INV-009 parseOp rejects random unknown names and malformed inputs", () => {
    const next = rng(17);
    const validSet = new Set(OP_NAMES);
    const reserved = ["", "constructor", "toString", "__proto__", "PICK", "HANDOFF", "drop"];
    for (const name of reserved) {
      assert.equal(parseOp(name, { appType: "website" }).ok, false);
    }
    for (let i = 0; i < 80; i += 1) {
      const name = randomString(next, 0, 14);
      if (validSet.has(name)) continue;
      assert.equal(parseOp(name, randomAdversarialValue(next)).ok, false);
    }
    for (let i = 0; i < 60; i += 1) {
      const opName = pick(next, OP_NAMES);
      const badInput = pick(next, [
        null,
        "str",
        42,
        [],
        { appType: "desktop" },
        { text: "" },
        { ids: [] },
        { id: "nope" },
      ]);
      if (opName === "review" || opName === "edit" || opName === "hand_off" || opName === "reset") {
        // Empty-schema ops coerce null/undefined to {} via `raw ?? {}` and accept plain objects.
        if (badInput === null || (typeof badInput === "object" && !Array.isArray(badInput))) continue;
      }
      assert.equal(
        parseOp(opName, badInput).ok,
        false,
        `expected parseOp(${opName}) to reject ${JSON.stringify(badInput)}`,
      );
    }
  });

  it("INV-010 restoreSession rejects random corrupted snapshots and accepts valid ones", () => {
    const next = rng(19);
    const roundTrip = restoreSession(emptySnapshot());
    assert.ok(roundTrip);
    assert.equal(roundTrip.version, 1);

    const invalidFlows = ["flying", "idle", "", null, 42, "Composing"];
    const invalidAssists = ["busy", "composing", "", null, 0];
    for (let i = 0; i < 80; i += 1) {
      const sample =
        i % 3 === 0
          ? randomAdversarialValue(next)
          : i % 3 === 1
            ? { ...emptySnapshot(), version: pick(next, [0, 2, "1", null, undefined]) }
            : { ...emptySnapshot(), flow: pick(next, invalidFlows), assist: pick(next, invalidAssists) };
      assert.equal(restoreSession(sample), undefined);
    }
  });

  it("INV-011 checkRequest enforces loopback, origin, fetchSite, and JSON across random cases", () => {
    const next = rng(23);
    const methods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"];
    const writeMethods = ["POST", "PUT", "PATCH", "DELETE"];
    const foreignHosts = ["evil.example", "127.0.0.2", "localhost.evil", "0.0.0.0", "[::1]"];
    const contentTypes = ["text/plain", "text/html", "application/x-www-form-urlencoded", "multipart/form-data", ""];

    for (let i = 0; i < 80; i += 1) {
      const port = 1024 + Math.floor(next() * 40000);
      const localHost = `${next() > 0.5 ? "localhost" : "127.0.0.1"}:${port}`;
      const foreignHost = `${pick(next, foreignHosts)}:${port}`;
      const method = pick(next, methods);
      assert.equal(checkRequest({ method, host: foreignHost, contentType: "application/json" }, port).ok, false);

      const writeMethod = pick(next, writeMethods);
      assert.equal(
        checkRequest(
          { method: writeMethod, host: localHost, origin: `http://${foreignHost}`, contentType: "application/json" },
          port,
        ).ok,
        false,
      );
      assert.equal(
        checkRequest(
          {
            method: writeMethod,
            host: localHost,
            fetchSite: pick(next, ["cross-site", "same-site"]),
            contentType: "application/json",
          },
          port,
        ).ok,
        false,
      );
      assert.equal(
        checkRequest({ method: writeMethod, host: localHost, contentType: pick(next, contentTypes) }, port).ok,
        false,
      );
      assert.equal(checkRequest({ method: pick(next, ["GET", "HEAD"]), host: localHost }, port).ok, true);
      assert.equal(
        checkRequest(
          {
            method: writeMethod,
            host: localHost,
            origin: `http://${localHost}`,
            fetchSite: next() > 0.5 ? "same-origin" : "none",
            contentType: "application/json",
          },
          port,
        ).ok,
        true,
      );
    }
  });

  it("INV-012 progress stays bounded across random event sequences", () => {
    const next = rng(29);
    for (let trial = 0; trial < 80; trial += 1) {
      const board = runRandomBoardSequence(next, 1 + Math.floor(next() * 16));
      const counts = progress(board);
      assert.ok(counts.answered >= 0);
      assert.ok(counts.total >= 0);
      assert.ok(counts.answered <= counts.total);
    }
  });

  it("INV-014 admitJson rejects random malformed JSON and oversize buffers", async () => {
    const next = rng(31);
    const encoder = new TextEncoder();
    const badFragments = ["{", "]", "not-json", '{"a":', "[1,2,", '"unterminated', "undefined", "NaN"];
    for (let i = 0; i < 40; i += 1) {
      const raw = i < badFragments.length ? badFragments[i] : `{${randomString(next, 1, 20)}`;
      const res = await admitJson(encoder.encode(raw), () => ({ ok: true, value: null }));
      assert.equal(res.ok, false);
    }
    for (let i = 0; i < 12; i += 1) {
      const extra = 1 + Math.floor(next() * 4096);
      const oversize = new Uint8Array(ADMIT_BYTE_CAP + extra);
      oversize.fill(0x20);
      const res = await admitJson(oversize, () => ({ ok: true, value: null }));
      assert.equal(res.ok, false);
    }
    const okRes = await admitJson(encoder.encode('{"n":1}'), (value) =>
      value && typeof value === "object" ? { ok: true, value } : { ok: false, reason: "bad" },
    );
    assert.equal(okRes.ok, true);
  });
});
