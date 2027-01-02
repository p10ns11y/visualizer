import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyPick, applyPrompt } from "../../packages/sdk/src/apply.ts";
import { capabilitiesFor } from "../../packages/sdk/src/capabilities.ts";
import { orderedTypes } from "../../packages/sdk/src/catalog.ts";
import { startPhase } from "../../packages/sdk/src/phase.ts";
import { emptySnapshot } from "../../packages/sdk/src/types.ts";
import { resolveTemplateIdea } from "../../apps/web/src/features/board/prompt-preserve.ts";

describe("BDD Surface 1 start screen (empty -> drafting -> pick)", () => {
  it("Given an empty start screen When a person types an idea Then phase becomes drafting and types rank without auto-picking", () => {
    const empty = emptySnapshot();
    assert.equal(startPhase(empty), "empty");

    const drafted = applyPrompt(empty, "Helios microgrid energy dashboard web app").state;
    assert.equal(startPhase(drafted), "drafting");
    assert.equal(drafted.type, undefined);
    assert.equal(orderedTypes(drafted.text)[0], "webApp");
  });

  it("Given a drafted idea When the person picks a runnable template Then the typed prompt is preserved", () => {
    const idea = "Helios microgrid energy dashboard for campus solar and battery dispatch";
    const drafted = applyPrompt(emptySnapshot(), idea).state;
    const picked = applyPick(drafted, "webApp", "human").state;
    const resolved = resolveTemplateIdea(picked.text, "Tool is a web app someone uses.");
    const finalState = applyPrompt(picked, resolved).state;

    assert.equal(startPhase(finalState), "refining");
    assert.equal(finalState.type, "webApp");
    assert.equal(finalState.text, idea);
  });

  it("Given an empty start screen When the person picks a template directly Then the template default idea is used", () => {
    const templateIdea = "Studio page is a website someone opens.";
    const picked = applyPick(emptySnapshot(), "website", "human").state;
    const resolved = resolveTemplateIdea(picked.text, templateIdea);
    const finalState = applyPrompt(picked, resolved).state;

    assert.equal(startPhase(finalState), "refining");
    assert.equal(finalState.text, templateIdea);
  });

  it("Given a mobile viewport When resolving surface capabilities Then workspace entry is disabled while desktop enables it", () => {
    const mobile = capabilitiesFor({ role: "mobile", width: 390 });
    assert.equal(mobile.profile, "mobile");
    assert.equal(mobile.canEnterWorkspace, false);
    assert.equal(mobile.showTemplates, false);

    const desktop = capabilitiesFor({ role: "desktop", width: 1280 });
    assert.equal(desktop.profile, "desktop");
    assert.equal(desktop.canEnterWorkspace, true);
    assert.equal(desktop.showTemplates, true);
  });
});
