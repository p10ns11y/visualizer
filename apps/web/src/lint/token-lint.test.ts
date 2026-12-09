import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { checkCss, checkTree, checkTs, formatFinding } from "./token-lint.js";

const rules = (css: string) => checkCss("fixture.css", css).map((f) => f.rule);

describe("token lint", () => {
  it("passes on the real tree", () => {
    expect(checkTree(resolve(process.cwd(), "../..")).map(formatFinding)).toEqual([]);
  });

  it("citrine-behind-type: fails a citrine mid background, by name, alias and hex", () => {
    expect(rules(".a { background: var(--gem-citrine); }")).toContain("citrine-behind-type");
    expect(rules(".a { background-color: #8F7A18; }")).toContain("citrine-behind-type");
    expect(rules(".a { background: light-dark(#8F7A18, #BCA753); }")).toContain("citrine-behind-type");
    expect(rules(".a { color: var(--gem-citrine); }")).toContain("citrine-behind-type");
  });

  it("citrine-behind-type: allows citrine mid on a border or outline", () => {
    expect(rules(".a { border: 1px solid var(--gem-citrine); }")).toEqual([]);
    expect(rules(".a { outline-color: var(--gem-citrine); }")).toEqual([]);
  });

  it("mid-as-text-or-fill: fails a gem mid as text or fill", () => {
    expect(rules(".log-actor { color: var(--gem-garnet); }")).toEqual(["mid-as-text-or-fill"]);
    expect(rules(".x { background: var(--stage-building-mid); }")).toEqual(["mid-as-text-or-fill"]);
    expect(rules(".x { color: var(--actor-agent-mid); }")).toEqual(["mid-as-text-or-fill"]);
  });

  it("mid-as-text-or-fill: allows a mid on a sprite, a border, and a light wash behind ink", () => {
    expect(rules('[data-stage-mark="asking"] { color: var(--stage-asking-mid); }')).toEqual([]);
    expect(rules(".gap-pip { background: var(--moment-open-decision-mid); }")).toEqual([]);
    expect(rules(".x { border-color: var(--gem-ruby); }")).toEqual([]);
    expect(rules(".x { color: var(--ink); background: var(--gem-citrine-light); }")).toEqual([]);
  });

  it("mid-laundering: fails a mid hidden in a custom property with a neutral name", () => {
    expect(rules(".x { --label-colour: var(--gem-ruby); }")).toEqual(["mid-laundering"]);
    expect(rules(".x { --log-garnet-pip: var(--gem-garnet); }")).toEqual([]);
  });

  it("glow-as-text-or-fill: fails a glow used as text, allows a glow outline", () => {
    expect(rules(".x { color: var(--gem-sapphire-glow); }")).toEqual(["glow-as-text-or-fill"]);
    expect(rules("@keyframes k { 40% { outline-color: var(--moment-first-answer-glow); } }")).toEqual([]);
  });

  it("reads rules inside @media", () => {
    expect(rules("@media (min-width: 1px) { .x { color: var(--gem-ruby); } }")).toEqual(["mid-as-text-or-fill"]);
  });

  it("checks TS style objects", () => {
    expect(checkTs("a.tsx", '<p style={{ color: gems.ruby.mid }} />').map((f) => f.rule)).toContain("mid-as-text-or-fill");
    expect(checkTs("a.tsx", '<span data-gem-chip style={{ fill: gems.citrine.mid }} />').map((f) => f.rule)).toEqual([]);
  });
});
