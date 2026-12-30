import { OPS, emptySnapshot } from "@p10ns11y/sdk";
import { describe, expect, it } from "vite-plus/test";
import { boardTools, type BoardBridge } from "./webmcp";

function stubBridge(ask: BoardBridge["ask"]): BoardBridge {
  return {
    read: () => emptySnapshot(),
    apply: () => {},
    ask,
  };
}

describe("consequential WebMCP consent", () => {
  it("never lets the agent approve board_hand_off or board_confirm itself", async () => {
    const asked: string[] = [];
    const tools = boardTools(
      stubBridge(async (sentence) => {
        asked.push(sentence);
        return false;
      }),
    );
    const handOff = tools.find((tool) => tool.name === "board_hand_off");
    const confirm = tools.find((tool) => tool.name === "board_confirm");
    expect(handOff?.annotations.consequentialHint).toBe(true);
    expect(confirm?.annotations.consequentialHint).toBe(true);
    expect(OPS.hand_off.needsConfirm).toBe(true);
    expect(OPS.confirm.needsConfirm).toBe(true);
    const refused = (await handOff?.execute({})) as { ok?: boolean };
    expect(refused.ok).toBe(false);
    expect(asked.length).toBe(1);
  });

  it("keeps every canary board tool registered", () => {
    const names = boardTools(stubBridge(async () => false)).map((tool) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining([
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
      ]),
    );
  });
});
