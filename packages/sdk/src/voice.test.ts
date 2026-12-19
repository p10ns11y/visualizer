import { openIds } from "./phase";
import { emptySnapshot, type Snapshot } from "./types";
import { hear, hearCommand, type VoiceState } from "./voice";

function speak(lines: string[], selection: string[] = [], start = emptySnapshot()) {
  let voice: VoiceState = {};
  let state: Snapshot = start;
  const said: string[] = [];
  for (const line of lines) {
    const turn = hear(voice, state, line, selection);
    voice = turn.voice;
    state = turn.state;
    said.push(turn.say);
  }
  return { voice, state, said };
}

describe("hands-off voice", () => {
  it("runs a whole flow from idea to confirmed handoff with no clicks", () => {
    const { state, said } = speak([
      "The idea is a bakery pre-order page",
      "Pick web app",
      "Users",
      "Records",
      "A page",
      "Email",
      "Review",
      "Hand off",
      "Yes",
    ]);
    expect(state.type).toBe("webApp");
    expect(openIds(state)).toEqual([]);
    expect(state.flow).toBe("handedOff");
    expect(said.at(-2)).toBe("Hand off now? Say yes to confirm.");
    expect(said.at(-1)).toBe("Handed off.");
  });

  it("does not run a destructive command until a spoken yes", () => {
    const ready = speak(["pick website", "review"]).state;
    const asked = hear({}, ready, "hand off");
    expect(asked.state.flow).toBe("reviewing");
    expect(asked.voice.pending?.name).toBe("hand_off");
    const declined = hear(asked.voice, asked.state, "no");
    expect(declined.state.flow).toBe("reviewing");
    expect(declined.voice.pending).toBeUndefined();
    expect(hear(declined.voice, declined.state, "yes").say).toBe("Nothing to confirm.");
  });

  it("acts on the pen selection: point, then speak", () => {
    const base = speak(["pick website", "add note hero banner"]).state;
    const id = base.items[0]?.id ?? "";
    const { state } = speak(["make this a table"], [id], base);
    expect(state.items[0]?.text).toBe("Table");
  });

  it("keeps the person's words as spoken in notes, ideas and labels", () => {
    const { state } = speak(["The idea is Kiln & Co. Pre-Orders", "pick website", "add note to system Orders DB"]);
    expect(state.text).toBe("Kiln & Co. Pre-Orders");
    expect(state.items.find((item) => item.sheet === "system")?.text).toBe("Orders DB");
  });

  it("ignores pen commands with nothing selected", () => {
    expect(hearCommand("label this checkout", { state: emptySnapshot(), selection: [] }).kind).toBe("unknown");
  });

  it("reports an unknown phrase instead of guessing", () => {
    const turn = hear({}, emptySnapshot(), "paint it blue");
    expect(turn.changed).toBe(false);
    expect(turn.say).toContain("paint it blue");
  });

  it("speaks a refusal when an op is not allowed yet", () => {
    expect(hear({}, emptySnapshot(), "review").say).toBe("Pick a type before review.");
  });

  it("drops a pending delete when the target item is gone", () => {
    const base = speak(["pick website", "add note hero banner"]).state;
    const id = base.items[0]?.id ?? "";
    const asked = hear({}, base, "delete this", [id]);
    expect(asked.voice.pending?.name).toBe("items_delete");
    expect(asked.voice.targetIds).toEqual([id]);
    const gone = { ...base, items: [] };
    const yes = hear(asked.voice, gone, "yes");
    expect(yes.changed).toBe(false);
    expect(yes.say).toBe("Nothing to confirm.");
    expect(yes.state.items).toEqual([]);
  });
});
