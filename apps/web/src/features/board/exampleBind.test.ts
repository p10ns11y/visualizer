import { emptySnapshot, restoreSession } from "@p10ns11y/sdk";
import fc from "fast-check";
import { WORKED_EXAMPLES } from "./catalog";
import {
  elyxScreenForBoard,
  exampleKeyForBoard,
  examplePreviewPath,
  keepChosenElyxFile,
  withExampleKey,
  workedExampleForBoard,
} from "./exampleBind";

const files = [
  "design/screens/landing.elyx",
  "design/screens/monthbook.elyx",
  "design/screens/deskline.elyx",
  "design/tokens/colors.elyx",
];

describe("example bind", () => {
  it("binds Kiln and Monthbook to different screens and previews", () => {
    const kiln = WORKED_EXAMPLES.find((example) => example.key === "kiln");
    const month = WORKED_EXAMPLES.find((example) => example.key === "month");
    expect(kiln && month).toBeTruthy();
    if (!kiln || !month) throw new Error("worked examples missing");
    const kilnBoard = { ...emptySnapshot(), type: kiln.type, text: kiln.idea };
    const monthBoard = { ...emptySnapshot(), type: month.type, text: month.idea };
    expect(exampleKeyForBoard(kilnBoard)).toBe("kiln");
    expect(exampleKeyForBoard(monthBoard)).toBe("month");
    expect(elyxScreenForBoard(files, kilnBoard)).toBe("design/screens/landing.elyx");
    expect(elyxScreenForBoard(files, monthBoard)).toBe("design/screens/monthbook.elyx");
    expect(examplePreviewPath(kilnBoard)).toBe("/runner/examples/kiln");
    expect(examplePreviewPath(monthBoard)).toBe("/runner/examples/month");
    expect(workedExampleForBoard(monthBoard)?.name).toBe("Monthbook");
  });

  it("does not fall back to the first Elyx file for an unmatched worked example screen list", () => {
    const month = WORKED_EXAMPLES.find((example) => example.key === "month");
    if (!month) throw new Error("Monthbook example missing");
    expect(elyxScreenForBoard(["design/screens/landing.elyx"], { type: month.type, text: month.idea })).toBe("");
  });

  it("keeps Design and Preview bound after the prompt text changes", () => {
    const kiln = WORKED_EXAMPLES.find((example) => example.key === "kiln");
    if (!kiln) throw new Error("Kiln example missing");
    const edited = { ...emptySnapshot(), type: kiln.type, text: "Kiln studio, edited.", exampleKey: "kiln" };
    expect(exampleKeyForBoard(edited)).toBe("kiln");
    expect(examplePreviewPath(edited)).toBe("/runner/examples/kiln");
    expect(elyxScreenForBoard(files, edited)).toBe("design/screens/landing.elyx");
    expect(withExampleKey({ ...emptySnapshot(), type: kiln.type, text: kiln.idea }).exampleKey).toBe("kiln");
  });

  it("keeps a chosen Elyx file after the board prompt changes", () => {
    const kiln = WORKED_EXAMPLES.find((example) => example.key === "kiln");
    if (!kiln) throw new Error("Kiln example missing");
    const edited = { ...emptySnapshot(), type: kiln.type, text: "Kiln studio, edited.", exampleKey: "kiln" };
    expect(keepChosenElyxFile("design/screens/monthbook.elyx", files, edited)).toBe("design/screens/monthbook.elyx");
    expect(keepChosenElyxFile("design/screens/missing.elyx", files, edited)).toBe("design/screens/landing.elyx");
  });

  it("keeps a valid example key and rejects leading dots or dot-segments", () => {
    const kiln = { ...emptySnapshot(), type: "website" as const, text: "Kiln", exampleKey: "kiln" };
    expect(restoreSession(kiln)?.exampleKey).toBe("kiln");
    expect(restoreSession({ ...kiln, exampleKey: ".hidden" })).toBeUndefined();
    expect(restoreSession({ ...kiln, exampleKey: ".." })).toBeUndefined();
    expect(restoreSession({ ...kiln, exampleKey: "kiln..co" })).toBeUndefined();
  });

  it("H7 leaves unkeyed custom prompts unbound from worked-example screens", () => {
    const custom = {
      ...emptySnapshot(),
      type: "webApp" as const,
      text: "a neighborhood bakery that takes weekend cake orders",
    };
    expect(exampleKeyForBoard(custom)).toBeUndefined();
    expect(elyxScreenForBoard(files, custom)).toBe("");
    expect(elyxScreenForBoard(files, custom)).not.toMatch(/landing/);
  });

  it("H7 never binds a worked-example screen for any unkeyed custom prompt", () => {
    const ideas = new Set(WORKED_EXAMPLES.map((example) => example.idea.replace(/\s+/g, " ").trim()));
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 80 }), (text) => {
        const idea = text.replace(/\s+/g, " ").trim();
        fc.pre(idea.length > 0 && !ideas.has(idea));
        const board = { ...emptySnapshot(), type: "webApp" as const, text: idea };
        expect(exampleKeyForBoard(board)).toBeUndefined();
        expect(elyxScreenForBoard(files, board)).toBe("");
      }),
    );
  });
});
