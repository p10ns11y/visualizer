import { STAGE_IDS, mountPlan, reserveBox } from "@p10ns11y/sdk";
import { act, cleanup, render } from "@testing-library/react";
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { stageFragment } from "./sanitize";
import { StageSlot } from "./StageSlot";
import { resetStageCache } from "./stageClient";

function serve(html: string) {
  return vi.fn(
    async () => new Response(JSON.stringify({ html, source: "default", version: 0, renderMs: 0.1 }), { status: 200 }),
  );
}

function boxOf(el: HTMLElement) {
  return { left: el.style.left, top: el.style.top, width: el.style.width, height: el.style.height };
}

afterEach(() => {
  cleanup();
  resetStageCache();
  vi.unstubAllGlobals();
});

describe("StageSlot", () => {
  it("zero shift: the box is the same before and after content of any length arrives", async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...STAGE_IDS), fc.integer({ min: 0, max: 40 }), async (stage, paragraphs) => {
        resetStageCache();
        const html = `<section data-slot="card" class="stage-card"><h3 class="stage-card-title">T</h3>${'<div class="stage-step" data-step="1"><p>line</p></div>'.repeat(paragraphs)}</section>`;
        vi.stubGlobal("fetch", serve(html));
        const view = render(<StageSlot stage={stage} openDrawers={0} />);
        const slot = view.container.ownerDocument.querySelector<HTMLElement>('[data-slot="stage-slot"]');
        if (!slot) throw new Error("stage slot did not mount");
        const before = boxOf(slot);
        expect(slot.dataset.ready).toBe("false");
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 0));
        });
        expect(slot.dataset.ready).toBe("true");
        expect(boxOf(slot)).toEqual(before);
        const plan = mountPlan(stage, window.innerWidth);
        const dynamic = plan.dynamic[0];
        if (!dynamic) throw new Error("no dynamic slot in the plan");
        const expected = reserveBox(dynamic, plan, { width: window.innerWidth, height: window.innerHeight });
        expect(before).toEqual({
          left: `${expected.left}px`,
          top: `${expected.top}px`,
          width: `${expected.width}px`,
          height: `${expected.height}px`,
        });
        view.unmount();
      }),
      { numRuns: 12 },
    );
  });

  it("required component: reviewing mounts review and handedOff mounts handoff", () => {
    vi.stubGlobal("fetch", serve(""));
    const a = render(<StageSlot stage="reviewing" openDrawers={0} />);
    expect(document.querySelector('[data-slot="stage-slot"]')?.getAttribute("data-component")).toBe("review");
    a.unmount();
    render(<StageSlot stage="handedOff" openDrawers={0} />);
    expect(document.querySelector('[data-slot="stage-slot"]')?.getAttribute("data-component")).toBe("handoff");
  });

  it("dynamic cap: an open drawer takes the only dynamic place, so the slot does not mount", () => {
    vi.stubGlobal("fetch", serve(""));
    render(<StageSlot stage="composing" openDrawers={1} />);
    expect(document.querySelector('[data-slot="stage-slot"]')).toBeNull();
  });
});

describe("stage markup sanitizer", () => {
  const hostile = fc.constantFrom(
    "<script>alert(1)</script>",
    '<img src=x onerror="alert(1)">',
    '<a href="javascript:alert(1)">x</a>',
    '<div onclick="x()" style="position:fixed" class="stage-card evil">t</div>',
    "<iframe srcdoc='<script>1</script>'></iframe>",
    '<p data-slot="x y" data-step="1;" class="type-strong">ok</p>',
    "<style>*{display:none}</style>",
    "<svg><script>1</script></svg>",
  );
  it("keeps only allowlisted tags, classes and data attributes", () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(hostile, fc.string({ maxLength: 20 })), { maxLength: 6 }), (parts) => {
        const host = document.createElement("div");
        host.appendChild(stageFragment(parts.join("")));
        const out = host.innerHTML;
        expect(out).not.toMatch(/<(script|img|a|iframe|style|svg)\b/i);
        expect(out).not.toMatch(/\son[a-z]+=|style=|href=|src=/i);
        for (const el of Array.from(host.querySelectorAll("[class]"))) {
          for (const token of el.className.split(/\s+/)) expect(token).toMatch(/^(stage|type)-/);
        }
      }),
      { numRuns: 300 },
    );
  });
});
