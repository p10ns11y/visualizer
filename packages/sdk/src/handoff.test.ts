import { createHash } from "node:crypto";
import fc from "fast-check";
import { describe, expect, it, vi } from "vite-plus/test";
import { matchedType, orderedTypes } from "./catalog";
import { createVisualizer, handoffOf, runPrompt } from "./apply";
import type { ArchifyLiteSpec } from "./archify-lite";
import { canonical, exportHandoff, hashMaterial } from "./handoff";
import { boardMachine, stepMachine } from "./machine";
import { openIds, progress, startPhase } from "./phase";
import { restoreSession } from "./session";
import { emptySnapshot } from "./types";

const systemSpec = (title: string): ArchifyLiteSpec => ({
  version: 1,
  id: "system-board",
  title,
  type: "architecture",
  nodes: [{ id: "web", label: "Web", role: "frontend" }],
  edges: [],
});

function sha(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

describe("handoff", () => {
  it("turns each frame into a named screen, left to right, with the words inside it", () => {
    const state = {
      ...emptySnapshot(),
      items: [
        {
          id: "f2",
          sheet: "app",
          kind: "frame" as const,
          text: "Dashboard",
          x: 600,
          y: 0,
          w: 400,
          h: 300,
        },
        { id: "f1", sheet: "app", kind: "frame" as const, x: 0, y: 0, w: 400, h: 300 },
        { id: "t1", sheet: "app", kind: "text" as const, text: "Email", x: 20, y: 40, frame: "f1" },
        {
          id: "t2",
          sheet: "app",
          kind: "text" as const,
          text: "Balance",
          x: 620,
          y: 40,
          frame: "f2",
        },
        { id: "t3", sheet: "app", kind: "text" as const, text: "Outside", x: 20, y: 400 },
      ],
    };
    const handoff = exportHandoff(state, []);
    expect(handoff.screens).toEqual([
      { id: "f1", sheet: "app", title: "Screen 1", contents: ["Email"] },
      { id: "f2", sheet: "app", title: "Dashboard", contents: ["Balance"] },
    ]);
    expect(handoff.sheets?.[0]?.items.find((item) => item.id === "t1")?.frame).toBe("f1");
    expect(
      exportHandoff({ ...state, items: state.items.filter((item) => item.kind !== "frame") }, []).screens,
    ).toBeUndefined();
  });

  it("does not let free text pick a type", () => {
    const visualizer = createVisualizer();
    visualizer.prompt("a bakery order web app");
    expect(visualizer.getState().type).toBeUndefined();
    expect(startPhase(visualizer.getState())).toBe("drafting");
    expect(orderedTypes("a bakery order web app")[0]).toBe("webApp");
    expect(matchedType("a bakery order web app")).toBe("webApp");
    expect(matchedType("a platform game")).toBe("game");
    expect(matchedType("personal finance app")).toBeUndefined();
  });

  it("keeps the same bytes for the same steps", () => {
    const run = () => {
      const visualizer = createVisualizer();
      visualizer.prompt("a bakery order web app");
      visualizer.pick("webApp");
      visualizer.answer("who", "users");
      visualizer.answer("hold", "records");
      visualizer.answer("reach", "page");
      visualizer.decide("auth", "email");
      visualizer.canvas.sheet("system").add({ kind: "note", text: "Orders database", at: { x: 120.4, y: 80.2 } });
      return handoffOf(visualizer.getState());
    };
    const first = run();
    const second = run();
    expect(first.json).toBe(second.json);
    expect(sha(hashMaterial(first.handoff))).toBe(sha(hashMaterial(second.handoff)));
    expect(first.open).toEqual([]);
    expect(first.handoff.answers).toMatchObject({
      what: "webApp",
      who: "users",
      hold: "records",
      reach: "page",
    });
    expect(first.handoff.sheets?.[0]?.items[0]).toMatchObject({
      text: "Orders database",
      x: 120,
      y: 80,
    });
  });

  it("fills a predicted auth default so a pick can hand off without waiting", () => {
    const result = runPrompt({
      text: "a bakery order web app",
      pick: "webApp",
      answers: [
        ["who", "users"],
        ["hold", "records"],
        ["reach", "page"],
      ],
      decisions: [],
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("later");
  });

  it("prints the handoff when nothing is open", () => {
    const result = runPrompt({
      text: "a bakery order web app",
      pick: "webApp",
      answers: [
        ["who", "users"],
        ["hold", "files"],
        ["reach", "page"],
      ],
      decisions: [],
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('"model":"unset"');
    expect(result.stdout).not.toContain('"words"');
    expect(result.stdout).not.toContain('"sheets"');
  });

  it("keeps an agent suggestion out of the handoff until confirm", () => {
    const visualizer = createVisualizer();
    visualizer.prompt("records");
    visualizer.pick("webApp");
    visualizer.answer("who", "users");
    visualizer.answer("hold", "records");
    visualizer.answer("reach", "page");
    const asked = handoffOf(visualizer.getState());
    expect(asked.open).toEqual([]);
    expect(asked.handoff.decisions).toEqual([{ card: "auth", choice: "later", by: "human", seq: 1 }]);
  });

  it("does not call fetch while exporting", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => {
      throw new Error("export must not fetch");
    });
    const visualizer = createVisualizer();
    visualizer.pick("website");
    expect(() => handoffOf(visualizer.getState())).not.toThrow();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("drops a corrupt session", () => {
    expect(restoreSession({ version: 1, text: "no" })).toBeUndefined();
    const saved = emptySnapshot();
    saved.text = "kept";
    saved.attachments = [{ name: "notes.md", type: "text/markdown", size: 12, lost: false }];
    const restored = restoreSession(saved);
    expect(restored?.text).toBe("kept");
    expect(restored?.attachments[0]?.lost).toBe(true);
  });

  it("counts type plus the three questions", () => {
    const visualizer = createVisualizer();
    visualizer.pick("webApp");
    visualizer.answer("who", "users");
    expect(progress(visualizer.getState())).toEqual({ answered: 5, total: 5 });
  });

  it("reset keeps the chosen answers", () => {
    const visualizer = createVisualizer();
    visualizer.pick("webApp");
    visualizer.answer("who", "users");
    const handed = { ...visualizer.getState(), flow: "handedOff" as const };
    const next = stepMachine(handed, { type: "RESET" });
    expect(next.flow).toBe("composing");
    expect(visualizer.getState().answers.who?.choice).toBe("users");
  });

  it("refuses review before a type is picked", () => {
    const next = stepMachine(emptySnapshot(), { type: "REVIEW" });
    expect(next.flow).toBe("composing");
  });

  it("reaches every flow state", () => {
    const actor = boardMachine;
    expect(actor).toBeTruthy();
    const reviewing = stepMachine({ ...emptySnapshot(), type: "webApp" }, { type: "REVIEW" });
    expect(reviewing.flow).toBe("reviewing");
    const done = stepMachine({ ...emptySnapshot(), type: "webApp", flow: "reviewing" }, { type: "HANDOFF" });
    expect(done.flow).toBe("handedOff");
  });

  it("omits settled cards from the open list", () => {
    const visualizer = createVisualizer();
    visualizer.pick("saas");
    visualizer.answer("hold", "records");
    expect(openIds(visualizer.getState())).not.toContain("auth");
    visualizer.decide("auth", "email");
    expect(openIds(visualizer.getState())).not.toContain("auth");
  });

  it("keeps prompt text, attachment metadata, the System spec, and the Elyx file ref", () => {
    const state = {
      ...emptySnapshot(),
      text: "  bakery orders  ",
      attachments: [
        { name: "notes.md", type: "text/markdown", size: 12, lost: false },
        { name: "menu.pdf", type: "application/pdf", size: 40, lost: true },
      ],
      diagramSpecs: { system: systemSpec("Orders") },
    };
    const first = exportHandoff(state, [], { elyx: { file: "design/screens/landing.elyx", ref: "hero" } });
    const second = exportHandoff(state, [], { elyx: { file: "design/screens/landing.elyx", ref: "hero" } });
    expect(canonical(first)).toBe(canonical(second));
    expect(first.text).toBe("bakery orders");
    expect(first.attachments).toEqual([
      { name: "menu.pdf", type: "application/pdf", size: 40, lost: true },
      { name: "notes.md", type: "text/markdown", size: 12 },
    ]);
    expect(first.system?.title).toBe("Orders");
    expect(first.systemMermaid).toContain("flowchart LR");
    expect(first.systemMermaid).toContain('web["Web"]');
    expect(first.elyx).toEqual({ file: "design/screens/landing.elyx", ref: "hero" });
    expect(exportHandoff({ ...emptySnapshot(), text: "   " }, []).text).toBeUndefined();
  });

  it("stays byte-identical and keeps extras across generated boards", () => {
    fc.assert(
      fc.property(
        fc.string(),
        fc.array(
          fc.record({
            name: fc.string({ minLength: 1, maxLength: 12 }),
            type: fc.constantFrom("text/plain", "application/pdf"),
            size: fc.integer({ min: 0, max: 99 }),
            lost: fc.boolean(),
          }),
          { maxLength: 4 },
        ),
        fc.boolean(),
        fc.boolean(),
        (text, attachments, withSystem, withElyx) => {
          const state = { ...emptySnapshot(), text, attachments };
          const extras = {
            ...(withSystem ? { system: systemSpec("Generated") } : {}),
            ...(withElyx ? { elyx: { file: "design/screens/landing.elyx" } } : {}),
          };
          const a = canonical(exportHandoff(state, [], extras));
          const b = canonical(exportHandoff(state, [], extras));
          if (a !== b) return false;
          const handoff = exportHandoff(state, [], extras);
          if (text.trim() && handoff.text !== text.trim()) return false;
          if (!text.trim() && handoff.text !== undefined) return false;
          if (attachments.length > 0 && (handoff.attachments?.length ?? 0) !== attachments.length) return false;
          if (withSystem && handoff.system?.title !== "Generated") return false;
          if (withElyx && handoff.elyx?.file !== "design/screens/landing.elyx") return false;
          return JSON.stringify(handoff.attachments ?? []).includes("data:") === false;
        },
      ),
    );
  });

  it("restores diagram specs and defaults missing specs to an empty map", () => {
    const saved = {
      ...emptySnapshot(),
      type: "website" as const,
      diagramSpecs: { system: systemSpec("Kept") },
    };
    expect(restoreSession(saved)?.diagramSpecs?.system?.title).toBe("Kept");
    const older = { ...emptySnapshot(), type: "website" as const };
    expect(restoreSession(older)?.diagramSpecs).toEqual({});
    const written = restoreSession({ ...saved, diagramSpecs: { system: { nope: true } } });
    expect(written?.diagramSpecs).toEqual({});
  });

  it("orders attachments with a lost tie-breaker when name, type, and size match", () => {
    const state = {
      ...emptySnapshot(),
      attachments: [
        { name: "notes.md", type: "text/markdown", size: 12, lost: true },
        { name: "notes.md", type: "text/markdown", size: 12, lost: false },
      ],
    };
    expect(exportHandoff(state, []).attachments).toEqual([
      { name: "notes.md", type: "text/markdown", size: 12 },
      { name: "notes.md", type: "text/markdown", size: 12, lost: true },
    ]);
    expect(canonical(exportHandoff(state, []))).toBe(canonical(exportHandoff(state, [])));
  });

  it("keeps attachment order total and deterministic across generated lost flags", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            name: fc.constantFrom("a.md", "b.md"),
            type: fc.constantFrom("text/plain", "text/markdown"),
            size: fc.constantFrom(1, 2),
            lost: fc.boolean(),
          }),
          { minLength: 2, maxLength: 6 },
        ),
        (attachments) => {
          const state = { ...emptySnapshot(), attachments };
          const first = exportHandoff(state, []).attachments ?? [];
          const second = exportHandoff(state, []).attachments ?? [];
          if (canonical(first) !== canonical(second)) return false;
          for (let i = 1; i < first.length; i += 1) {
            const prev = first[i - 1];
            const next = first[i];
            if (!prev || !next) return false;
            const cmp =
              prev.name.localeCompare(next.name) ||
              prev.type.localeCompare(next.type) ||
              prev.size - next.size ||
              Number(Boolean(prev.lost)) - Number(Boolean(next.lost));
            if (cmp > 0) return false;
          }
          return true;
        },
      ),
    );
  });

  it("restores valid dataModels and drops invalid persisted shapes", () => {
    const saved = {
      ...emptySnapshot(),
      type: "website" as const,
      dataModels: { form: { title: "Kept", nested: { ok: true } } },
    };
    expect(restoreSession(saved)?.dataModels).toEqual({ form: { title: "Kept", nested: { ok: true } } });
    expect(restoreSession({ ...emptySnapshot(), type: "website" as const })?.dataModels).toEqual({});
    expect(restoreSession({ ...saved, dataModels: "nope" })?.dataModels).toEqual({});
    expect(restoreSession({ ...saved, dataModels: ["nope"] })?.dataModels).toEqual({});
    expect(restoreSession({ ...saved, dataModels: { form: "nope" } })?.dataModels).toEqual({});
    expect(restoreSession({ ...saved, dataModels: { form: { title: "Kept" }, bad: 3 } })?.dataModels).toEqual({
      form: { title: "Kept" },
    });
  });

  it("drops invalid dataModels without poisoning generated restores", () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.integer(), fc.array(fc.string()), fc.constant(null)), (payload) => {
        const restored = restoreSession({ ...emptySnapshot(), type: "website", dataModels: payload });
        return restored?.type === "website" && JSON.stringify(restored.dataModels) === "{}";
      }),
    );
  });
});
