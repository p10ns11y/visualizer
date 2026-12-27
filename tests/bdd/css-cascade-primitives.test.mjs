import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import {
  checkCssCascade,
  checkHexColors,
  checkRawHtmlControls,
  checkRepo,
  checkUiSdkImports,
} from "../../scripts/check-css-and-primitives.mjs";

const root = resolve(import.meta.dirname, "../..");

describe("BDD CSS cascade architecture and blind-copy-safe shadcn primitives", () => {
  it("Given the repository stylesheet When checked by the UI architecture guard Then layer.css stays, web.css is absent, and zero unlayered rules exist", () => {
    const css = readFileSync(resolve(root, "apps/web/src/index.css"), "utf8");
    const violations = checkCssCascade(css);
    assert.deepEqual(violations, []);
  });

  it("Given a contributor re-introduces @ui-sdk/core/web.css or unlayered CSS When the guard runs Then both fail with remediation guidance", () => {
    const badCss = [
      '@import "@ui-sdk/core/layer.css";',
      '@import "tailwindcss";',
      '@import "@ui-sdk/core/web.css" layer(components);',
      'button[role="switch"] { min-height: 28px; }',
    ].join("\n");
    const violations = checkCssCascade(badCss);
    const rules = new Set(violations.map((v) => v.rule));
    assert.equal(rules.has("no-ui-sdk-web-css"), true);
    assert.equal(rules.has("no-unlayered-css"), true);
    assert.equal(
      violations.every((v) => v.message.includes("@layer") || v.message.includes("components/ui")),
      true,
    );
  });

  it("Given feature code blindly copies a hand-styled @ui-sdk/react primitive or raw HTML button When checked Then the guard rejects it and points to @/ui", () => {
    const badFeature = [
      'import { Switch, SwitchThumb } from "@ui-sdk/react/switch";',
      'export const Bad = () => <button className="bg-card"><Switch><SwitchThumb /></Switch></button>;',
    ].join("\n");
    const importHits = checkUiSdkImports("apps/web/src/features/runner/Bad.tsx", badFeature);
    const controlHits = checkRawHtmlControls("apps/web/src/features/runner/Bad.tsx", badFeature);
    assert.equal(importHits.length, 1);
    assert.equal(importHits[0].rule, "no-direct-ui-sdk-visual");
    assert.match(importHits[0].message, /@\/ui/);
    assert.equal(controlHits.length, 1);
    assert.equal(controlHits[0].rule, "no-raw-html-controls");
    assert.match(controlHits[0].message, /@\/ui/);
  });

  it("Given feature code introduces an ad-hoc hex color When checked Then the guard rejects it and points to semantic tokens", () => {
    const badHex = 'export const Pill = () => <span style={{ color: "#123456" }}>Hi</span>;';
    const hits = checkHexColors("apps/web/src/features/board/Pill.tsx", badHex);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].rule, "no-raw-hex");
    assert.match(hits[0].message, /index\.css/);
  });

  it("Given the whole workspace When checkRepo runs Then zero architecture violations are reported", () => {
    const violations = checkRepo(root);
    assert.deepEqual(violations, []);
  });
});
