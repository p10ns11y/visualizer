import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyAddItem,
  applyAddSheet,
  applyAnswer,
  applyAsk,
  applyAttach,
  applyConfirm,
  applyDecide,
  applyFlow,
  applyModel,
  acceptPredicted,
  applyPick,
  applyPredicted,
  applyRemoveSheet,
  applySetItems,
  applyUnpick,
  applyWords,
  runPrompt,
} from "../../packages/sdk/src/apply.ts";
import { emptySnapshot } from "../../packages/sdk/src/types.ts";

describe("blind TDD apply operations", () => {
  it("accepts supported attachment extensions and MIME prefixes up to the ten-file cap", () => {
    let state = emptySnapshot();
    const valid = [
      { name: "spec.md", type: "", size: 10 },
      { name: "data.json", type: "", size: 10 },
      { name: "brief.pdf", type: "", size: 10 },
      { name: "notes.bin", type: "text/plain", size: 10 },
      { name: "shot.bin", type: "image/png", size: 10 },
      { name: "clip.bin", type: "audio/mpeg", size: 10 },
    ];
    for (const file of valid) {
      const next = applyAttach(state, file);
      assert.equal(next.error, undefined, `expected ${file.name} (${file.type}) to succeed`);
      state = next.state;
    }

    const rejected = applyAttach(state, { name: "archive.zip", type: "application/zip", size: 10 });
    assert.ok(rejected.error);

    while (state.attachments.length < 10) {
      const added = applyAttach(state, { name: `f-${state.attachments.length}.md`, type: "", size: 1 });
      assert.equal(added.error, undefined);
      state = added.state;
    }
    const eleventh = applyAttach(state, { name: "extra.md", type: "", size: 1 });
    assert.ok(eleventh.error);
  });

  it("handles applyPick type changes, gap clearing, sheet filtering, seeded resets, and activeSheet fallback", () => {
    const base = {
      ...emptySnapshot(),
      type: "webApp",
      activeSheet: "",
      answers: { who: { choice: "users", by: "human" } },
      words: { who: "builders" },
      decisions: [
        { card: "auth", choice: "email", by: "human", seq: 1 },
        { card: "other", choice: "keep", by: "human", seq: 2 },
      ],
      suggestions: {
        auth: { choice: "later", by: "agent" },
        other: { choice: "keep", by: "agent" },
        type: { choice: "saas", by: "agent" },
      },
      items: [
        { id: "item-app", sheet: "app", kind: "note", x: 0, y: 0 },
        { id: "item-keep", sheet: "freehand-1", kind: "note", x: 1, y: 1 },
      ],
    };

    const invalid = applyPick(base, "desktop", "human");
    assert.ok(invalid.error);

    const same = applyPick(base, "webApp", "human").state;
    assert.equal(same.items.length, 2);
    assert.equal(same.decisions.length, 2);
    assert.equal(same.activeSheet, "app");

    const website = applyPick(emptySnapshot(), "website", "human").state;
    const switched = applyPick(website, "webApp", "human").state;
    assert.equal(switched.answers.who?.choice, "public");
    assert.equal(switched.predicted, undefined);

    const changed = applyPick(base, "saas", "human").state;
    assert.deepEqual(
      changed.decisions.map((d) => d.card),
      ["other", "auth"],
    );
    assert.equal(changed.decisions.find((d) => d.card === "auth")?.choice, "later");
    assert.deepEqual(Object.keys(changed.suggestions).sort(), ["other"]);
    assert.deepEqual(
      changed.items.map((i) => i.id),
      ["item-keep"],
    );
    assert.equal(changed.answers.who?.choice, "users");
    assert.equal(changed.answers.hold?.choice, "records");
    assert.equal(changed.answers.reach?.choice, "page");
    assert.deepEqual(changed.words, base.words);

    const withSeeded = {
      ...base,
      activeSheet: "system",
      items: [
        { id: "item-keep", sheet: "freehand-1", kind: "note", x: 0, y: 0 },
        { id: "ex-1", sheet: "freehand-1", kind: "note", x: 1, y: 1 },
      ],
    };
    const cleared = applyPick(withSeeded, "website", "human").state;
    assert.equal(cleared.activeSheet, "system");
    assert.equal(cleared.answers.who?.choice, "public");
    assert.equal(cleared.answers.hold?.choice, "nothing");
    assert.equal(cleared.answers.reach?.choice, "page");
    assert.deepEqual(cleared.words, {});
    assert.deepEqual(cleared.suggestions, {});
    assert.deepEqual(
      cleared.items.map((i) => i.id),
      ["item-keep"],
    );
  });

  it("handles applyUnpick from reviewing/asking and removes app and seeded items only", () => {
    let state = applyPick(emptySnapshot(), "webApp", "human").state;
    state = applyFlow(state, "REVIEW").state;
    state = applyAsk(
      applyAnswer(applyPick(emptySnapshot(), "webApp", "human").state, "hold", "records", "human").state,
      "auth",
    ).state;
    state = applyFlow(state, "REVIEW").state;
    state = {
      ...state,
      items: [
        { id: "item-app", sheet: "app", kind: "note", x: 0, y: 0 },
        { id: "ex-1", sheet: "freehand-1", kind: "note", x: 1, y: 1 },
        { id: "item-keep", sheet: "freehand-1", kind: "note", x: 2, y: 2 },
      ],
      decisions: [
        { card: "auth", choice: "email", by: "human", seq: 1 },
        { card: "other", choice: "keep", by: "human", seq: 2 },
      ],
    };
    const unpicked = applyUnpick(state).state;
    assert.equal(unpicked.flow, "composing");
    assert.equal(unpicked.assist, "idle");
    assert.equal(unpicked.type, undefined);
    assert.deepEqual(
      unpicked.items.map((i) => i.id),
      ["item-keep"],
    );
    assert.deepEqual(
      unpicked.decisions.map((d) => d.card),
      ["other"],
    );

    const unpickFromIdle = applyUnpick(applyPick(emptySnapshot(), "website", "human").state).state;
    assert.equal(unpickFromIdle.flow, "composing");
    assert.equal(unpickFromIdle.assist, "idle");

    const picked = applyPick(emptySnapshot(), "webApp", "human").state;
    const openAuth = {
      ...picked,
      decisions: picked.decisions.filter((decision) => decision.card !== "auth"),
    };
    const asking = applyAsk(openAuth, "auth").state;
    assert.notEqual(asking.assist, "idle");
    const unpickedAsking = applyUnpick(asking).state;
    assert.equal(unpickedAsking.assist, "idle");
  });

  it("validates applyAnswer and clears only 'words' answers when applyWords becomes blank", () => {
    const base = emptySnapshot();
    assert.ok(applyAnswer(base, "bogus", "users", "human").error);
    assert.ok(applyAnswer(base, "who", "bogus", "human").error);

    let state = applyWords(base, "who", "local crew").state;
    state = applyAnswer(state, "who", "words", "human").state;
    assert.equal(state.answers.who?.choice, "words");

    const stillText = applyWords(state, "who", "updated").state;
    assert.equal(stillText.answers.who?.choice, "words");

    const cleared = applyWords(stillText, "who", "   ").state;
    assert.equal(cleared.answers.who, undefined);

    const preset = applyAnswer(base, "who", "users", "human").state;
    const presetKept = applyWords(preset, "who", "   ").state;
    assert.equal(presetKept.answers.who?.choice, "users");
  });

  it("handles applyDecide, applyAsk, and applyConfirm across type, question, and gap cards", () => {
    const empty = emptySnapshot();
    assert.ok(applyDecide(empty, "missing", "email", "human").error);
    assert.ok(applyDecide(empty, "auth", "invalid", "human").error);
    assert.ok(applyAsk(empty, "missing").error);

    const suggested = applyDecide(empty, "auth", "email", "agent").state;
    assert.equal(suggested.suggestions.auth?.choice, "email");
    assert.equal(suggested.decisions.length, 0);

    const withOther = {
      ...suggested,
      decisions: [
        { card: "auth", choice: "later", by: "human", seq: 1 },
        { card: "other", choice: "stay", by: "human", seq: 2 },
      ],
    };
    const replaced = applyDecide(withOther, "auth", "email", "human").state;
    assert.deepEqual(
      replaced.decisions.map((d) => [d.card, d.choice]),
      [
        ["other", "stay"],
        ["auth", "email"],
      ],
    );

    const typeSuggested = applyPick(empty, "website", "agent").state;
    const typeConfirmed = applyConfirm(typeSuggested, "type").state;
    assert.equal(typeConfirmed.type, "website");

    const qSuggested = applyAnswer(typeConfirmed, "who", "team", "agent").state;
    const qConfirmed = applyConfirm(qSuggested, "who").state;
    assert.equal(qConfirmed.answers.who?.choice, "team");
    assert.equal(qConfirmed.predicted?.includes("who"), false);
    assert.equal(qConfirmed.predicted?.includes("hold"), true);
    assert.equal(qConfirmed.predicted?.includes("reach"), true);

    const gapConfirmed = applyConfirm(suggested, "auth").state;
    assert.equal(gapConfirmed.decisions[0]?.choice, "email");
  });

  it("replaces items per sheet, trims model name, names added sheets, and reports runPrompt exit codes", () => {
    let state = applyAddItem(emptySnapshot(), "app", { kind: "note", text: "a", at: { x: 0, y: 0 } }).state;
    state = applyAddItem(state, "system", { kind: "note", text: "s", at: { x: 1, y: 1 } }).state;
    state = applySetItems(state, "app", [{ id: "new-1", sheet: "app", kind: "note", x: 5, y: 5 }]).state;
    assert.deepEqual(state.items.map((i) => i.id).sort(), ["item-2", "new-1"]);

    assert.equal(applyModel(state, "   ").state.model, "unset");
    assert.equal(applyModel(state, "  model-x  ").state.model, "model-x");

    const firstSheet = applyAddSheet(state).state;
    assert.equal(firstSheet.freehand[0]?.title, "Freehand");
    let twoSheets = applyAddItem(firstSheet, "freehand-1", { kind: "note", text: "f1", at: { x: 2, y: 2 } }).state;
    twoSheets = applyAddSheet(twoSheets).state;
    assert.equal(twoSheets.freehand[1]?.title, "Freehand 2");
    twoSheets = applyAddItem(twoSheets, "freehand-2", { kind: "note", text: "f2", at: { x: 3, y: 3 } }).state;

    // Removing a fixed/unknown sheet is a no-op
    assert.equal(applyRemoveSheet(twoSheets, "app").state, twoSheets);

    // Removing an inactive freehand sheet preserves activeSheet and other sheets' items
    const removedFirst = applyRemoveSheet(twoSheets, "freehand-1").state;
    assert.equal(removedFirst.activeSheet, "freehand-2");
    assert.deepEqual(
      removedFirst.freehand.map((s) => s.id),
      ["freehand-2"],
    );
    assert.ok(!removedFirst.items.some((i) => i.sheet === "freehand-1"));
    assert.ok(removedFirst.items.some((i) => i.sheet === "freehand-2"));

    // Removing the active freehand sheet falls back to 'app'
    const removedSecond = applyRemoveSheet(removedFirst, "freehand-2").state;
    assert.equal(removedSecond.activeSheet, "app");
    assert.deepEqual(removedSecond.freehand, []);
    assert.ok(!removedSecond.items.some((i) => i.sheet === "freehand-2"));

    const openRes = runPrompt({ text: "idea", answers: [], decisions: [] });
    assert.equal(openRes.code, 2);
    const doneRes = runPrompt({
      text: "idea",
      pick: "website",
      answers: [
        ["who", "users"],
        ["hold", "nothing"],
        ["reach", "page"],
      ],
      decisions: [],
    });
    assert.equal(doneRes.code, 0);
  });

  it("keeps predicted authorship until the person accepts or edits a choice", () => {
    const picked = applyPick(emptySnapshot(), "webApp", "human").state;
    assert.equal(picked.answers.who?.by, "predicted");
    assert.equal(picked.decisions.find((decision) => decision.card === "auth")?.by, "predicted");
    assert.ok(picked.predicted?.includes("who"));
    assert.ok(picked.predicted?.includes("auth"));

    const held = applyDecide(picked, "auth", "later", "predicted").state;
    assert.equal(held.decisions.find((decision) => decision.card === "auth")?.by, "predicted");
    assert.ok(held.predicted?.includes("auth"));

    const accepted = acceptPredicted(held);
    assert.equal(accepted.answers.who?.by, "human");
    assert.equal(accepted.decisions.find((decision) => decision.card === "auth")?.by, "human");
    assert.equal(accepted.predicted, undefined);

    const mixed = {
      ...held,
      predicted: ["who"],
      decisions: held.decisions.map((decision) =>
        decision.card === "auth" ? { ...decision, by: "predicted" } : decision,
      ),
    };
    const keptAuth = acceptPredicted(mixed);
    assert.equal(keptAuth.answers.who?.by, "human");
    assert.equal(keptAuth.decisions.find((decision) => decision.card === "auth")?.by, "predicted");

    const edited = applyAnswer(picked, "who", "users", "human").state;
    assert.equal(edited.answers.who?.by, "human");
    assert.equal(edited.predicted?.includes("who"), false);

    const decided = applyDecide(picked, "auth", "email", "human").state;
    assert.equal(decided.decisions.find((decision) => decision.card === "auth")?.by, "human");
    assert.equal(decided.predicted?.includes("auth"), false);

    const again = applyPredicted(picked).state;
    assert.equal(again.answers.who?.by, "predicted");
  });
});
