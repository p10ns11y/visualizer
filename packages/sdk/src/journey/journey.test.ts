import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import fc from "fast-check";
import {
  DESIGNS,
  DIMENSIONS,
  architecture,
  changedFiles,
  designById,
  domainOf,
  flowGraph,
  generateApp,
  happyPath,
  itemNounOf,
  journeySurface,
  emptySteps,
  pickDesign,
  planJourney,
  withDimension,
  type AppFiles,
} from "./index";

export const PROOF_PROMPT =
  "A bakery order web app: customers pick cakes, choose a pickup time, and the bakery sees today's orders";

function must<T>(v: T | undefined): T {
  if (v === undefined) throw new Error("missing");
  return v;
}

function writeApp(files: AppFiles): string {
  const root = mkdtempSync(join(tmpdir(), "journey-app-"));
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), body);
  }
  return root;
}

describe("planJourney", () => {
  it("infers the whole plan from one prompt with no questions", () => {
    const plan = planJourney(PROOF_PROMPT);
    expect(plan.domain).toBe("bakery");
    expect(plan.itemNoun).toBe("cakes");
    expect(plan.appName).toBe("Bakery Orders");
    expect(plan.features).toEqual({ slots: true, owner: true });
    expect(plan.type.choice).toBe("webApp");
    expect(plan.unknowns.map((u) => u.id)).toEqual(["accounts", "slotMinutes", "hours"]);
    for (const u of plan.unknowns) expect(u.options.some((o) => o.value === u.assumed)).toBe(true);
  });

  it("is deterministic and never throws on any text", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 200 }), (text) => {
        const a = planJourney(text);
        const b = planJourney(text);
        expect(a).toEqual(b);
        expect(a.items.length).toBeGreaterThan(0);
        expect(a.slug).toMatch(/^[a-z0-9-]+$/);
      }),
    );
  });

  it("reads the business and the item from other prompts", () => {
    expect(domainOf("A pizza booking app for my street")).toBe("pizza");
    expect(itemNounOf("customers browse bouquets and pay later", "flower")).toBe("bouquets");
  });
});

describe("designs and graphs", () => {
  it("picks a first design by rule and keeps three candidates", () => {
    const plan = planJourney(PROOF_PROMPT);
    expect(pickDesign(plan).id).toBe("counter");
    expect(DESIGNS.map((d) => d.id)).toEqual(["counter", "market", "night"]);
  });

  it("the flow graph has a happy path to placed, and email shapes the details state", () => {
    const plan = planJourney(PROOF_PROMPT);
    const flow = flowGraph(plan, "none");
    expect(happyPath(flow)).toEqual(["ADD", "CHECKOUT", "PICK_SLOT", "PLACE", "OK"]);
    expect(flowGraph(plan, "email").states.find((s) => s.id === "details")?.label).toBe("Name and email");
    expect(architecture(plan).nodes.map((n) => n.layer)).toContain("infra");
  });
});

describe("generateApp", () => {
  it("is byte-identical for the same inputs", () => {
    const plan = planJourney(PROOF_PROMPT);
    const design = must(designById("counter"));
    expect(generateApp(plan, {}, design)).toEqual(generateApp(plan, {}, design));
  });

  it("an answer rewrites only the files it touches", () => {
    const plan = planJourney(PROOF_PROMPT);
    const design = must(designById("counter"));
    const before = generateApp(plan, {}, design);
    const email = generateApp(plan, { accounts: "email" }, design);
    const changed = changedFiles(before, email);
    expect(changed).toContain("server.mjs");
    expect(changed).toContain("public/flow.js");
    expect(changed).not.toContain("public/styles.css");
    const night = generateApp(plan, {}, must(designById("night")));
    expect(changedFiles(before, night)).toEqual(["README.md", "public/styles.css"]);
  });

  it("writes an app whose own tests pass under node --test, for every account and opening-hours answer", () => {
    const plan = planJourney(PROOF_PROMPT);
    // 7-19 once failed: the test clock sat at 07:00, so the first slot was inside the lead time (found by SI).
    for (const [accounts, hours] of [
      ["none", "8-17"],
      ["email", "8-17"],
      ["none", "7-19"],
    ] as const) {
      const root = writeApp(generateApp(plan, { accounts, hours, slotMinutes: "15" }, must(designById("market"))));
      const out = execFileSync(process.execPath, ["--test", "test/flow.test.mjs", "test/api.test.mjs"], {
        cwd: root,
        encoding: "utf8",
      });
      expect(out).toMatch(/fail 0/);
      expect(out).toMatch(/pass 7/);
    }
  }, 30_000);
});

describe("dimensions", () => {
  it("starts with six axes, each with a key and a landing coordinate", () => {
    expect(DIMENSIONS.map((d) => d.id)).toEqual(["present", "past", "future", "system", "cost", "risk"]);
    for (const d of DIMENSIONS) expect(d.coordinates.length).toBeGreaterThan(0);
  });

  it("adds an axis by configuration and refuses a duplicate", () => {
    const extra = {
      id: "persona",
      label: "Persona",
      hint: "Who",
      coordinates: [{ id: "customer", label: "Customer" }],
      key: "7",
    };
    expect(withDimension(DIMENSIONS, extra).map((d) => d.id)).toContain("persona");
    expect(withDimension(DIMENSIONS, { ...extra, id: "present" })).toBe(DIMENSIONS);
  });
});

describe("journeySurface", () => {
  it("is an admitted A2UI surface with one Step per journey step", () => {
    const surface = journeySurface({
      id: "j1",
      prompt: PROOF_PROMPT,
      phase: "building",
      steps: { ...emptySteps(), understand: "done", build: "running" },
      decisions: [],
      revisions: [],
      files: [],
      cost: { startedAt: 0, buildMs: 0, checkMs: 0, bytes: 0, lines: 0, siTokens: 0 },
      sandbox: { allowed: 0, blocked: 0 },
      made: {},
      risks: [],
      writes: [],
      attempt: 0,
      si: {
        pipe: "local",
        simulated: true,
        state: "off",
        turns: [],
        tokens: { input: 0, output: 0, total: 0 },
        mcp: [],
      },
    });
    expect(surface.nodes.filter((n) => n.component === "Step")).toHaveLength(8);
  });
});
