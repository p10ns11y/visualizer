import { emptySnapshot } from "@p10ns11y/sdk";
import { WORKED_EXAMPLES } from "./catalog";
import { elyxScreenForBoard, exampleKeyForBoard, examplePreviewPath, workedExampleForBoard } from "./exampleBind";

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
});
