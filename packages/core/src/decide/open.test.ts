import { describe, expect, it } from "vitest";
import { emptyDesign, settleDecision } from "../ask/gaps.js";
import { answersOf, ownChoice } from "../ask/questions.js";
import { emptyDecisions, decide } from "./records.js";
import { openDecisionList, openDecisionWarning } from "./open.js";

const webAppUsers = answersOf({ what: "webApp", who: "users", hold: "records", reach: "page" });

describe("openDecisionList", () => {
  it("lists required gap cards that are still open", () => {
    const open = openDecisionList({ answers: webAppUsers, decisions: emptyDecisions, design: emptyDesign });
    expect(open.map((item) => item.id)).toEqual(["dataSource", "auth", "hosting"]);
    expect(open.map((item) => item.label)).toEqual(["Data source", "Auth", "Hosting"]);
    expect(openDecisionWarning(open)).toBe("3 still open: Data source, Auth, Hosting \u00b7 Decide below");
  });

  it("drops a gap as soon as it is Decided, with or without a pick", () => {
    const settled = settleDecision(emptyDesign, "hosting");
    const ids = (decisions: typeof emptyDecisions) =>
      openDecisionList({ answers: webAppUsers, decisions, design: settled }).map((item) => item.id);
    expect(ids(emptyDecisions)).toEqual(["dataSource", "auth"]);
    expect(ids(decide(emptyDecisions, "hosting", "static-host", "agent"))).toEqual(["dataSource", "auth"]);
    expect(ids(decide(emptyDecisions, "hosting", "static-host"))).toEqual(["dataSource", "auth"]);
    expect(openDecisionWarning(openDecisionList({ answers: webAppUsers, decisions: emptyDecisions, design: settled }))).toBe(
      "2 still open: Data source, Auth \u00b7 Decide below",
    );
  });

  it("names the first three and counts the rest", () => {
    const own = answersOf({ what: ownChoice });
    const open = openDecisionList({ answers: own, decisions: emptyDecisions, design: emptyDesign });
    expect(openDecisionWarning(open)).toBe(
      "7 still open: Bot design owner, Build ask path, Company audit record writer and 4 routing \u00b7 Decide below",
    );
    const withGaps = openDecisionList({ answers: answersOf({ what: ownChoice, who: "users" }), decisions: emptyDecisions, design: emptyDesign });
    expect(openDecisionWarning(withGaps).startsWith(`${withGaps.length} still open: `)).toBe(true);
    expect(openDecisionWarning(withGaps)).toContain("routing \u00b7 Decide below");
  });

  it("counts visible routing cards only when What is in my words, and skips a confirmed one", () => {
    const own = answersOf({ what: ownChoice });
    const open = openDecisionList({ answers: own, decisions: emptyDecisions, design: emptyDesign });
    expect(open.map((item) => item.id)).toEqual([
      "bot-design-owner",
      "build-ask-path",
      "company-audit-record-writer",
      "creative-room-lead",
      "cross-domain-poster",
      "plsi-outbound-approval",
      "x-topic-tracking",
    ]);
    expect(open[0]?.label).toBe("Bot design owner");
    const confirmed = decide(emptyDecisions, "bot-design-owner", "dr-eggbot-v2");
    expect(openDecisionList({ answers: own, decisions: confirmed, design: emptyDesign }).map((item) => item.id)).not.toContain(
      "bot-design-owner",
    );
    expect(
      openDecisionList({ answers: webAppUsers, decisions: emptyDecisions, design: emptyDesign }).some((item) =>
        item.id.startsWith("bot-"),
      ),
    ).toBe(false);
  });

  it("returns an empty warning when nothing is open", () => {
    expect(openDecisionList({ answers: {}, decisions: emptyDecisions, design: emptyDesign })).toEqual([]);
    expect(openDecisionWarning([])).toBe("");
    const design = settleDecision(emptyDesign, "hosting");
    const decisions = decide(emptyDecisions, "hosting", "static-host");
    const open = openDecisionList({ answers: answersOf({ what: "website" }), decisions, design });
    expect(open).toEqual([]);
  });
});
