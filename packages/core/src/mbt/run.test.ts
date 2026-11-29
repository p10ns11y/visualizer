import { describe, expect, it } from "vitest";
import { runModelBasedPaths } from "./run.js";

describe("model-based choreography", () => {
  it("names a legal edge that has no choreography", async () => {
    const report = await runModelBasedPaths(() => null);
    expect(report.ok).toBe(false);
    if (report.ok) return;
    expect(report.detail.startsWith("unnamed edge ")).toBe(true);
    expect(report.detail.split("|")).toHaveLength(3);
  });
});
