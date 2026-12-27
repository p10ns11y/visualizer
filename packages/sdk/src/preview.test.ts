import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import {
  PREVIEW_TIERS,
  PREVIEW_TIER_LABEL,
  PreviewSourceSchema,
  previewFrameTitle,
  previewSourceAddress,
  previewSourceKey,
  selectPreviewSource,
  type TierFacts,
} from "./preview";

describe("selectPreviewSource (IC-02, IC-10)", () => {
  it("picks reachable repo target over draft, example, and remote", () => {
    const picked = selectPreviewSource({
      repoTarget: { url: "http://127.0.0.1:5173", reachable: true, label: "Dev server" },
      draftId: "draft-1",
      examplePath: "/runner/examples/kiln",
      remoteOptIn: true,
      nodePresent: false,
      offline: false,
    });
    expect(picked).toEqual({ tier: "repo", url: "http://127.0.0.1:5173", label: "Dev server" });
  });

  it("falls through unreachable repo target to draft, then example, then remote, then undefined", () => {
    expect(
      selectPreviewSource({
        repoTarget: { url: "http://127.0.0.1:5173", reachable: false },
        draftId: "draft-9",
        draftPath: "/drafts/draft-9/home",
        examplePath: "/runner/examples/kiln",
        remoteOptIn: true,
        nodePresent: false,
        offline: false,
      }),
    ).toEqual({ tier: "draft", draftId: "draft-9", path: "/drafts/draft-9/home" });

    expect(
      selectPreviewSource({
        repoTarget: { url: "http://127.0.0.1:5173", reachable: false },
        examplePath: "/runner/examples/month",
        remoteOptIn: true,
        nodePresent: false,
        offline: false,
      }),
    ).toEqual({ tier: "example", path: "/runner/examples/month" });

    expect(
      selectPreviewSource({
        remoteOptIn: true,
        nodePresent: false,
        offline: false,
      }),
    ).toEqual({ tier: "remote", url: "remote://preview" });

    expect(
      selectPreviewSource({
        remoteOptIn: false,
        nodePresent: false,
        offline: false,
      }),
    ).toBeUndefined();
  });

  it("formats addresses, keys, and titles for all six preview tiers", () => {
    expect(PREVIEW_TIERS).toEqual(["example", "repo", "draft", "import", "remote", "still"]);
    expect(PREVIEW_TIER_LABEL).toEqual({
      example: "Example",
      repo: "Local app",
      draft: "Draft",
      import: "Imported",
      remote: "Remote",
      still: "Still",
    });

    const source = { tier: "example" as const, path: "/runner/examples/kiln" };
    expect(PreviewSourceSchema.parse(source)).toEqual(source);
    expect(previewSourceAddress(source)).toBe("/runner/examples/kiln");
    expect(previewSourceKey(source)).toBe("example:/runner/examples/kiln");
    expect(previewFrameTitle(source)).toBe("Preview: Example, /runner/examples/kiln");
    expect(previewFrameTitle(source, "/runner/examples/kiln#shop")).toBe(
      "Preview: Example, /runner/examples/kiln#shop",
    );
  });

  it("proves IC-10 and deterministic tier ordering across generated TierFacts", () => {
    const maybeString = fc.option(
      fc.oneof(fc.constant(""), fc.constant("   "), fc.string({ minLength: 1, maxLength: 32 })),
      {
        nil: undefined,
      },
    );
    const factsArb: fc.Arbitrary<TierFacts> = fc.record({
      repoTarget: fc.option(
        fc.record({
          url: fc.oneof(
            fc.constant(""),
            fc.constant("  "),
            fc.constant("http://127.0.0.1:5173"),
            fc.constant("http://localhost:3000"),
          ),
          reachable: fc.boolean(),
        }),
        { nil: undefined },
      ),
      draftId: maybeString,
      examplePath: maybeString,
      remoteOptIn: fc.boolean(),
      nodePresent: fc.boolean(),
      offline: fc.boolean(),
      remoteUrl: maybeString,
    });

    fc.assert(
      fc.property(factsArb, (facts) => {
        const first = selectPreviewSource(facts);
        const second = selectPreviewSource(facts);
        expect(second).toEqual(first);

        const repoOk = Boolean(facts.repoTarget?.reachable && facts.repoTarget.url.trim().length > 0);
        const draftOk = Boolean(facts.draftId && facts.draftId.trim().length > 0);
        const exampleOk = Boolean(facts.examplePath && facts.examplePath.trim().length > 0);
        const remoteAllowed = facts.remoteOptIn && !facts.nodePresent && !facts.offline;

        if (repoOk) return first?.tier === "repo";
        if (draftOk) return first?.tier === "draft";
        if (exampleOk) return first?.tier === "example";
        if (remoteAllowed) return first?.tier === "remote";
        return first === undefined;
      }),
      { numRuns: 300 },
    );
  });

  it("never picks remote when local target is reachable, Node is present, consent is missing, or offline", () => {
    const urlArb = fc.constantFrom("http://127.0.0.1:5173", "http://localhost:4317");
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        urlArb,
        (localReachable, nodePresent, remoteOptIn, offline, url) => {
          fc.pre(localReachable || nodePresent || !remoteOptIn || offline);
          const picked = selectPreviewSource({
            repoTarget: { url, reachable: localReachable },
            remoteOptIn,
            nodePresent,
            offline,
          });
          return picked?.tier !== "remote";
        },
      ),
      { numRuns: 200 },
    );
  });
});
