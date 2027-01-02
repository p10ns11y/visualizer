import { expect, test, type Page } from "@playwright/test";

// Standard Playwright Chromium has no native WebMCP. apps/web/src/main.tsx loads
// @w3c/webmcp-polyfill/auto only when neither document.modelContext nor navigator.modelContext exists,
// so the first test runs with no shim and no flags.
// Native WebMCP in Chromium 146+ needs --enable-features=WebMCPTesting,DevToolsWebMCPSupport.

type HandoffResult = { handoff?: unknown; open?: unknown; json?: unknown };

type PolyfillContext = {
  getTools: () => Promise<{ name: string; annotations?: { readOnlyHint?: boolean } }[]>;
  executeTool: (tool: unknown, input?: unknown) => Promise<unknown>;
};

declare global {
  interface Window {
    __nativeModelContext?: {
      registered: string[];
      tools: Record<string, { execute: (input: unknown) => Promise<unknown> }>;
    };
  }
}

const EXPECTED_TOOLS = [
  "board_answer",
  "board_confirm",
  "board_decide",
  "board_diagram_render",
  "board_edit",
  "board_elyx_diagnostics",
  "board_elyx_inspect",
  "board_elyx_render",
  "board_hand_off",
  "board_handoff",
  "board_items_delete",
  "board_items_label",
  "board_pick",
  "board_prompt",
  "board_reset",
  "board_review",
  "board_route_decision",
  "board_sheet_add",
  "board_stage_layout",
];

async function polyfillToolNames(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const ctx = (document as Document & { modelContext?: PolyfillContext }).modelContext;
    if (!ctx?.getTools) return [];
    return (await ctx.getTools()).map((tool) => tool.name);
  });
}

test("standard Chromium gets document.modelContext from the polyfill and the board tools register", async ({
  page,
}) => {
  await page.goto("/");
  expect(await page.evaluate(() => "modelContext" in navigator)).toBe(false);
  await expect.poll(() => polyfillToolNames(page), { timeout: 15_000 }).toEqual(expect.arrayContaining(EXPECTED_TOOLS));

  const names = await polyfillToolNames(page);
  expect(new Set(names).size).toBe(names.length);
  expect(await page.evaluate(() => typeof (globalThis as { ModelContext?: unknown }).ModelContext)).toBe("function");

  const readOnly = await page.evaluate(async () => {
    const ctx = (document as Document & { modelContext?: PolyfillContext }).modelContext;
    const tools = (await ctx?.getTools()) ?? [];
    return tools.find((tool) => tool.name === "board_handoff")?.annotations?.readOnlyHint;
  });
  expect(readOnly).toBe(true);

  const raw = await page.evaluate(async () => {
    const ctx = (document as Document & { modelContext?: PolyfillContext }).modelContext;
    const tools = (await ctx?.getTools()) ?? [];
    const handoff = tools.find((tool) => tool.name === "board_handoff");
    return ctx && handoff ? ctx.executeTool(handoff, {}) : undefined;
  });
  const result = (typeof raw === "string" ? JSON.parse(raw) : raw) as HandoffResult;
  expect(result).toBeTruthy();
  expect(typeof result.handoff).toBe("object");
  expect(Array.isArray(result.open)).toBe(true);
  expect(typeof result.json).toBe("string");
  expect(() => JSON.parse(result.json as string)).not.toThrow();
});

test("an existing document.modelContext is kept, the polyfill does not load, and the board tools register on it", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const state = {
      registered: [] as string[],
      tools: {} as Record<string, { execute: (input: unknown) => Promise<unknown> }>,
    };
    window.__nativeModelContext = state;
    Object.defineProperty(document, "modelContext", {
      configurable: true,
      value: {
        nativeMarker: true,
        registerTool: async (tool: { name: string; execute: (input: unknown) => Promise<unknown> }) => {
          state.registered.push(tool.name);
          state.tools[tool.name] = tool;
          return undefined;
        },
      },
    });
  });

  await page.goto("/");
  await expect
    .poll(() => page.evaluate(() => window.__nativeModelContext?.registered ?? []), { timeout: 15_000 })
    .toEqual(expect.arrayContaining(EXPECTED_TOOLS));

  const registered = await page.evaluate(() => window.__nativeModelContext?.registered ?? []);
  expect(new Set(registered).size).toBe(registered.length);
  expect(
    await page.evaluate(
      () => (document as Document & { modelContext?: { nativeMarker?: boolean } }).modelContext?.nativeMarker,
    ),
  ).toBe(true);
  expect(await page.evaluate(() => typeof (globalThis as { ModelContext?: unknown }).ModelContext)).toBe("undefined");

  const result = (await page.evaluate(async () =>
    window.__nativeModelContext?.tools.board_handoff?.execute({}),
  )) as HandoffResult;
  expect(typeof result.handoff).toBe("object");
  expect(Array.isArray(result.open)).toBe(true);
  expect(typeof result.json).toBe("string");
});
