import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyAnswer, applyPick } from "../../packages/sdk/src/apply.ts";
import { isAppType } from "../../packages/sdk/src/catalog.ts";
import { parseOp } from "../../packages/sdk/src/ops.ts";
import { activeGaps, nextQuestion, openIds, progress, startPhase } from "../../packages/sdk/src/phase.ts";
import { restoreSession } from "../../packages/sdk/src/session.ts";
import { ADMIT_BYTE_CAP, admitJson } from "../../packages/sdk/src/surface-actions.ts";
import { validateSurface } from "../../packages/sdk/src/surfaces.ts";
import { emptySnapshot } from "../../packages/sdk/src/types.ts";
import { checkRequest } from "../../packages/runner/src/guard.ts";

describe("blind TDD phase, parsers, and request checks", () => {
  it("treats whitespace-only text as empty and attachments as drafting", () => {
    const blank = { ...emptySnapshot(), text: "   " };
    assert.equal(startPhase(blank), "empty");
    const attached = {
      ...emptySnapshot(),
      attachments: [{ name: "note.md", type: "text/markdown", size: 4, lost: false }],
    };
    assert.equal(startPhase(attached), "drafting");
  });

  it("enters refining after a human pick prefills answers, and stays refining after an override", () => {
    const typedOnly = { ...emptySnapshot(), type: "website" };
    assert.equal(startPhase(typedOnly), "picked");
    const picked = applyPick(emptySnapshot(), "website", "human").state;
    assert.equal(startPhase(picked), "refining");
    const answered = applyAnswer(picked, "who", "users", "human").state;
    assert.equal(startPhase(answered), "refining");
    const decided = { ...picked, decisions: [{ card: "auth", choice: "later", by: "human", seq: 1 }] };
    assert.equal(startPhase(decided), "refining");
  });

  it("opens the auth gap only for webApp or saas holding records", () => {
    const website = applyPick(emptySnapshot(), "website", "human").state;
    const webRecords = applyAnswer(
      applyPick(emptySnapshot(), "webApp", "human").state,
      "hold",
      "records",
      "human",
    ).state;
    const saasFiles = applyAnswer(applyPick(emptySnapshot(), "saas", "human").state, "hold", "files", "human").state;
    const saasRecords = applyAnswer(
      applyPick(emptySnapshot(), "saas", "human").state,
      "hold",
      "records",
      "human",
    ).state;
    assert.deepEqual(
      activeGaps(website).map((gap) => gap.id),
      [],
    );
    assert.deepEqual(
      activeGaps(webRecords).map((gap) => gap.id),
      ["auth"],
    );
    assert.deepEqual(
      activeGaps(saasFiles).map((gap) => gap.id),
      [],
    );
    assert.deepEqual(
      activeGaps(saasRecords).map((gap) => gap.id),
      ["auth"],
    );
  });

  it("lists type and unanswered questions, then drops a settled gap", () => {
    const empty = emptySnapshot();
    assert.deepEqual(openIds(empty), ["type", "who", "hold", "reach"]);
    assert.equal(nextQuestion(empty), "who");
    const records = applyAnswer(applyPick(emptySnapshot(), "webApp", "human").state, "hold", "records", "human").state;
    assert.equal(openIds(records).includes("auth"), false);
    const unsettled = {
      ...records,
      decisions: records.decisions.filter((decision) => decision.card !== "auth"),
    };
    assert.equal(openIds(unsettled).includes("auth"), true);
    const settled = {
      ...records,
      decisions: [{ card: "auth", choice: "email", by: "human", seq: 1 }],
    };
    assert.equal(openIds(settled).includes("auth"), false);
    const openCounts = progress(unsettled);
    const counts = progress(settled);
    assert.equal(
      records.decisions.some((d) => d.card === "auth" && d.choice === "later"),
      true,
    );
    assert.equal(counts.answered, openCounts.answered + 1);
    assert.equal(counts.total, openCounts.total);
    assert.ok(counts.answered <= counts.total);
    assert.ok(counts.answered >= 0);
  });

  it("accepts only the six app types", () => {
    assert.equal(isAppType("website"), true);
    assert.equal(isAppType("desktop"), false);
  });

  it("rejects unknown ops and invalid pick input", () => {
    assert.equal(parseOp("explode", {}).ok, false);
    assert.equal(parseOp("pick", { appType: "desktop" }).ok, false);
    assert.equal(parseOp("pick", { appType: "website" }).ok, true);
    assert.equal(parseOp("prompt", { text: "" }).ok, false);
  });

  it("rejects malformed surfaces and accepts a minimal column", () => {
    assert.equal(validateSurface(null).ok, false);
    assert.equal(validateSurface({ type: "A2UI_SURFACE" }).ok, false);
    const unknown = validateSurface({
      type: "A2UI_SURFACE",
      surfaceId: "s",
      rootId: "root",
      nodes: [{ id: "root", component: "Widget", props: {} }],
    });
    assert.equal(unknown.ok, false);
    if (!unknown.ok) assert.equal(unknown.code, "UNKNOWN_NAME");
    const missing = validateSurface({
      type: "A2UI_SURFACE",
      surfaceId: "s",
      rootId: "missing",
      nodes: [{ id: "root", component: "Column", props: { children: [] } }],
    });
    assert.equal(missing.ok, false);
    if (!missing.ok) assert.equal(missing.code, "MISSING_ROOT");
    const ok = validateSurface({
      type: "A2UI_SURFACE",
      surfaceId: "s",
      rootId: "root",
      nodes: [{ id: "root", component: "Column", props: { children: [] } }],
    });
    assert.equal(ok.ok, true);
  });

  it("refuses a broken session payload", () => {
    assert.equal(restoreSession(null), undefined);
    assert.equal(restoreSession({ version: 2 }), undefined);
    assert.equal(restoreSession({ version: 1, flow: "flying", assist: "idle", items: [] }), undefined);
  });

  it("admits JSON under the byte cap and rejects junk or oversize", async () => {
    const encoder = new TextEncoder();
    const good = await admitJson(encoder.encode('{"ok":true}'), (value) =>
      value && typeof value === "object" ? { ok: true, value } : { ok: false, reason: "bad" },
    );
    assert.equal(good.ok, true);
    const junk = await admitJson(encoder.encode("not-json"), () => ({ ok: true, value: null }));
    assert.equal(junk.ok, false);
    const oversize = await admitJson(new Uint8Array(ADMIT_BYTE_CAP + 1), () => ({ ok: true, value: null }));
    assert.equal(oversize.ok, false);
  });

  it("allows loopback GET and blocks foreign or non-JSON writes", () => {
    const port = 4317;
    assert.deepEqual(checkRequest({ method: "GET", host: "localhost:4317" }, port), { ok: true });
    assert.equal(checkRequest({ method: "GET", host: "evil.example:4317" }, port).ok, false);
    assert.equal(
      checkRequest(
        {
          method: "POST",
          host: "127.0.0.1:4317",
          origin: "http://evil.example",
          contentType: "application/json",
        },
        port,
      ).ok,
      false,
    );
    assert.equal(checkRequest({ method: "POST", host: "localhost:4317", contentType: "text/plain" }, port).ok, false);
    assert.equal(
      checkRequest(
        {
          method: "POST",
          host: "localhost:4317",
          origin: "http://localhost:4317",
          fetchSite: "same-origin",
          contentType: "application/json",
        },
        port,
      ).ok,
      true,
    );
    assert.equal(
      checkRequest(
        {
          method: "POST",
          host: "localhost:4317",
          origin: "http://localhost:4317",
          contentType: "application/json",
        },
        port,
      ).ok,
      true,
    );
    assert.equal(
      checkRequest(
        {
          method: "POST",
          host: "127.0.0.1:4317",
          origin: "http://127.0.0.1:4317",
          fetchSite: "none",
          contentType: "application/json",
        },
        port,
      ).ok,
      true,
    );
    assert.equal(
      checkRequest(
        {
          method: "POST",
          host: "localhost:4317",
          fetchSite: "cross-site",
          contentType: "application/json",
        },
        port,
      ).ok,
      false,
    );
  });
});
