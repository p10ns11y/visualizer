import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyFlow, applyPick, applyPrompt } from "../../packages/sdk/src/apply.ts";
import { startPhase } from "../../packages/sdk/src/phase.ts";
import { emptySnapshot } from "../../packages/sdk/src/types.ts";

describe("BDD board flow", () => {
  it("Given an empty board When nobody has typed Then the phase is empty", () => {
    const board = emptySnapshot();
    assert.equal(startPhase(board), "empty");
    assert.equal(board.flow, "composing");
    assert.equal(board.assist, "idle");
  });

  it("Given typed words When no type is picked Then the phase is drafting", () => {
    const drafted = applyPrompt(emptySnapshot(), "A studio page for a kiln").state;
    assert.equal(startPhase(drafted), "drafting");
    assert.equal(drafted.type, undefined);
  });

  it("Given a picked type When the person reviews Then the board enters reviewing", () => {
    const picked = applyPick(emptySnapshot(), "website", "human").state;
    assert.equal(startPhase(picked), "refining");
    const reviewing = applyFlow(picked, "REVIEW").state;
    assert.equal(reviewing.flow, "reviewing");
  });

  it("Given a reviewing board When the person hands off Then the flow is handedOff", () => {
    const picked = applyPick(emptySnapshot(), "website", "human").state;
    const reviewing = applyFlow(picked, "REVIEW").state;
    const handed = applyFlow(reviewing, "HANDOFF").state;
    assert.equal(handed.flow, "handedOff");
  });

  it("Given a handed-off board When the person resets Then composing returns and answers stay", () => {
    const picked = applyPick(emptySnapshot(), "website", "human").state;
    const reviewing = applyFlow(picked, "REVIEW").state;
    const handed = applyFlow(reviewing, "HANDOFF").state;
    const reset = applyFlow(handed, "RESET").state;
    assert.equal(reset.flow, "composing");
    assert.deepEqual(reset.answers, handed.answers);
  });

  it("Given an empty board When review is asked Then the flow stays composing", () => {
    const refused = applyFlow(emptySnapshot(), "REVIEW").state;
    assert.equal(refused.flow, "composing");
  });
});
