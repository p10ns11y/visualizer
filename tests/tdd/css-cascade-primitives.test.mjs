import assert from "node:assert/strict";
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

describe("TDD CSS cascade and primitive guard edge cases", () => {
  it("rule (a): rejects @ui-sdk/core/web.css with or without layer() and ignores comments mentioning web.css", () => {
    const commentedOnly = [
      "/* @ui-sdk/core/web.css must never be imported here */",
      '@import "@ui-sdk/core/layer.css";',
      '@import "tailwindcss";',
    ].join("\n");
    assert.deepEqual(checkCssCascade(commentedOnly), []);

    const bareImport = '@import "@ui-sdk/core/layer.css";\n@import "@ui-sdk/core/web.css";\n';
    assert.equal(
      checkCssCascade(bareImport).some((v) => v.rule === "no-ui-sdk-web-css"),
      true,
    );

    const missingLayer = '@import "tailwindcss";\n@layer base { :root { --x: 1; } }\n';
    assert.equal(
      checkCssCascade(missingLayer).some((v) => v.rule === "require-ui-sdk-layer-css"),
      true,
    );
  });

  it("rule (b): allows @theme, @custom-variant, @font-face, @keyframes, and @layer blocks, and rejects top-level rules and unlayered @media/@container", () => {
    const valid = [
      '@import "@ui-sdk/core/layer.css";',
      '@import "tailwindcss";',
      "@font-face { font-family: Test; src: url(test.woff2); }",
      "@custom-variant dark (&:is(.dark *));",
      "@theme inline { --color-x: var(--x); }",
      "@keyframes spin { to { transform: rotate(360deg); } }",
      "@layer base { :root { --x: 1; } @media (prefers-reduced-motion: reduce) { * { transition-duration: 0s !important; } } }",
      "@layer components { .card { display: grid; } @container (min-width: 1180px) { .card { display: flex; } } }",
    ].join("\n");
    assert.deepEqual(checkCssCascade(valid), []);

    const unlayeredSelector = '@import "@ui-sdk/core/layer.css";\n.rogue { color: red; }\n';
    assert.equal(
      checkCssCascade(unlayeredSelector).some((v) => v.rule === "no-unlayered-css"),
      true,
    );

    const unlayeredMedia =
      '@import "@ui-sdk/core/layer.css";\n@media (max-width: 639px) { .rogue { display: none; } }\n';
    assert.equal(
      checkCssCascade(unlayeredMedia).some((v) => v.rule === "no-unlayered-css"),
      true,
    );

    const unlayeredContainer =
      '@import "@ui-sdk/core/layer.css";\n@container (min-width: 1180px) { .rogue { display: block; } }\n';
    assert.equal(
      checkCssCascade(unlayeredContainer).some((v) => v.rule === "no-unlayered-css"),
      true,
    );
  });

  it("rule (c): blocks visual @ui-sdk/react/* and @radix-ui/* outside components/ui/ while allowing headless runtime APIs in ui/index.ts and ui/overlays.tsx", () => {
    const allowedIndex = [
      'export { definePrimitive } from "@ui-sdk/core";',
      'export { createAgent, registerTools, type ObservedChange } from "@ui-sdk/react/agent";',
      'export { createHistory } from "@ui-sdk/react/history";',
      'export { overlays } from "@ui-sdk/react/overlays";',
      'export { createDialogController } from "@ui-sdk/react/dialog";',
      'export type { ConfirmOptions } from "@ui-sdk/react/alert-dialog";',
    ].join("\n");
    assert.deepEqual(checkUiSdkImports("apps/web/src/ui/index.ts", allowedIndex), []);

    const visualInIndex = 'export { Switch, SwitchThumb } from "@ui-sdk/react/switch";\n';
    assert.equal(
      checkUiSdkImports("apps/web/src/ui/index.ts", visualInIndex).some((v) => v.rule === "no-direct-ui-sdk-visual"),
      true,
    );

    const visualInPrimitives = 'import { Radio, RadioGroup } from "@ui-sdk/react/radio";\n';
    assert.equal(
      checkUiSdkImports("apps/web/src/ui/primitives.tsx", visualInPrimitives).some(
        (v) => v.rule === "no-direct-ui-sdk-visual",
      ),
      true,
    );

    const radixAnywhere = 'import * as Dialog from "@radix-ui/react-dialog";\n';
    assert.equal(
      checkUiSdkImports("apps/web/src/components/ui/dialog.tsx", radixAnywhere).some((v) => v.rule === "no-radix-ui"),
      true,
    );

    const directComponentsUiInFeature = 'import { Switch } from "@/components/ui/switch";\n';
    assert.equal(
      checkUiSdkImports("apps/web/src/features/runner/RunnerPanel.tsx", directComponentsUiInFeature).some(
        (v) => v.rule === "use-ui-barrel",
      ),
      true,
    );

    const visualAllowedInComponentsUi = 'import * as SwitchPrimitive from "@ui-sdk/react/switch";\n';
    assert.deepEqual(checkUiSdkImports("apps/web/src/components/ui/switch.tsx", visualAllowedInComponentsUi), []);
  });

  it("rule (d): rejects every raw HTML form/dialog control across features/surfaces/shell/flows/ui/App.tsx except hidden FileInput", () => {
    for (const tag of ["button", "input", "select", "textarea", "dialog"]) {
      const code = `export const X = () => <${tag} aria-label="x" />;`;
      const hits = checkRawHtmlControls("apps/web/src/features/board/X.tsx", code);
      assert.equal(hits.length, 1, `expected violation for <${tag}>`);
      assert.equal(hits[0].rule, "no-raw-html-controls");
    }

    const allowedHiddenFile = 'export const FileInput = () => <input type="file" hidden accept="image/*" />;';
    assert.deepEqual(checkRawHtmlControls("apps/web/src/ui/primitives.tsx", allowedHiddenFile), []);

    const visibleFileInPrimitives = 'export const BadFile = () => <input type="file" accept="image/*" />;';
    assert.equal(checkRawHtmlControls("apps/web/src/ui/primitives.tsx", visibleFileInPrimitives).length, 1);

    const hiddenFileInFeature = 'export const BadFeatureFile = () => <input type="file" hidden />;';
    assert.equal(checkRawHtmlControls("apps/web/src/features/board/Upload.tsx", hiddenFileInFeature).length, 1);
  });

  it("rule (e): rejects 3/4/6/8-digit hex literals in non-test source files and ignores valid tokens or issue numbers", () => {
    for (const hex of ["#fff", "#abcd", "#1f1b16", "#1f1b1680"]) {
      const hits = checkHexColors("apps/web/src/shell/Theme.tsx", `const c = "${hex}";`);
      assert.equal(hits.length, 1, `expected hex violation for ${hex}`);
      assert.equal(hits[0].rule, "no-raw-hex");
    }

    const safe = 'const note = "Issue #19 uses bg-card and var(--primary)";';
    assert.deepEqual(checkHexColors("apps/web/src/features/board/Note.tsx", safe), []);
    assert.deepEqual(checkHexColors("apps/web/src/features/board/Note.test.tsx", 'const c = "#ff0000";'), []);
  });

  it("passes cleanly on the real repository", () => {
    assert.deepEqual(checkRepo(root), []);
  });
});
