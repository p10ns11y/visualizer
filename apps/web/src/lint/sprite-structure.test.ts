import { describe, expect, it } from "vitest";
import * as lint from "./token-lint.js";
import { checkCss, checkTs } from "./token-lint.js";

const shapes = ["svg", "g", "path", "circle", "rect", "ellipse", "line", "polygon", "polyline", "use"];
const others = ["p", "span", "div", "button", "a", "li", "label", "input", "text", "tspan", "title", "defs", "mask", "clipPath", "linearGradient", "symbol", "foreignObject"];
const marks = [
  { attr: "data-sprite", marked: true },
  { attr: 'data-sprite=""', marked: true },
  { attr: 'data-sprite="true"', marked: true },
  { attr: "data-sprite={true}", marked: true },
  { attr: 'data-sprite="false"', marked: false },
  { attr: "data-sprite={false}", marked: false },
  { attr: 'data-sprite={"false"}', marked: false },
  { attr: "data-sprite={0}", marked: false },
  { attr: "data-sprite={undefined}", marked: false },
  { attr: "data-sprite={null}", marked: false },
  { attr: "", marked: false },
  { attr: "data-sprite-sheet", marked: false },
  { attr: "data-gem-chip", marked: false },
];
const paint = [
  'fill="var(--gem-ruby)"',
  'stroke="var(--gem-ruby)"',
  "fill={gems.ruby.mid}",
  'style={{ color: "var(--gem-ruby)" }}',
  'style={{ fill: "var(--gem-ruby)" }}',
];
const rulesOf = (source: string) => checkTs("a.tsx", source).map((f) => f.rule);
const flagged = (source: string) => rulesOf(source).includes("mid-as-text-or-fill");

describe("sprite exemption in TS and TSX", () => {
  it("exempts exactly a truthy data-sprite on an svg shape, for every element, mark and paint", () => {
    for (const tag of [...shapes, ...others]) {
      for (const { attr, marked } of marks) {
        for (const p of paint) {
          const source = `<${tag} ${attr} ${p} />`;
          const exempt = marked && shapes.includes(tag);
          expect(flagged(source), source).toBe(!exempt);
        }
      }
    }
  });

  it("does not exempt a non-svg element carrying data-sprite", () => {
    expect(flagged('<p data-sprite style={{ color: "var(--gem-ruby)" }}>x</p>')).toBe(true);
    expect(flagged('<button data-sprite style={{ background: "var(--gem-ruby)" }}>x</button>')).toBe(true);
  });

  it("does not count data-sprite false as marked", () => {
    expect(flagged('<svg data-sprite="false"><path fill="var(--gem-ruby)" /></svg>')).toBe(true);
    expect(flagged("<svg data-sprite={false}><path fill=\"var(--gem-ruby)\" /></svg>")).toBe(true);
  });

  it("exempts a shape inside a marked svg or group, but not a non-shape inside it", () => {
    for (const inner of shapes.slice(1)) expect(flagged(`<svg data-sprite><g><${inner} fill="var(--gem-ruby)" /></g></svg>`), inner).toBe(false);
    for (const inner of others) expect(flagged(`<svg data-sprite><${inner} style={{ color: "var(--gem-ruby)" }}>x</${inner}></svg>`), inner).toBe(true);
  });

  const leaks = [
    'const a = "<svg data-sprite>";',
    "const a = '<svg data-sprite>';",
    "const a = `<svg data-sprite>`;",
    "const a = `<g data-sprite><svg data-sprite>${x}`;",
    'const a = "<svg data-sprite viewBox=\\"0 0 1 1\\">";',
    "// <svg data-sprite>",
    "/* <svg data-sprite> */",
  ];
  const later = '<svg><path fill="var(--gem-ruby)" /></svg>';

  it("does not let an unclosed marked svg in an earlier string or template exempt a later svg", () => {
    for (const leak of leaks) expect(flagged(`${leak}\nconst b = ${later};`), leak).toBe(true);
    for (const leak of leaks) expect(flagged(`const b = ${later};\n${leak}`), leak).toBe(true);
  });

  it("never turns a violation into a pass when junk is put before or after it", () => {
    const junk = [...leaks, "<svg data-sprite>", "<g data-sprite>", "</svg>", "</g></svg>", "const q = `${a}<svg data-sprite>${b}`;", "<svg data-sprite>x</svg>"];
    for (const j of junk) {
      for (const p of paint) {
        const violation = `<svg>${`<path ${p} />`}</svg>`;
        for (const source of [`${j}\n${violation}`, `${violation}\n${j}`, `${j}${violation}${j}`]) {
          expect(flagged(source), source).toBe(true);
        }
      }
    }
  });

  it("keeps a marked shape exempt when closed markup precedes it", () => {
    expect(flagged('<svg data-sprite></svg><svg data-sprite><path fill="var(--gem-ruby)" /></svg>')).toBe(false);
    expect(flagged('const a = "<svg>x</svg>";\n<svg data-sprite><path fill="var(--gem-ruby)" /></svg>')).toBe(false);
  });

  it("exempts nothing that carries another rule", () => {
    expect(rulesOf('<svg data-sprite><path fill="#2A6840" /></svg>')).toContain("raw-colour");
  });
});

