import { describe, expect, it } from "vite-plus/test";
import { applyAnswer, applyPrompt, handoffOf } from "./apply";
import type { ArchifyLiteSpec } from "./archify-lite";
import {
  admitHandoffBundle,
  admitHandoffChange,
  applyHandoffChange,
  buildHandoffBundle,
  bundleArchive,
  bundleManifest,
  changePrompt,
  diffHandoffBundles,
  digestOf,
  handoffPrompt,
} from "./handoff-bundle";
import { emptySnapshot, type Snapshot } from "./types";

const spec: ArchifyLiteSpec = {
  version: 1,
  id: "system-board",
  title: "Shop",
  type: "architecture",
  nodes: [
    { id: "web", label: "Web", role: "frontend" },
    { id: "api", label: "API", role: "backend" },
  ],
  edges: [{ id: "e1", from: "web", to: "api" }],
};

function board(): Snapshot {
  const typed: Snapshot = { ...applyPrompt(emptySnapshot(), "A web app for a team shop").state, type: "webApp" };
  return applyAnswer(typed, "hold", "records", "human").state;
}

describe("handoff bundle", () => {
  it("carries the IR byte-for-byte, Q&A, system SVG and Mermaid, prompt, and skeleton", () => {
    const state = { ...board(), diagramSpecs: { system: spec } };
    const bundle = buildHandoffBundle(state);
    const paths = bundle.files.map((f) => f.path);
    expect(paths).toEqual(["handoff.json", "prompt.md", "questions.json", "skeleton.html", "system.mmd", "system.svg"]);
    expect(bundle.files.find((f) => f.path === "handoff.json")?.text).toBe(handoffOf(state).json);
    expect(bundle.files.find((f) => f.path === "system.svg")?.text).toMatch(/^<svg/);
    expect(bundle.files.find((f) => f.path === "system.mmd")?.text).toMatch(/flowchart|graph/);
    const qa = JSON.parse(bundle.files.find((f) => f.path === "questions.json")?.text ?? "{}");
    expect(qa.answers).toEqual([{ id: "hold", prompt: "What will it hold?", choice: "records", label: "Records" }]);
    expect(qa.open).toContainEqual({ id: "auth", prompt: "Do people need an account?" });
    expect(qa.open).toContainEqual({ id: "who", prompt: "Who is it for?" });
    expect(qa.type).toEqual({ choice: "webApp", label: "Web app" });
  });

  it("adds a sheet file per drawn sheet and pictures only when asked", () => {
    const base = board();
    const state: Snapshot = {
      ...base,
      items: [
        { id: "n1", sheet: "app", kind: "note", x: 1, y: 2, text: "Hero" },
        { id: "i1", sheet: "app", kind: "image", x: 3, y: 4, file: "pic" },
      ],
      files: { pic: { mimeType: "image/png", dataURL: "data:image/png;base64,AAAA" } },
    };
    expect(buildHandoffBundle(state).files.some((f) => f.path.startsWith("images/"))).toBe(false);
    const full = buildHandoffBundle(state, undefined, { images: true });
    expect(full.files.find((f) => f.path === "images/pic.png")).toMatchObject({ encoding: "base64", text: "AAAA" });
    expect(full.files.some((f) => f.path === "sheets/app.json")).toBe(true);
    expect(bundleManifest(full).find((m) => m.path === "images/pic.png")?.bytes).toBe(3);
  });

  it("is deterministic and admits only an intact bundle", () => {
    const a = buildHandoffBundle(board());
    const b = buildHandoffBundle(board());
    expect(a).toEqual(b);
    expect(admitHandoffBundle(JSON.parse(bundleArchive(a)) as unknown)).toBeUndefined();
    expect(admitHandoffBundle(a)).toEqual(a);
    const tampered = { ...a, files: a.files.map((f, i) => (i === 0 ? { ...f, text: `${f.text} ` } : f)) };
    expect(admitHandoffBundle(tampered)).toBeUndefined();
    expect(admitHandoffBundle({ ...a, files: [...a.files].reverse() })).toBeUndefined();
    expect(digestOf("")).toMatch(/^[0-9a-f]{16}$/);
  });

  it("records a revision that patches the delivered bundle in place", () => {
    const prev = buildHandoffBundle(board());
    const next = buildHandoffBundle({ ...board(), diagramSpecs: { system: spec } });
    const record = diffHandoffBundles(prev, next, 2);
    expect(record.changes.map((c) => `${c.op}:${c.path}`)).toEqual([
      "change:handoff.json",
      "add:system.mmd",
      "add:system.svg",
    ]);
    expect(record.changes[0]).toMatchObject({ keys: ["system", "systemMermaid"] });
    expect(applyHandoffChange(prev, record)).toEqual(next);
    expect(applyHandoffChange(next, record)).toBeUndefined();
    expect(admitHandoffChange(record)).toEqual(record);
    expect(admitHandoffChange({ ...record, revision: 0 })).toBeUndefined();
    const back = diffHandoffBundles(next, prev, 3);
    expect(back.changes.filter((c) => c.op === "remove").map((c) => c.path)).toEqual(["system.mmd", "system.svg"]);
    expect(applyHandoffChange(next, back)).toEqual(prev);
  });

  it("writes readable prompts for the first handoff and for an update", () => {
    const prev = buildHandoffBundle(board());
    const text = handoffPrompt(prev, { folderCopy: true });
    expect(text).toContain(`Visualizer handoff ${prev.digest}`);
    expect(text).toContain(".visualizer/handoff.json");
    expect(text).toContain("### handoff.json");
    expect(text).not.toContain("### skeleton.html");
    expect(handoffPrompt(prev)).not.toContain(".visualizer/handoff.json");
    const next = buildHandoffBundle({ ...board(), diagramSpecs: { system: spec } });
    const update = changePrompt(diffHandoffBundles(prev, next, 2));
    expect(update).toContain("revision 2");
    expect(update).toContain("- changed handoff.json (system, systemMermaid)");
    expect(update).toContain("- added system.svg");
    expect(update).toContain("```mermaid");
    expect(changePrompt(diffHandoffBundles(next, prev, 3))).toContain("- removed system.mmd");
  });
});
