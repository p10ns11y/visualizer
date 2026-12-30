// [SPIKE] Each bug fixed by the non-blocking spike, written as a property.
import { emptySnapshot, OPS, OP_NAMES, type Snapshot } from "@p10ns11y/sdk";
import { cleanup, render } from "@testing-library/react";
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { BoardDock } from "@/features/board/BoardDock";
import { makeBoard } from "@/features/board/test-board";
import { AppShell } from "@/shell/AppShell";
import { boardTools, type BoardBridge } from "@/lib/webmcp";

afterEach(() => cleanup());

const picked = (): Snapshot => ({ ...emptySnapshot(), text: "bakery pre-orders", type: "webApp" });

describe("bug: the dock grew and shrank under status, hints, agent asks and confirms (CLS 0.15 on composing via MCP)", () => {
  it("property: one fixed 32 px row holds every transient line, and the chips keep their space under a confirm", () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 300 }),
        fc.option(fc.string({ minLength: 1, maxLength: 200 }), { nil: null }),
        fc.boolean(),
        fc.boolean(),
        (status, ask, undo, pending) => {
          const board = makeBoard({
            status,
            undo: undo ? picked() : null,
            agentAsk: ask ? { sentence: ask, answer: vi.fn() } : null,
            voice: { ...makeBoard().voice, pending },
          });
          const { container, unmount } = render(<BoardDock board={board} studio={false} onAdvance={vi.fn()} />);
          const row = container.querySelector('[data-slot="dock-row"]');
          expect(row).not.toBeNull();
          expect(row?.className).toContain("h-8");
          expect(row?.className).not.toContain("flex-wrap");
          // Every transient line lives inside the fixed row, never as its own block in the dock.
          for (const slot of ['[data-slot="dock-status"]', '[data-name="agent-ask"]', '[data-name="dock-hint"]']) {
            const el = container.querySelector(slot);
            if (el) expect(row?.contains(el)).toBe(true);
          }
          const chips = container.querySelector('fieldset[aria-label="Suggestions"]');
          expect(chips).not.toBeNull();
          const confirmOpen = pending || Boolean(ask);
          expect(chips?.className.includes("invisible")).toBe(confirmOpen);
          unmount();
        },
      ),
      { numRuns: 40 },
    );
  });
});

describe("bug: the shell bar jumped from top to bottom on the first typed character", () => {
  it("property: the bar is the last child of the shell in every phase", () => {
    fc.assert(
      fc.property(fc.constantFrom("empty", "drafting", "picked", "refining") as fc.Arbitrary<"empty">, (phase) => {
        const { container, unmount } = render(
          <AppShell phase={phase} flow="composing" uiState={phase} headerEnd={<span>gear</span>}>
            <main>content</main>
          </AppShell>,
        );
        const shell = container.firstElementChild;
        expect(shell?.lastElementChild?.tagName).toBe("HEADER");
        unmount();
      }),
    );
  });
});

describe("invariant: an agent never approves a consequential operation itself", () => {
  const asking = OP_NAMES.filter((name) => OPS[name].needsConfirm);

  it("marks exactly the ops that need a person as consequential", () => {
    const tools = boardTools({ read: picked, apply: vi.fn(), ask: async () => true } as BoardBridge);
    for (const name of OP_NAMES) {
      const tool = tools.find((t) => t.name === `board_${name}`);
      expect(tool?.annotations.consequentialHint).toBe(OPS[name].needsConfirm);
    }
    expect(asking).toEqual(expect.arrayContaining(["confirm", "hand_off"]));
  });

  it("property: when the person says no, a consequential tool changes nothing", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...asking),
        fc.dictionary(fc.string({ maxLength: 8 }), fc.string({ maxLength: 8 })),
        async (name, extra) => {
          const apply = vi.fn();
          const ask = vi.fn(async () => false);
          const before = {
            ...picked(),
            flow: "reviewing" as const,
            suggestions: { who: { choice: "team", by: "agent" as const } },
          };
          const tools = boardTools({ read: () => before, apply, ask } as BoardBridge);
          const tool = tools.find((t) => t.name === `board_${name}`);
          const input = { card: "who", ids: ["item-1"], ...extra };
          const result = (await tool?.execute(input)) as { ok: boolean };
          expect(result.ok).toBe(false);
          expect(apply).not.toHaveBeenCalled();
        },
      ),
      { numRuns: 60 },
    );
  });
});
