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
const indexCss = readFileSync(resolve(root, "apps/web/src/index.css"), "utf8");
const switchSrc = readFileSync(resolve(root, "apps/web/src/components/ui/switch.tsx"), "utf8");
const primitivesSrc = readFileSync(resolve(root, "apps/web/src/ui/primitives.tsx"), "utf8");
const overlaysSrc = readFileSync(resolve(root, "apps/web/src/ui/overlays.tsx"), "utf8");

function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function parseHexColor(hex) {
  const clean = hex.replace("#", "");
  return [
    Number.parseInt(clean.slice(0, 2), 16) / 255,
    Number.parseInt(clean.slice(2, 4), 16) / 255,
    Number.parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

function relativeLuminance(hex) {
  const [r, g, b] = parseHexColor(hex).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractToken(css, scope, token) {
  const start = css.indexOf(scope);
  assert.notEqual(start, -1, `missing scope ${scope}`);
  const end = css.indexOf("}", start);
  const block = css.slice(start, end);
  const match = block.match(new RegExp(`${token}:\\s*(#[0-9a-fA-F]{6})`));
  assert.ok(match, `missing token ${token} in ${scope}`);
  return match[1];
}

describe("PBT CSS cascade architecture and primitive invariants", () => {
  it("INV-045 index.css layers every style rule, forbids @ui-sdk/core/web.css, and rejects random unlayered CSS mutations", () => {
    assert.deepEqual(checkCssCascade(indexCss), []);
    assert.equal(indexCss.includes("@ui-sdk/core/web.css"), false);
    assert.equal(indexCss.includes('@import "@ui-sdk/core/layer.css";'), true);

    const next = rng(45);
    const selectors = [".panel", ":root", 'button[role="switch"]', "[data-slot='foo']", "#app", "main > div"];
    const props = ["color: red;", "min-height: 28px;", "margin-inline-start: auto;", "padding: 4px;"];
    for (let i = 0; i < 30; i += 1) {
      const sel = selectors[Math.floor(next() * selectors.length)];
      const prop = props[Math.floor(next() * props.length)];
      const unlayered = `@import "@ui-sdk/core/layer.css";\n${sel} { ${prop} }\n`;
      const hits = checkCssCascade(unlayered);
      assert.equal(
        hits.some((v) => v.rule === "no-unlayered-css"),
        true,
        `failed to reject unlayered rule: ${sel}`,
      );

      const layered = `@import "@ui-sdk/core/layer.css";\n@layer components { ${sel} { ${prop} } }\n`;
      assert.deepEqual(checkCssCascade(layered), []);
    }
  });

  it("INV-046 styled @ui-sdk/react/* primitives stay inside components/ui/, and random raw controls or hex literals are always rejected", () => {
    assert.deepEqual(checkRepo(root), []);
    assert.equal(primitivesSrc.includes("@ui-sdk/react/"), false);
    assert.equal(overlaysSrc.includes("@ui-sdk/react/alert-dialog"), false);
    assert.equal(overlaysSrc.includes("@ui-sdk/react/toast"), false);

    const next = rng(46);
    const visualEntries = ["switch", "radio", "segmented-control", "dialog", "alert-dialog", "toast", "button", "tabs"];
    const scopes = [
      "apps/web/src/features/board/Sample.tsx",
      "apps/web/src/surfaces/desktop/Sample.tsx",
      "apps/web/src/shell/Sample.tsx",
      "apps/web/src/flows/Sample.tsx",
      "apps/web/src/App.tsx",
    ];
    const tags = ["button", "input", "select", "textarea", "dialog"];
    const hexChars = "0123456789abcdef";

    for (let i = 0; i < 30; i += 1) {
      const entry = visualEntries[Math.floor(next() * visualEntries.length)];
      const file = scopes[Math.floor(next() * scopes.length)];
      const tag = tags[Math.floor(next() * tags.length)];
      const hex = `#${Array.from({ length: 6 }, () => hexChars[Math.floor(next() * 16)]).join("")}`;

      assert.equal(
        checkUiSdkImports(file, `import { Root } from "@ui-sdk/react/${entry}";`).some(
          (v) => v.rule === "no-direct-ui-sdk-visual",
        ),
        true,
      );
      assert.equal(
        checkRawHtmlControls(file, `export const C = () => <${tag} />;`).some((v) => v.rule === "no-raw-html-controls"),
        true,
      );
      assert.equal(
        checkHexColors(file, `export const color = "${hex}";`).some((v) => v.rule === "no-raw-hex"),
        true,
      );
    }
  });

  it("INV-047 Switch thumb geometry stays strictly inside track bounds in both states and maintains >= 3:1 contrast in light and dark themes", () => {
    // Verify Switch in components/ui/switch.tsx uses exact non-overflowing track/thumb geometry
    assert.match(switchSrc, /\bh-7\b/);
    assert.match(switchSrc, /\bw-12\b/);
    assert.match(switchSrc, /\bborder\b/);
    assert.match(switchSrc, /\bp-0\.5\b/);
    assert.match(switchSrc, /\bsize-5\b/);
    assert.match(switchSrc, /\bdata-checked:translate-x-5\.5\b/);
    assert.equal(switchSrc.includes("margin-inline-start"), false);

    // Exact CSS border-box pixel geometry across arbitrary track origins:
    // Track: 48x28 px, 1px border, 2px padding => content-box starts at (+3, +3), inner size 42x22 px.
    // Thumb: 20x20 px, vertically centered (+4..+24), translate-x 0 (unchecked) or +22 (checked).
    const next = rng(47);
    const trackW = 48;
    const trackH = 28;
    const border = 1;
    const pad = 2;
    const thumbSize = 20;
    const checkedShift = 22;

    for (let i = 0; i < 40; i += 1) {
      const trackX = Math.floor(next() * 1200);
      const trackY = Math.floor(next() * 800);
      for (const checked of [false, true]) {
        const thumbX = trackX + border + pad + (checked ? checkedShift : 0);
        const thumbY = trackY + (trackH - thumbSize) / 2;
        assert.ok(thumbX >= trackX + border, "thumb left stays inside track border");
        assert.ok(thumbX + thumbSize <= trackX + trackW - border, "thumb right stays inside track border");
        assert.ok(thumbY >= trackY + border, "thumb top stays inside track border");
        assert.ok(thumbY + thumbSize <= trackY + trackH - border, "thumb bottom stays inside track border");
      }
    }

    // Verify light and dark WCAG UI contrast (>= 3:1) for both unchecked and checked states
    const lightMuted = extractToken(indexCss, ":root {", "--muted");
    const lightMutedFg = extractToken(indexCss, ":root {", "--muted-foreground");
    const lightPrimary = extractToken(indexCss, ":root {", "--primary");
    const lightPrimaryFg = extractToken(indexCss, ":root {", "--primary-foreground");

    const darkMuted = extractToken(indexCss, ".dark {", "--muted");
    const darkMutedFg = extractToken(indexCss, ".dark {", "--muted-foreground");
    const darkPrimary = extractToken(indexCss, ".dark {", "--primary");
    const darkPrimaryFg = extractToken(indexCss, ".dark {", "--primary-foreground");

    assert.ok(contrastRatio(lightMutedFg, lightMuted) >= 3, "light unchecked switch thumb contrast >= 3:1");
    assert.ok(contrastRatio(lightPrimaryFg, lightPrimary) >= 3, "light checked switch thumb contrast >= 3:1");
    assert.ok(contrastRatio(darkMutedFg, darkMuted) >= 3, "dark unchecked switch thumb contrast >= 3:1");
    assert.ok(contrastRatio(darkPrimaryFg, darkPrimary) >= 3, "dark checked switch thumb contrast >= 3:1");
  });
});
