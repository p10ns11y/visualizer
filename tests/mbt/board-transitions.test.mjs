import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyFlow, applyPick } from "../../packages/sdk/src/apply.ts";
import { sendBoard } from "../../packages/sdk/src/machine.ts";
import { emptySnapshot } from "../../packages/sdk/src/types.ts";

function pickedBoard() {
  return applyPick(emptySnapshot(), "website", "human").state;
}

describe("MBT board transitions", () => {
  it("INV-001 empty snapshot starts composing and idle", () => {
    const board = emptySnapshot();
    assert.equal(board.flow, "composing");
    assert.equal(board.assist, "idle");
    assert.equal(board.type, undefined);
  });

  it("TR-001 SET_TYPE with a pick stays composing", () => {
    const next = sendBoard(emptySnapshot(), { type: "SET_TYPE", typePicked: true });
    assert.equal(next.state.flow, "composing");
  });

  it("TR-002 TR-003 INV-002 REVIEW needs a type", () => {
    const bare = applyFlow(emptySnapshot(), "REVIEW").state;
    assert.equal(bare.flow, "composing");
    const reviewing = applyFlow(pickedBoard(), "REVIEW").state;
    assert.equal(reviewing.flow, "reviewing");
  });

  it("TR-004 EDIT returns reviewing to composing", () => {
    const reviewing = applyFlow(pickedBoard(), "REVIEW").state;
    assert.equal(applyFlow(reviewing, "EDIT").state.flow, "composing");
  });

  it("TR-005 INV-003 HANDOFF only from reviewing", () => {
    assert.equal(applyFlow(pickedBoard(), "HANDOFF").state.flow, "composing");
    const reviewing = applyFlow(pickedBoard(), "REVIEW").state;
    assert.equal(applyFlow(reviewing, "HANDOFF").state.flow, "handedOff");
  });

  it("TR-006 EDIT returns handedOff to composing", () => {
    const reviewing = applyFlow(pickedBoard(), "REVIEW").state;
    const handed = applyFlow(reviewing, "HANDOFF").state;
    assert.equal(applyFlow(handed, "EDIT").state.flow, "composing");
  });

  it("TR-007 INV-004 RESET only from handedOff and keeps answers", () => {
    const picked = pickedBoard();
    assert.equal(applyFlow(picked, "RESET").state.flow, "composing");
    const reviewing = applyFlow(picked, "REVIEW").state;
    const handed = applyFlow(reviewing, "HANDOFF").state;
    const reset = applyFlow(handed, "RESET").state;
    assert.equal(reset.flow, "composing");
    assert.deepEqual(reset.answers, handed.answers);
  });

  it("INV-005 SET_TYPE cannot clear a type while reviewing", () => {
    const reviewing = applyFlow(pickedBoard(), "REVIEW").state;
    const cleared = sendBoard(reviewing, { type: "SET_TYPE", typePicked: false });
    assert.equal(cleared.taken, false);
    assert.equal(cleared.state.flow, "reviewing");
  });

  it("TR-008 TR-009 TR-010 INV-013 assist walk asking", () => {
    const asked = sendBoard(emptySnapshot(), { type: "ASK_HELP" });
    assert.equal(asked.state.assist, "asking");
    const options = sendBoard(asked.state, { type: "OPTIONS" });
    assert.equal(options.state.assist, "options");
    const dismissed = sendBoard(asked.state, { type: "DISMISS" });
    assert.equal(dismissed.state.assist, "idle");
  });

  it("TR-011 TR-012 TR-013 options return to idle", () => {
    const asked = sendBoard(emptySnapshot(), { type: "ASK_HELP" });
    const options = sendBoard(asked.state, { type: "OPTIONS" });
    assert.equal(sendBoard(options.state, { type: "DECIDE" }).state.assist, "idle");
    const again = sendBoard(sendBoard(emptySnapshot(), { type: "ASK_HELP" }).state, { type: "OPTIONS" });
    assert.equal(sendBoard(again.state, { type: "ADD_TO_CANVAS" }).state.assist, "idle");
    const third = sendBoard(sendBoard(emptySnapshot(), { type: "ASK_HELP" }).state, { type: "OPTIONS" });
    assert.equal(sendBoard(third.state, { type: "DISMISS" }).state.assist, "idle");
  });
});
