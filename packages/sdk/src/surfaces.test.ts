import {
  CATALOG,
  COMPONENT_NAMES,
  DEVICE_ROLES,
  MIN_TARGET_PX,
  applyDataModelUpdate,
  applyDataModelUpdateToSurface,
  applySurfacePatch,
  isBinding,
  readDataPath,
  removeDataPath,
  resolveActionContext,
  resolveBoolean,
  resolveString,
  spokenLabel,
  supports,
  boundPathsOf,
  draftSurface,
  mountSurface,
  surfaceTraceOf,
  validateDataModelUpdate,
  validateSurface,
  validateSurfacePatch,
  variantFor,
  writeDataPath,
} from "./surfaces";
import { admitAgentProposal, pendingAgentProposal } from "./proposals";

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

  it("validates Field, Select, Switch, Tabs, Row, Grid schemas and dataModel", () => {
    const result = validateSurface({
      type: "A2UI_SURFACE",
      surfaceId: "settings-panel",
      rootId: "root",
      dataModel: {
        form: { title: "Launch checklist", env: "staging", notify: true, tab: "general" },
      },
      nodes: [
        { id: "root", component: "Column", props: { children: ["tabs", "actions"] } },
        {
          id: "tabs",
          component: "Tabs",
          props: {
            label: "Settings sections",
            value: { path: "/form/tab" },
            tabs: [
              { value: "general", label: "General", child: "grid" },
              { value: "alerts", label: "Alerts", child: "notify" },
            ],
            action: { event: { name: "select_tab" } },
          },
        },
        { id: "grid", component: "Grid", props: { columns: 2, gap: 3, children: ["title-field", "env-select"] } },
        {
          id: "title-field",
          component: "Field",
          props: {
            label: "Release title",
            value: { path: "/form/title" },
            placeholder: "Enter title",
            description: "Shown on the deploy card.",
            action: { event: { name: "update_title" } },
          },
        },
        {
          id: "env-select",
          component: "Select",
          props: {
            label: "Environment",
            value: { path: "/form/env" },
            options: [
              { value: "staging", label: "Staging" },
              { value: "prod", label: "Production" },
            ],
            action: { event: { name: "update_env" } },
          },
        },
        {
          id: "notify",
          component: "Switch",
          props: {
            label: "Notify reviewers",
            checked: { path: "/form/notify" },
            action: { event: { name: "toggle_notify" } },
          },
        },
        { id: "actions", component: "Row", props: { gap: 2, align: "center", wrap: true, children: ["summary"] } },
        { id: "summary", component: "Text", props: { text: { path: "/form/title" }, variant: "h3" } },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.detail);
    expect(result.surface.dataModel).toEqual({
      form: { title: "Launch checklist", env: "staging", notify: true, tab: "general" },
    });
    const summary = result.surface.nodes.find((n) => n.id === "summary");
    if (!summary) throw new Error("missing summary");
    expect(spokenLabel(summary, result.surface.dataModel)).toBe("Launch checklist");
  });

  it("rejects invalid props on new interactive schemas", () => {
    const emptySelect = validateSurface({
      type: "A2UI_SURFACE",
      surfaceId: "bad",
      rootId: "s",
      nodes: [{ id: "s", component: "Select", props: { label: "Env", options: [] } }],
    });
    expect(emptySelect).toMatchObject({ ok: false, code: "INVALID_PROPS" });

    const badGrid = validateSurface({
      type: "A2UI_SURFACE",
      surfaceId: "bad-grid",
      rootId: "g",
      nodes: [{ id: "g", component: "Grid", props: { children: [], columns: 7 } }],
    });
    expect(badGrid).toMatchObject({ ok: false, code: "INVALID_PROPS" });

    const emptyTabs = validateSurface({
      type: "A2UI_SURFACE",
      surfaceId: "bad-tabs",
      rootId: "t",
      nodes: [{ id: "t", component: "Tabs", props: { tabs: [] } }],
    });
    expect(emptyTabs).toMatchObject({ ok: false, code: "INVALID_PROPS" });
  });
});

