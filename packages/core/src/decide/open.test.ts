import { describe, expect, it } from "vitest";
import { emptyDesign, settleDecision } from "../ask/gaps.js";
import { answersOf, ownChoice } from "../ask/questions.js";
import { openDecisionList, openDecisionWarning } from "./open.js";

const webAppUsers = answersOf({ what: "webApp", who: "users", hold: "records", reach: "page" });

describe("openDecisionList", () => {
  it("lists required gap cards that are still open", () => {
    const open = openDecisionList({ answers: webAppUsers, design: emptyDesign });
    expect(open.map((item) => item.id)).toEqual(["dataSource", "auth", "hosting"]);
    expect(open.map((item) => item.label)).toEqual(["Data source", "Auth", "Hosting"]);
    expect(openDecisionWarning(open)).toBe("3 still open: Data source, Auth, Hosting \u00b7 Decide below");
  });

  it("drops a gap as soon as it is Decided", () => {
    const settled = settleDecision(emptyDesign, "hosting");
    expect(openDecisionList({ answers: webAppUsers, design: settled }).map((item) => item.id)).toEqual([
      "dataSource",
      "auth",
    ]);
    expect(openDecisionWarning(openDecisionList({ answers: webAppUsers, design: settled }))).toBe(
      "2 still open: Data source, Auth \u00b7 Decide below",
    );
  });

  it("free text on What opens no fleet-routing card", () => {
    const own = answersOf({ what: ownChoice });
    const open = openDecisionList({ answers: own, design: emptyDesign });
    expect(open).toEqual([]);
    expect(openDecisionWarning(open)).toBe("");
    const withGaps = openDecisionList({ answers: answersOf({ what: ownChoice, who: "users" }), design: emptyDesign });
    expect(withGaps.map((item) => item.id)).toEqual(["auth"]);
    expect(openDecisionWarning(withGaps)).toBe("1 still open: Auth \u00b7 Decide below");
    expect(withGaps.some((item) => item.id === "bot-design-owner")).toBe(false);
  });

  it("returns an empty warning when nothing is open", () => {
    expect(openDecisionList({ answers: {}, design: emptyDesign })).toEqual([]);
    expect(openDecisionWarning([])).toBe("");
    const design = settleDecision(emptyDesign, "hosting");
    const open = openDecisionList({ answers: answersOf({ what: "website" }), design });
    expect(open).toEqual([]);
  });
});
