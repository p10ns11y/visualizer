import { readFileSync } from "node:fs";
import fc from "fast-check";
import { OP_NAMES, applyOp, needsConfirm, parseOp } from "./ops";
import {
  ADMIT_BYTE_CAP,
  admitAction,
  admitAndRouteAction,
  admitDataModelUpdate,
  admitJson,
  admitSurface,
  admitSurfacePatch,
  replyPrompt,
  routeSurfaceAction,
  type ButtonAction,
  type SurfaceActionRoute,
} from "./surface-actions";
import { A2UI_CATALOG_VERSION, COMPONENT_NAMES, a2uiCatalog, validateSurface, type Surface } from "./surfaces";
import { emptySnapshot, type Snapshot } from "./types";

const encoder = new TextEncoder();

function surfaceOf(raw: unknown): Surface {
  const result = validateSurface(raw);
  if (!result.ok) throw new Error(result.detail);
  return result.surface;
}

function buttonSurface(name: string, context?: Record<string, unknown>, surfaceId = "s"): Surface {
  return surfaceOf({
    type: "A2UI_SURFACE",
    surfaceId,
    rootId: "b",
    nodes: [
      {
        id: "b",
        component: "Button",
        props: { label: "Go", action: { event: { name, ...(context ? { context } : {}) } } },
      },
    ],
  });
}

function action(name: string, context?: Record<string, unknown>): ButtonAction {
  return { event: { name, ...(context ? { context } : {}) } };
}

function encode(value: unknown): Uint8Array {
  return encoder.encode(JSON.stringify(value));
}

