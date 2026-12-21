import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyPick, applyPrompt } from "../../packages/sdk/src/apply.ts";
import { startPhase } from "../../packages/sdk/src/phase.ts";
import { emptySnapshot } from "../../packages/sdk/src/types.ts";
import { resolveTemplateIdea } from "../../apps/web/src/features/board/prompt-preserve.ts";

describe("blind TDD Surface 1 prompt edges", () => {
  it("treats whitespace-only prompt as empty and falls back to template idea", () => {
    const blank = applyPrompt(emptySnapshot(), "   \n\t  ").state;
    assert.equal(startPhase(blank), "empty");
    assert.equal(resolveTemplateIdea(blank.text, "Default template idea"), "Default template idea");
  });

  it("enforces the 4,000-character prompt boundary and preserves it on template pick", () => {
    const exact = "a".repeat(4000);
    const over = `${exact}overflow-tail`;
    const drafted = applyPrompt(emptySnapshot(), over).state;
    assert.equal(drafted.text.length, 4000);
    assert.equal(drafted.text, exact);

    const picked = applyPick(drafted, "webApp", "human").state;
    const resolved = resolveTemplateIdea(picked.text, "Tool is a web app someone uses.");
    assert.equal(resolved, exact);
  });

  it("preserves user prompt across template switches", () => {
    const idea = "Campus microgrid control room";
    const drafted = applyPrompt(emptySnapshot(), idea).state;
    const first = applyPick(drafted, "website", "human").state;
    const second = applyPick(first, "webApp", "human").state;
    assert.equal(second.text, idea);
    assert.equal(resolveTemplateIdea(second.text, "Tool is a web app someone uses."), idea);
  });
});