describe("sprite exemption in CSS", () => {
  const rules = (css: string) => checkCss("a.css", css).map((f) => f.rule);
  const subjects = [...shapes, ...others];

  it("exempts a [data-sprite] selector only when its subject is an svg shape", () => {
    for (const tag of subjects) {
      const exempt = shapes.includes(tag);
      for (const selector of [`${tag}[data-sprite]`, `[data-sprite] ${tag}`, `[data-sprite] > ${tag}:hover`]) {
        for (const decl of ["color: var(--gem-ruby)", "background: var(--gem-ruby)", "fill: var(--gem-ruby)", "stroke: var(--gem-ruby)"]) {
          expect(rules(`${selector} { ${decl}; }`).includes("mid-as-text-or-fill"), `${selector} { ${decl} }`).toBe(!exempt);
        }
      }
    }
  });

  it("does not exempt a bare [data-sprite], a class subject, or a false mark", () => {
    expect(rules("[data-sprite] { color: var(--gem-ruby); }")).toContain("mid-as-text-or-fill");
    expect(rules("[data-sprite] .label { color: var(--gem-ruby); }")).toContain("mid-as-text-or-fill");
    expect(rules('svg[data-sprite="false"] { fill: var(--gem-ruby); }')).toContain("mid-as-text-or-fill");
    expect(rules('svg[data-sprite="true"] { fill: var(--gem-ruby); }')).toEqual([]);
  });

  it("does not exempt a selector list when one member is not a shape", () => {
    expect(rules("svg[data-sprite], button[data-sprite] { background: var(--gem-ruby); }")).toContain("mid-as-text-or-fill");
  });

  it("does not export the sprite scanner", () => {
    expect("isSpriteAt" in lint).toBe(false);
  });
});

describe("invariants of the sprite exemption", () => {
  const sources = shapes.concat(others).flatMap((tag) => marks.flatMap(({ attr }) => paint.map((p) => `<${tag} ${attr} ${p} />`)));
  const count = (source: string, rule: string) => checkTs("a.tsx", source).filter((f) => f.rule === rule).length;

  it("removing the marker never removes a finding", () => {
    for (const source of sources) {
      const bare = source.replace(/ data-sprite[^ ]*/, "");
      expect(count(bare, "mid-as-text-or-fill"), source).toBeGreaterThanOrEqual(count(source, "mid-as-text-or-fill"));
    }
  });

  it("a source without the marker text is never exempt", () => {
    for (const source of sources) {
      if (!source.includes("data-sprite")) expect(flagged(source), source).toBe(true);
    }
  });

  it("does not read the marker out of another attribute's value", () => {
    for (const other of ['aria-label="a data-sprite b"', "title='x data-sprite'", 'className={`a data-sprite`}', "data-note={\"data-sprite\"}"]) {
      expect(flagged(`<svg ${other}><path fill="var(--gem-ruby)" /></svg>`), other).toBe(true);
    }
  });

  it("does not let a closing tag in another literal close a leaked opening tag", () => {
    expect(flagged('const a = "<svg data-sprite>";\nconst b = <svg><path fill="var(--gem-ruby)" /></svg>;\nconst c = "</svg>";')).toBe(true);
    expect(flagged('const a = `<g data-sprite>`;\nconst b = <g><path fill="var(--gem-ruby)" /></g>;\nconst c = `</g>`;')).toBe(true);
  });

  it("scans text inside a line comment, which can only over-report", () => {
    expect(flagged('// style={{ color: "var(--gem-ruby)" }}\nconst a = 1;')).toBe(true);
  });
});