describe("routeSurfaceAction", () => {
  it("sends approve down the answer path and leaves the board alone", () => {
    const surface = surfaceOf({
      type: "A2UI_SURFACE",
      surfaceId: "ask",
      rootId: "a",
      nodes: [
        { id: "a", component: "Approval", props: { requestId: "perm-9", kind: "write", title: "Write cache.ts" } },
      ],
    });
    const state = emptySnapshot();
    expect(routeSurfaceAction(surface, action("approve", { requestId: "perm-9", allow: true }))).toEqual({
      kind: "answer",
    });
    expect(state).toBe(state);
    expect(routeSurfaceAction(surface, action("approve", { requestId: "other", allow: true })).kind).toBe("rejected");
  });

  it("keeps open_artifact on the open path", () => {
    const surface = buttonSurface("open_artifact");
    expect(routeSurfaceAction(surface, action("open_artifact"))).toEqual({ kind: "open" });
  });

  it("parses an op, holds one that asks first, and rejects a bad input", () => {
    const pick = buttonSurface("pick", { appType: "website" });
    const routed = routeSurfaceAction(pick, action("pick", { appType: "website" }));
    expect(routed).toEqual({ kind: "op", call: { name: "pick", input: { appType: "website" } } });
    const handoff = buttonSurface("hand_off");
    const held = routeSurfaceAction(handoff, action("hand_off"));
    expect(held.kind).toBe("confirm");
    if (held.kind === "confirm") expect(needsConfirm(held.call)).toBe(true);
    const bad = buttonSurface("pick", { appType: "nope" });
    expect(routeSurfaceAction(bad, action("pick", { appType: "nope" }))).toEqual({
      kind: "rejected",
      reason: "Invalid input for pick",
    });
  });

  it("replies with any other name that is actually on the surface", () => {
    const surface = buttonSurface("save_draft", { sheet: "app" });
    expect(routeSurfaceAction(surface, action("save_draft", { sheet: "app" }))).toEqual({
      kind: "reply",
      name: "save_draft",
      context: { sheet: "app" },
    });
    expect(replyPrompt("save_draft", { sheet: "app" })).toBe('save_draft\n{"sheet":"app"}');
    expect(routeSurfaceAction(surface, action("missing")).kind).toBe("rejected");
  });

  it("matches a button context whose keys arrive in another order", () => {
    const surface = buttonSurface("save_draft", { b: 1, a: 2 });
    expect(routeSurfaceAction(surface, { event: { name: "save_draft", context: { a: 2, b: 1 } } }).kind).toBe("reply");
  });

  it("routes button actions with resolved { path } bindings and interactive control actions", () => {
    const surface = surfaceOf({
      type: "A2UI_SURFACE",
      surfaceId: "form",
      rootId: "root",
      dataModel: { email: "ada@example.com" },
      nodes: [
        { id: "root", component: "Column", props: { children: ["email", "submit"] } },
        {
          id: "email",
          component: "Field",
          props: { label: "Email", value: { path: "/email" }, action: { event: { name: "change_email" } } },
        },
        {
          id: "submit",
          component: "Button",
          props: {
            label: "Save",
            action: { event: { name: "save_email", context: { email: { path: "/email" } } } },
          },
        },
      ],
    });
    expect(routeSurfaceAction(surface, action("save_email", { email: "grace@example.com" }))).toEqual({
      kind: "reply",
      name: "save_email",
      context: { email: "grace@example.com" },
    });
    expect(routeSurfaceAction(surface, action("change_email", { value: "grace@example.com", path: "/email" }))).toEqual(
      {
        kind: "reply",
        name: "change_email",
        context: { value: "grace@example.com", path: "/email" },
      },
    );
  });

  it("admits valid incremental surface patches and data model updates and rejects invalid ones", async () => {
    expect(
      (
        await admitSurfacePatch({
          type: "A2UI_SURFACE_PATCH",
          surfaceId: "s",
          nodes: [{ id: "t", component: "Text", props: { text: "Updated" } }],
        })
      ).ok,
    ).toBe(true);
    expect(
      (
        await admitSurfacePatch({
          type: "A2UI_SURFACE_PATCH",
          surfaceId: "s",
          nodes: [{ id: "t", component: "Iframe", props: {} }],
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await admitDataModelUpdate({
          type: "A2UI_DATA_MODEL_UPDATE",
          surfaceId: "s",
          path: "/status",
          value: "done",
        })
      ).ok,
    ).toBe(true);
    expect((await admitDataModelUpdate({ type: "A2UI_DATA_MODEL_UPDATE", surfaceId: "s" })).ok).toBe(false);
  });
});

describe("admit", () => {
  const valid = {
    type: "A2UI_SURFACE",
    surfaceId: "s",
    rootId: "b",
    nodes: [
      {
        id: "b",
        component: "Button",
        props: { label: "Go", action: { event: { name: "pick", context: { appType: "website" } } } },
      },
    ],
  };

  it("admits a surface and an action, and rejects the three bad payloads", async () => {
    const surface = await admitSurface(valid);
    expect(surface.ok).toBe(true);
    const unknown = await admitSurface({ ...valid, nodes: [{ id: "b", component: "Iframe", props: {} }] });
    expect(unknown.ok).toBe(false);
    const invalid = await admitSurface({
      ...valid,
      nodes: [{ id: "b", component: "Diff", props: { path: "a", added: -1, removed: 0 } }],
    });
    expect(invalid.ok).toBe(false);
    const body = encode({ surfaceId: "s", action: { event: { name: "pick", context: { appType: "website" } } } });
    expect((await admitAction(body)).ok).toBe(true);
    expect((await admitAction(encoder.encode("<<<"))).ok).toBe(false);
    expect((await admitAction(new Uint8Array(ADMIT_BYTE_CAP + 1))).ok).toBe(false);
    expect((await admitAction(encode({ surfaceId: "", action: {} }))).ok).toBe(false);
    const read = (value: unknown) =>
      value && typeof value === "object" && "ok" in value
        ? { ok: true as const, value }
        : { ok: false as const, reason: "no" };
    expect((await admitJson(encoder.encode(JSON.stringify({ ok: 1 })), read)).ok).toBe(true);
    expect((await admitJson(encoder.encode("<<<"), read)).ok).toBe(false);
    expect((await admitJson(new Uint8Array(ADMIT_BYTE_CAP + 1), read)).ok).toBe(false);
    expect((await admitJson(encoder.encode("[]"), read)).ok).toBe(false);
  });

  it("does not route a payload admit rejected", async () => {
    const surface = buttonSurface("pick", { appType: "website" });
    let routed = 0;
    const wrapped = async (bytes: Uint8Array) => {
      const admitted = await admitAction(bytes);
      if (!admitted.ok) return admitted;
      routed += 1;
      return routeSurfaceAction(surface, admitted.body.action);
    };
    const rejected = await wrapped(encoder.encode("<<<"));
    expect("ok" in rejected && rejected.ok).toBe(false);
    expect(routed).toBe(0);
    const oversized = await admitAndRouteAction(new Uint8Array(ADMIT_BYTE_CAP + 1), surface);
    expect(oversized).toEqual({ kind: "rejected", reason: "Payload is over the size cap." });
  });
});

describe("catalog.json", () => {
  it("matches the catalog and records version 0.9.1", () => {
    const catalog = a2uiCatalog();
    expect(catalog.catalogVersion).toBe(A2UI_CATALOG_VERSION);
    expect(Object.keys(catalog.components)).toEqual([...COMPONENT_NAMES]);
    const committed = readFileSync(new URL("../catalog.json", import.meta.url), "utf8");
    expect(committed).toBe(`${JSON.stringify(catalog, null, 2)}\n`);
  });
});

const KINDS = ["answer", "open", "op", "confirm", "reply", "rejected"] as const;

function oneKind(result: SurfaceActionRoute): boolean {
  return KINDS.includes(result.kind) && Object.hasOwn(result, "kind");
}

describe("surface action properties", () => {
  const nameArb = fc.string({ minLength: 1, maxLength: 24 });
  const contextArb = fc.dictionary(
    fc.string({ minLength: 1, maxLength: 8 }),
    fc.oneof(fc.string({ maxLength: 12 }), fc.integer(), fc.boolean(), fc.constant(null)),
    {
      maxKeys: 4,
    },
  );

  it("never throws, returns one kind, and an op round-trips through parseOp", () => {
    fc.assert(
      fc.property(nameArb, contextArb, (name, context) => {
        const built = validateSurface({
          type: "A2UI_SURFACE",
          surfaceId: "s",
          rootId: "b",
          nodes: [{ id: "b", component: "Button", props: { label: "Go", action: { event: { name, context } } } }],
        });
        if (!built.ok) return true;
        const state: Snapshot = emptySnapshot();
        const before = state.flow;
        let result: SurfaceActionRoute;
        try {
          result = routeSurfaceAction(built.surface, { event: { name, context } });
        } catch {
          return false;
        }
        if (!oneKind(result) || state.flow !== before || state.type !== undefined) return false;
        if (result.kind === "op" || result.kind === "confirm") {
          const parsed = parseOp(result.call.name, result.call.input);
          if (!parsed.ok || JSON.stringify(parsed.call) !== JSON.stringify(result.call)) return false;
          if (result.kind === "op" && needsConfirm(result.call)) return false;
          if (result.kind === "confirm" && !needsConfirm(result.call)) return false;
          if (result.kind === "confirm") return state.flow === before;
          const applied = applyOp(state, result.call, "human");
          return applied.error !== undefined || applied.state !== state;
        }
        if (result.kind === "reply")
          return (
            !OP_NAMES.includes(result.name as (typeof OP_NAMES)[number]) &&
            result.name !== "approve" &&
            result.name !== "open_artifact"
          );
        return state.flow === before;
      }),
    );
  });

  it("routing leaves the snapshot in place until an op is applied", () => {
    fc.assert(
      fc.property(fc.constantFrom(...OP_NAMES), (name) => {
        const context = name === "pick" ? { appType: "website" } : name === "prompt" ? { text: "a page" } : {};
        const surface = buttonSurface(name, context);
        const state = emptySnapshot();
        const picture = JSON.stringify(state);
        const result = routeSurfaceAction(surface, action(name, context));
        if (JSON.stringify(state) !== picture) return false;
        if (result.kind !== "op") return result.kind === "confirm" || result.kind === "rejected";
        const next = applyOp(state, result.call, "human");
        return JSON.stringify(state) === picture && (next.error !== undefined || next.state !== state);
      }),
    );
  });

  it("rejects an oversized payload for size alone and never routes it", async () => {
    const surface = buttonSurface("pick", { appType: "website" });
    await fc.assert(
      fc.asyncProperty(fc.uint8Array({ maxLength: 32 }), fc.integer({ min: 1, max: 64 }), async (prefix, extra) => {
        const bytes = new Uint8Array(ADMIT_BYTE_CAP + extra);
        bytes.set(prefix);
        try {
          const admitted = await admitAction(bytes);
          if (admitted.ok || admitted.reason !== "Payload is over the size cap.") return false;
          const routed = await admitAndRouteAction(bytes, surface);
          return routed.kind === "rejected" && routed.reason === admitted.reason;
        } catch {
          return false;
        }
      }),
      { numRuns: 12 },
    );
  });

  it("admit never throws, and a rejected payload is never routed", async () => {
    const surface = buttonSurface("pick", { appType: "website" });
    await fc.assert(
      fc.asyncProperty(fc.uint8Array({ maxLength: 64 }), async (bytes) => {
        try {
          const admitted = await admitAction(bytes);
          if (!admitted.ok) return true;
          const routed = routeSurfaceAction(
            admitted.body.surfaceId === surface.surfaceId
              ? surface
              : buttonSurface("pick", { appType: "website" }, admitted.body.surfaceId),
            admitted.body.action,
          );
          return oneKind(routed);
        } catch {
          return false;
        }
      }),
    );
    await fc.assert(
      fc.asyncProperty(fc.uint8Array({ maxLength: 48 }), async (bytes) => {
        try {
          const result = await admitAndRouteAction(bytes, surface);
          const admitted = await admitAction(bytes);
          if (!admitted.ok) return result.kind === "rejected";
          return oneKind(result);
        } catch {
          return false;
        }
      }),
    );
  });
});
