import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { applyPick, applyPrompt } from "../../packages/sdk/src/apply.ts";
import { DESKTOP_MIN_WIDTH, capabilitiesFor, resolveSurfaceProfile } from "../../packages/sdk/src/capabilities.ts";
import { emptySnapshot } from "../../packages/sdk/src/types.ts";
import { resolveTemplateIdea } from "../../apps/web/src/features/board/prompt-preserve.ts";

const root = resolve(import.meta.dirname, "../..");
const indexCss = readFileSync(resolve(root, "apps/web/src/index.css"), "utf8");
const showcaseJson = JSON.parse(readFileSync(resolve(root, "apps/web/src/features/board/data/showcase.json"), "utf8"));

function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe("PBT Surface 1 invariants", () => {
  it("INV-015 start screen CSS has no 759px or 640px height cliff hiding headings", () => {
    assert.equal(indexCss.includes("max-height: 759px"), false);
    assert.equal(indexCss.includes("max-height: 640px"), false);
    assert.equal(/\.studio-types\s+\.text-xs[\s\S]*?display:\s*none/.test(indexCss), false);
  });

  it("INV-016 FeatureFloats use @container width on .studio-start rather than viewport @media", () => {
    assert.equal(/@container\s*\(min-width:\s*1180px\)/.test(indexCss), true);
    assert.equal(/@media\s*\(min-width:\s*1240px\)[\s\S]*?\.feature-float-item/.test(indexCss), false);
    assert.equal(/@media\s*\(min-width:\s*1024px\)[\s\S]*?\.feature-float-item/.test(indexCss), false);
  });

  it("INV-017 GemDust specks stay in quiet outer margins and stop under reduced motion", () => {
    for (const [left, top] of showcaseJson.specks) {
      assert.equal(
        left <= 18 || left >= 82,
        true,
        `GemDust speck at left=${left}% intrudes into center headline column`,
      );
      assert.equal(top >= 4 && top <= 88, true, `GemDust speck at top=${top}% clips top/bottom edge`);
    }
    assert.equal(/@media\s*\(prefers-reduced-motion:\s*reduce\)/.test(indexCss), true);
  });

  it("INV-018 non-empty user prompts are preserved across random inputs when picking a template", () => {
    const next = rng(29);
    const words = ["helios", "microgrid", "studio", "ledger", "records", "dashboard", "solar", "battery"];
    for (let i = 0; i < 30; i += 1) {
      const len = 1 + Math.floor(next() * 5);
      const idea = Array.from({ length: len }, () => words[Math.floor(next() * words.length)]).join(" ");
      const drafted = applyPrompt(emptySnapshot(), idea).state;
      const type = next() > 0.5 ? "webApp" : "website";
      const picked = applyPick(drafted, type, "human").state;
      assert.equal(resolveTemplateIdea(picked.text, "Template fallback copy"), idea);
    }
  });

  it("INV-019 semantic tokens live in index.css for both light and dark themes", () => {
    assert.equal(indexCss.includes(":root {"), true);
    assert.equal(indexCss.includes(".dark {"), true);
    assert.equal(indexCss.includes("--primary:"), true);
    assert.equal(indexCss.includes("--background:"), true);
  });

  it("INV-020 capabilitiesFor selects desktop, tablet, or mobile from device role and viewport width", () => {
    const next = rng(43);
    for (let i = 0; i < 40; i += 1) {
      const width = Math.floor(next() * 1400) + 280;
      const mobileCaps = capabilitiesFor({ role: "mobile", width });
      assert.equal(mobileCaps.profile, "mobile");
      assert.equal(mobileCaps.canEnterWorkspace, false);
      assert.equal(mobileCaps.canStartNewSession, false);
      assert.equal(mobileCaps.showLatestSessionOnly, true);

      const tabletCaps = capabilitiesFor({ role: "tablet", width });
      const expectTablet = width < DESKTOP_MIN_WIDTH ? "mobile" : "tablet";
      assert.equal(tabletCaps.profile, expectTablet);
      assert.equal(tabletCaps.penFirstCanvas, expectTablet === "tablet");
      assert.equal(tabletCaps.canEnterWorkspace, expectTablet === "tablet");

      const deskCaps = capabilitiesFor({ role: "desktop", width });
      const expectDesk = width < DESKTOP_MIN_WIDTH ? "mobile" : "desktop";
      assert.equal(resolveSurfaceProfile({ role: "desktop", width }), expectDesk);
      assert.equal(deskCaps.profile, expectDesk);
      assert.equal(deskCaps.canEnterWorkspace, expectDesk === "desktop");
      assert.equal(deskCaps.showAgentTelemetry, expectDesk === "desktop");
    }
  });
});