describe("dataModel binding resolver and incremental patches", () => {
  it("resolves JSON Pointer, dot, array, and flat paths while blocking prototype keys", () => {
    expect(isBinding({ path: "/user/name" })).toBe(true);
    expect(isBinding({ path: "" })).toBe(false);
    expect(isBinding("plain")).toBe(false);

    const model = {
      user: { name: "Ada", flags: { active: true }, roles: ["editor", "reviewer"] },
      "/flat/key": "flat-value",
    };
    expect(readDataPath(model, "/user/name")).toBe("Ada");
    expect(readDataPath(model, "user.name")).toBe("Ada");
    expect(readDataPath(model, "/user/roles/1")).toBe("reviewer");
    expect(readDataPath(model, "/flat/key")).toBe("flat-value");
    expect(readDataPath(model, "/__proto__/polluted")).toBeUndefined();
    expect(readDataPath(model, "constructor.prototype")).toBeUndefined();

    expect(resolveString({ path: "/user/name" }, model)).toBe("Ada");
    expect(resolveString({ path: "/missing" }, model, "fallback")).toBe("fallback");
    expect(resolveBoolean({ path: "/user/flags/active" }, model)).toBe(true);
    expect(resolveBoolean({ path: "/missing" }, model, false)).toBe(false);
    expect(resolveActionContext({ who: { path: "/user/name" }, fixed: 1 }, model)).toEqual({ who: "Ada", fixed: 1 });

    const written = writeDataPath(model, "/user/name", "Grace");
    expect(readDataPath(written, "/user/name")).toBe("Grace");
    expect(readDataPath(model, "/user/name")).toBe("Ada");

    const safe = writeDataPath(model, "/__proto__/polluted", true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(readDataPath(safe, "/__proto__/polluted")).toBeUndefined();

    const removed = removeDataPath(written, "/user/flags/active");
    expect(readDataPath(removed, "/user/flags/active")).toBeUndefined();
  });

  it("validates and applies incremental surface and dataModelUpdate patches", () => {
    const initial = validateSurface({
      type: "A2UI_SURFACE",
      surfaceId: "live",
      rootId: "root",
      dataModel: { status: "idle", count: 1 },
      nodes: [
        { id: "root", component: "Column", props: { children: ["title", "old"] } },
        { id: "title", component: "Text", props: { text: { path: "/status" }, variant: "h3" } },
        { id: "old", component: "Text", props: { text: "Temporary", variant: "caption" } },
      ],
    });
    if (!initial.ok) throw new Error(initial.detail);

    const patchRes = validateSurfacePatch({
      type: "A2UI_SURFACE_PATCH",
      surfaceId: "live",
      nodes: [
        { id: "root", component: "Column", props: { children: ["title", "badge"] } },
        { id: "badge", component: "Text", props: { text: "Ready", variant: "body" } },
      ],
      removeNodeIds: ["old"],
      dataModel: { count: 2 },
    });
    expect(patchRes.ok).toBe(true);
    if (!patchRes.ok) throw new Error(patchRes.detail);

    const patched = applySurfacePatch(initial.surface, patchRes.patch);
    expect(patched.ok).toBe(true);
    if (!patched.ok) throw new Error(patched.detail);
    expect(patched.surface.nodes.map((n) => n.id)).toEqual(["root", "title", "badge"]);
    expect(patched.surface.dataModel).toEqual({ status: "idle", count: 2 });

    const dataRes = validateDataModelUpdate({
      type: "A2UI_DATA_MODEL_UPDATE",
      surfaceId: "live",
      ops: [
        { path: "/status", value: "running" },
        { path: "/count", remove: true },
      ],
    });
    expect(dataRes.ok).toBe(true);
    if (!dataRes.ok) throw new Error(dataRes.detail);

    const updated = applyDataModelUpdateToSurface(patched.surface, dataRes.update);
    expect(updated.dataModel).toEqual({ status: "running" });

    const nestedUpdate = applyDataModelUpdate(updated.dataModel, {
      surfaceId: "live",
      path: "/meta",
      values: { step: "verify" },
    });
    expect(readDataPath(nestedUpdate, "/meta/step")).toBe("verify");

    expect(
      validateDataModelUpdate({
        type: "A2UI_DATA_MODEL_UPDATE",
        surfaceId: "live",
        path: "/__proto__/x",
        value: "bad",
      }),
    ).toMatchObject({ ok: false, code: "INVALID_PROPS" });
  });
});

describe("draft and trace helpers", () => {
  it("keeps draft and optional trace metadata without changing existing surfaces", () => {
    const admitted = validateSurface(approval);
    if (!admitted.ok) throw new Error(admitted.detail);
    expect(admitted.surface.draft).toBeUndefined();
    const drafted = draftSurface(admitted.surface, surfaceTraceOf(admitted.surface, { agent: "grok" }));
    expect(drafted.draft).toBe(true);
    expect(drafted.trace?.agent).toBe("grok");
    expect(drafted.trace?.catalogVersion).toBe("0.9.1");
    expect(mountSurface(drafted).draft).toBeUndefined();
    const bound = validateSurface({
      type: "A2UI_SURFACE",
      surfaceId: "form",
      rootId: "title",
      nodes: [{ id: "title", component: "Text", props: { text: { path: "/form/title" } } }],
      draft: true,
      trace: { agent: "grok", boundPaths: ["/form/title"] },
    });
    expect(bound.ok).toBe(true);
    if (bound.ok) expect(boundPathsOf(bound.surface)).toEqual(["/form/title"]);
  });

  it("admits only pending agent proposals", () => {
    const pending = pendingAgentProposal("p1", "prompt", { text: "idea" }, "2026-12-24T00:00:00.000Z");
    expect(admitAgentProposal(pending)).toEqual(pending);
    expect(admitAgentProposal({ ...pending, by: "human" })).toBeUndefined();
    expect(admitAgentProposal({ ...pending, status: "mounted" })).toBeUndefined();
  });
});
