import { emptySnapshot, STAGE_IDS } from "@p10ns11y/sdk";
import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import { STAGE_COMPONENT_NAMES } from "./catalog";
import {
  STAGE_SLOT_COMPONENTS,
  StageSpecStore,
  admitStageSpec,
  defaultStageSpec,
  renderStageHtml,
  renderStageSlot,
  stageStateOf,
} from "./render";

const hostile = fc.constantFrom(
  "<script>alert(1)</script>",
  '"><img src=x onerror=alert(1)>',
  "javascript:alert(1)",
  "</section><script>",
  "{{constructor.constructor('x')()}}",
  "\u0000",
  "<style>body{display:none}</style>",
);
const text = fc.oneof(fc.string({ maxLength: 60 }), hostile);
const anyType = fc.oneof(
  fc.constantFrom(...STAGE_COMPONENT_NAMES),
  fc.constantFrom("script", "iframe", "Dialog", "__proto__", "a", "Button"),
);
const anyProps = fc.dictionary(
  fc.constantFrom(
    "title",
    "description",
    "label",
    "value",
    "variant",
    "tone",
    "className",
    "style",
    "href",
    "onClick",
    "dangerouslySetInnerHTML",
    "__proto__",
  ),
  fc.oneof(
    text,
    fc.integer(),
    fc.constant(null),
    fc.record({ $state: fc.constantFrom("/board/items", "/board/type", "/nope") }),
    fc.record({ __html: text }),
  ),
);
const element = fc.record(
  {
    type: anyType,
    props: anyProps,
    children: fc.array(fc.constantFrom("a", "b", "c", "d"), { maxLength: 3 }),
    on: fc.record({ press: fc.record({ action: fc.constantFrom("submit", "navigate") }) }),
    visible: fc.record({ $state: fc.constant("/board/items") }),
  },
  { requiredKeys: ["type", "props", "children"] },
);
const spec = fc.record({
  root: fc.constantFrom("a", "b", "missing"),
  elements: fc.dictionary(fc.constantFrom("a", "b", "c", "d"), element, { minKeys: 1, maxKeys: 4 }),
});
const stage = fc.constantFrom(...STAGE_IDS);

function typesOf(value: { root: string; elements: Record<string, { type: string }> }): string[] {
  return Object.values(value.elements).map((el) => el.type);
}

describe("catalog-only specs", () => {
  it("every admitted spec uses only catalog types, has a Card root, and renders markup with no script or handlers", () => {
    fc.assert(
      fc.property(stage, spec, (s, candidate) => {
        const component = STAGE_SLOT_COMPONENTS[s][0] ?? "review";
        const admitted = admitStageSpec({ stage: s, component, spec: candidate });
        if (!admitted.ok || !admitted.spec) return;
        for (const type of typesOf(admitted.spec as never)) expect(STAGE_COMPONENT_NAMES).toContain(type);
        expect(admitted.spec.elements[admitted.spec.root]?.type).toBe("Card");
        const html = renderStageHtml(admitted.spec, stageStateOf(emptySnapshot(), s));
        expect(html).not.toMatch(/<script|<style|<iframe|<img|\son[a-z]+=|javascript:|href=|src=|style=/i);
      }),
      { numRuns: 400 },
    );
  });

  it("refuses client features, unknown types, extra props and the wrong slot", () => {
    const base = defaultStageSpec("composing", "review");
    const cases: [string, unknown][] = [
      [
        "event binding",
        { ...base, elements: { ...base.elements, card: { ...base.elements.card, on: { press: { action: "x" } } } } },
      ],
      ["unknown type", { root: "card", elements: { card: { type: "Dialog", props: {}, children: [] } } }],
      [
        "raw html prop",
        {
          root: "card",
          elements: {
            card: {
              type: "Card",
              props: { title: "x", description: null, dangerouslySetInnerHTML: { __html: "<b>" } },
              children: [],
            },
          },
        },
      ],
      [
        "non-Card root",
        { root: "b", elements: { b: { type: "Badge", props: { label: "x", variant: "default" }, children: [] } } },
      ],
      [
        "state binding",
        {
          root: "card",
          elements: {
            card: { type: "Card", props: { title: { $bindState: "/board/type" }, description: null }, children: [] },
          },
        },
      ],
    ];
    for (const [name, candidate] of cases) {
      const admitted = admitStageSpec({ stage: "composing", component: "review", spec: candidate });
      expect(admitted.ok, name).toBe(false);
    }
    expect(admitStageSpec({ stage: "composing", component: "handoff", spec: base }).ok).toBe(false);
    expect(admitStageSpec({ stage: "composing", component: "review", spec: base, extra: 1 }).ok).toBe(false);
  });

  it("escapes hostile text inside admitted props", () => {
    const admitted = admitStageSpec({
      stage: "reviewing",
      component: "review",
      spec: {
        root: "card",
        elements: {
          card: {
            type: "Card",
            props: { title: "<script>alert(1)</script>", description: '"><img onerror=x>' },
            children: [],
          },
        },
      },
    });
    expect(admitted.ok).toBe(true);
    if (!admitted.ok || !admitted.spec) return;
    const html = renderStageHtml(admitted.spec, stageStateOf(emptySnapshot(), "reviewing"));
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
  });

  it("caps nodes so one spec cannot cost unbounded render time", () => {
    const elements: Record<string, unknown> = {
      card: { type: "Card", props: { title: "x", description: null }, children: [] as string[] },
    };
    for (let i = 0; i < 60; i++) {
      elements[`s${i}`] = { type: "Separator", props: {}, children: [] };
      (elements.card as { children: string[] }).children.push(`s${i}`);
    }
    expect(admitStageSpec({ stage: "composing", component: "review", spec: { root: "card", elements } }).ok).toBe(
      false,
    );
  });
});

describe("stage slot store", () => {
  it("renders the default spec for every stage slot with one reveal step per Card child", () => {
    const store = new StageSpecStore();
    for (const s of STAGE_IDS) {
      for (const component of STAGE_SLOT_COMPONENTS[s]) {
        const result = renderStageSlot(store, emptySnapshot(), s, component);
        if ("error" in result) throw new Error(result.error);
        expect(result.source).toBe("default");
        const steps = result.html.match(/data-step="/g)?.length ?? 0;
        expect(steps).toBe((defaultStageSpec(s, component).elements.card?.children ?? []).length);
      }
    }
  });

  it("an admitted agent spec replaces the default, bumps the version, and null restores it", () => {
    const store = new StageSpecStore();
    const seen: number[] = [];
    store.subscribe((v) => seen.push(v));
    const spec = {
      root: "card",
      elements: { card: { type: "Card", props: { title: "From the agent", description: null }, children: [] } },
    };
    const admitted = admitStageSpec({ stage: "reviewing", component: "review", spec });
    if (!admitted.ok) throw new Error(admitted.issues.join());
    store.set(admitted.stage, admitted.component, admitted.spec);
    const result = renderStageSlot(store, emptySnapshot(), "reviewing", "review");
    expect("error" in result ? "" : result.html).toContain("From the agent");
    store.set("reviewing", "review", null);
    expect(store.get("reviewing", "review").source).toBe("default");
    expect(seen).toEqual([1, 2]);
  });
});
