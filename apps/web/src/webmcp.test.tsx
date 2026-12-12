import { OP_NAMES, SESSION_KEY, emptySnapshot, type Snapshot } from "@p10ns11y/sdk";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./App";
import { type BoardBridge, type BoardTool, boardTools } from "./webmcp";

vi.mock("./canvas-pane", () => ({ CanvasPane: () => <div data-testid="canvas" /> }));

function picked(): Snapshot {
  return { ...emptySnapshot(), text: "bakery pre-orders", type: "webApp" };
}

function bridge(start: Snapshot, answer = true) {
  let state = start;
  const asked: string[] = [];
  const applied: string[] = [];
  const b: BoardBridge = {
    read: () => state,
    apply: (next, _previous, said) => {
      state = next;
      applied.push(said);
    },
    ask: async (sentence) => {
      asked.push(sentence);
      return answer;
    },
  };
  return { b, asked, applied, now: () => state };
}

const tool = (tools: BoardTool[], name: string) => {
  const found = tools.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
};

describe("board tools for WebMCP", () => {
  it("offers one read tool and one tool per op, from the same table as MCP", () => {
    const names = boardTools(bridge(picked()).b).map((t) => t.name);
    expect(names).toEqual(["board_handoff", ...OP_NAMES.map((name) => `board_${name}`)]);
    const handOff = tool(boardTools(bridge(picked()).b), "board_hand_off");
    expect(handOff.annotations.consequentialHint).toBe(true);
    expect(tool(boardTools(bridge(picked()).b), "board_handoff").annotations.readOnlyHint).toBe(true);
  });

  it("adds a note without asking, and refuses bad input and unknown sheets", async () => {
    const { b, asked, applied, now } = bridge(picked());
    const add = tool(boardTools(b), "board_sheet_add");
    expect(await add.execute({ sheet: "system", text: "cache layer" })).toMatchObject({ ok: true });
    expect(asked).toEqual([]);
    expect(applied).toEqual(["Note added to System: cache layer."]);
    expect(now().items.some((item) => item.sheet === "system" && item.text === "cache layer")).toBe(true);
    expect(await add.execute({ text: 4 })).toMatchObject({ ok: false });
    expect(await add.execute({ sheet: "nowhere", text: "x" })).toEqual({ ok: false, error: "Unknown sheet: nowhere" });
  });

  it("asks the person before an op that asks first, and changes nothing on a no", async () => {
    const no = bridge(picked(), false);
    await tool(boardTools(no.b), "board_review").execute({});
    const reviewing = no.now();
    expect(await tool(boardTools(no.b), "board_hand_off").execute({})).toEqual({ ok: false, error: "The person said no." });
    expect(no.asked).toHaveLength(1);
    expect(no.now()).toBe(reviewing);

    const yes = bridge(picked(), true);
    await tool(boardTools(yes.b), "board_review").execute({});
    expect(await tool(boardTools(yes.b), "board_hand_off").execute({})).toMatchObject({ ok: true });
    expect(yes.now().flow).toBe("handedOff");
  });
});

describe("WebMCP in the app", () => {
  const registered: BoardTool[] = [];
  beforeEach(() => {
    sessionStorage.clear();
    registered.length = 0;
    Object.defineProperty(document, "modelContext", {
      configurable: true,
      value: { registerTool: async (t: BoardTool) => void registered.push(t) },
    });
  });
  afterEach(() => {
    Reflect.deleteProperty(document, "modelContext");
  });

  it("registers the board tools, shows what the agent did, and asks in the page before a hand-off", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(picked()));
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(registered.some((t) => t.name === "board_sheet_add")).toBe(true));
    const run = (name: string, input: unknown = {}) => tool(registered, name).execute(input);

    await act(() => run("board_sheet_add", { text: "Totals at the top" }));
    expect(screen.getByText("Browser agent: Note added to App: Totals at the top.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();

    await act(() => run("board_review"));
    let reply: Promise<unknown> = Promise.resolve();
    act(() => {
      reply = run("board_hand_off");
    });
    await waitFor(() => expect(screen.getByText(/A browser agent asks to:/)).toBeTruthy());
    await user.click(screen.getByRole("button", { name: "Yes" }));
    expect(await reply).toMatchObject({ ok: true });
    const stored = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot;
    expect(stored.flow).toBe("handedOff");
  });
});
