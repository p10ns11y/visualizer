import {
  CATALOG,
  COMPONENT_NAMES,
  DEVICE_ROLES,
  MIN_TARGET_PX,
  spokenLabel,
  supports,
  validateSurface,
  variantFor,
} from "./surfaces";

const approval = {
  type: "A2UI_SURFACE",
  surfaceId: "approval-1",
  rootId: "card",
  nodes: [
    { id: "card", component: "Card", props: { child: "ask" } },
    { id: "ask", component: "Approval", props: { requestId: "r1", kind: "edit", title: "Edit src/app.ts" } },
  ],
};

describe("surface catalog for every device role", () => {
  it.each(COMPONENT_NAMES)("%s declares roles, and interactive parts meet the touch target", (name) => {
    const meta = CATALOG[name];
    expect(meta.roles.length).toBeGreaterThan(0);
    expect(meta.roles.every((role) => DEVICE_ROLES.includes(role))).toBe(true);
    if (meta.interactive) {
      expect(meta.minTargetPx).toBeGreaterThanOrEqual(MIN_TARGET_PX);
      expect(meta.roles).toContain("voice");
    }
  });

  it("gives every node of a real surface a spoken label when it acts", () => {
    const result = validateSurface(approval);
    if (!result.ok) throw new Error(result.detail);
    const ask = result.surface.nodes.find((node) => node.id === "ask");
    if (!ask) throw new Error("missing node");
    expect(spokenLabel(ask)).toBe("The agent asks to edit: Edit src/app.ts. Say yes to allow or no to decline.");
    expect(supports(ask, "mobile")).toBe(true);
  });

  it("gives mobile the compact variant and every other role the full one", () => {
    expect(DEVICE_ROLES.map(variantFor)).toEqual(DEVICE_ROLES.map((role) => (role === "mobile" ? "compact" : "full")));
  });
});

describe("validateSurface", () => {
  it("rejects a malformed envelope", () => {
    expect(validateSurface({ type: "A2UI_SURFACE" })).toMatchObject({ ok: false, code: "INVALID_ENVELOPE" });
  });
  it("rejects a component outside the catalog", () => {
    const raw = { ...approval, nodes: [{ id: "card", component: "Iframe", props: {} }] };
    expect(validateSurface(raw)).toMatchObject({ ok: false, code: "UNKNOWN_NAME" });
  });
  it("rejects props that do not match", () => {
    const raw = {
      ...approval,
      nodes: [{ id: "card", component: "Diff", props: { path: "a", added: -1, removed: 0 } }],
    };
    expect(validateSurface(raw)).toMatchObject({ ok: false, code: "INVALID_PROPS" });
  });
  it("rejects a surface without its root", () => {
    expect(validateSurface({ ...approval, rootId: "nope" })).toMatchObject({ ok: false, code: "MISSING_ROOT" });
  });

  it("accepts a workflow, a plain diff, and an affected region", () => {
    const result = validateSurface({
      type: "A2UI_SURFACE",
      surfaceId: "run",
      rootId: "graph",
      nodes: [
        { id: "graph", component: "Graph", props: { children: ["plan"] } },
        {
          id: "plan",
          component: "Step",
          props: { label: "Planning", status: "running", role: "visual", target: "Gemini 4 Neon" },
        },
        { id: "diff", component: "PlainDiff", props: { path: "decisions/handoff.md", before: "a", after: "b" } },
        { id: "area", component: "Region", props: { label: "Work", x: 0, y: 0, w: 100, h: 50, changed: true } },
      ],
    });
    expect(result.ok).toBe(true);
  });
});
