import { answersOf } from "../ask/questions.js";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { settleDecision, emptyDesign } from "../ask/gaps.js";
import { emptyTools } from "../tools/presets.js";
import {
  buildFixtureTwice,
  fixtureDir,
  loadFixture,
  readGoldenJson,
  readGoldenSha,
} from "./fixtures.js";
import { handoffExtensions, handoffJson, hashedBodyFrom, wrapEnvelope } from "./export.js";
import { backAndReenterThenExport, reloadThenExport, undoThenExport } from "./paths.js";
import { walkHandoffJson } from "./walk.js";

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function expectIndependent(id: string) {
  const fixture = loadFixture(`${id}.json`);
  const { once, twice } = buildFixtureTwice(fixture);
  expect(once).toBe(twice);
  expect(walkHandoffJson(once)).toEqual([]);
  expect(sha256(once)).toBe(readGoldenSha(id));
  expect(once).toBe(readGoldenJson(id));
}

describe("handoff determinism", () => {
  it("builds the core-path fixture twice independently and matches the golden sha", () => {
    expectIndependent("core-path");
  });

  it("builds the hard-problem fixture twice independently and matches the golden sha", () => {
    expectIndependent("hard-problem");
  });

  it("excludes the export envelope from the hashed body", () => {
    const body = loadFixture("core-path.json");
    const { once } = buildFixtureTwice(body);
    const parsed = JSON.parse(once);
    const first = hashedBodyFrom(wrapEnvelope(parsed, { exportedAt: "2026-12-07T00:00:00.000Z" }));
    const second = hashedBodyFrom(wrapEnvelope(parsed, { exportedAt: "2026-12-07T12:34:56.789Z" }));
    expect(first).toBe(once);
    expect(second).toBe(once);
    expect(walkHandoffJson(first)).toEqual([]);
  });

  it("the direct, back-and-reenter, reload, and undo paths match", async () => {
    const fixture = loadFixture("core-path.json");
    const { once } = buildFixtureTwice(fixture);
    expect(backAndReenterThenExport(fixture)).toBe(once);
    expect(await reloadThenExport(fixture)).toBe(once);
    expect(undoThenExport(fixture)).toBe(once);
  });

  it("text fixtures normalize to the same bytes", () => {
    if (!handoffExtensions.words) {
      expect(handoffExtensions.words, "pending: text fixtures run when HandoffSchema covers words text").toBe(false);
      return;
    }
    const file = JSON.parse(readFileSync(`${fixtureDir}/text.json`, "utf8")) as {
      pairs: { id: string; left: Parameters<typeof buildFixtureTwice>[0]; right: Parameters<typeof buildFixtureTwice>[0] }[];
    };
    for (const pair of file.pairs) {
      const left = buildFixtureTwice(pair.left);
      const right = buildFixtureTwice(pair.right);
      expect(left.once, pair.id).toBe(left.twice);
      expect(right.once, pair.id).toBe(right.twice);
      expect(left.once, pair.id).toBe(right.once);
      expect(walkHandoffJson(left.once)).toEqual([]);
    }
  });

  it("order fixtures match after sorting by card and dropping seq and by", () => {
    if (!handoffExtensions.decisions) {
      expect(handoffExtensions.decisions, "pending: order fixtures run when HandoffSchema covers {card, choice, note}").toBe(
        false,
      );
      return;
    }
    const file = JSON.parse(readFileSync(`${fixtureDir}/order.json`, "utf8")) as {
      pairs: { id: string; left: Parameters<typeof buildFixtureTwice>[0]; right: Parameters<typeof buildFixtureTwice>[0] }[];
    };
    for (const pair of file.pairs) {
      const left = buildFixtureTwice(pair.left);
      const right = buildFixtureTwice(pair.right);
      expect(left.once, pair.id).toBe(left.twice);
      expect(right.once, pair.id).toBe(right.twice);
      expect(left.once, pair.id).toBe(right.once);
      expect(walkHandoffJson(left.once)).toEqual([]);
      expect(left.once).not.toMatch(/"seq"|"by"/);
    }
  });
});

describe("handoff export canonicalization", () => {
  it("sorts settled decision ids and page ids", () => {
    let design = emptyDesign;
    design = settleDecision(design, "hosting");
    design = settleDecision(design, "dataSource");
    const json = handoffJson({
      answers: answersOf({ what: "website" }),
      design: {
        ...design,
        pages: [
          { id: "website-1", title: "Read" },
          { id: "website-0", title: "Home" },
        ],
      },
      tools: emptyTools,
    });
    const body = JSON.parse(json);
    expect(body.design.settled).toEqual(["dataSource", "hosting"]);
    expect(body.design.pages.map((page: { id: string }) => page.id)).toEqual(["website-0", "website-1"]);
  });
});
