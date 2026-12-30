import {
  OP_NAMES,
  SESSION_KEY,
  canonical,
  emptySnapshot,
  hashMaterial,
  type ArchifyLiteSpec,
  type Handoff,
  type Snapshot,
} from "@p10ns11y/sdk";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./App";
import { type BoardBridge, type BoardTool, boardTools } from "./lib/webmcp";

vi.mock("./features/board/CanvasPane", () => ({ CanvasPane: () => <div data-testid="canvas" /> }));

function picked(): Snapshot {
  return { ...emptySnapshot(), text: "bakery pre-orders", type: "webApp" };
}

function storedSnapshot(): Snapshot {
  return JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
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
  it("offers read tools, board_diagram_render, Elyx tools, and one tool per op, from the same table as MCP", () => {
    const names = boardTools(bridge(picked()).b).map((t) => t.name);
    expect(names).toEqual([
      "board_handoff",
      "board_stage_layout",
      "board_route_decision",
      "board_diagram_render",
      "board_elyx_render",
      "board_elyx_inspect",
      "board_elyx_diagnostics",
      ...OP_NAMES.map((name) => `board_${name}`),
    ]);
    const required = [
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
    ];
    expect(required.every((name) => names.includes(name))).toBe(true);
    const handOff = tool(boardTools(bridge(picked()).b), "board_hand_off");
    expect(handOff.annotations.consequentialHint).toBe(true);
    expect(tool(boardTools(bridge(picked()).b), "board_confirm").annotations.consequentialHint).toBe(true);
    expect(tool(boardTools(bridge(picked()).b), "board_handoff").annotations.readOnlyHint).toBe(true);
    expect(tool(boardTools(bridge(picked()).b), "board_stage_layout").annotations.readOnlyHint).toBe(true);
    expect(tool(boardTools(bridge(picked()).b), "board_route_decision").annotations.readOnlyHint).toBe(true);
    expect(tool(boardTools(bridge(picked()).b), "board_diagram_render").annotations.readOnlyHint).toBe(false);
    expect(tool(boardTools(bridge(picked()).b), "board_elyx_render").annotations.readOnlyHint).toBe(false);
    expect(tool(boardTools(bridge(picked()).b), "board_elyx_inspect").annotations.readOnlyHint).toBe(true);
    expect(tool(boardTools(bridge(picked()).b), "board_elyx_diagnostics").annotations.readOnlyHint).toBe(true);
  });

  it("returns the committed stage layout row from board_stage_layout", async () => {
    const result = (await tool(boardTools(bridge(picked()).b), "board_stage_layout").execute({
      stage: "handedOff",
      viewport: 390,
    })) as { solver?: string; row?: { stage?: string; viewport?: number } };
    expect(result.solver).toBe("gecode");
    expect(result.row?.stage).toBe("handedOff");
    expect(result.row?.viewport).toBe(390);
  });

  it("refuses resolve on board_stage_layout", async () => {
    const layoutTool = tool(boardTools(bridge(picked()).b), "board_stage_layout");
    expect(layoutTool.description).toMatch(/refuses resolve/);
    const result = (await layoutTool.execute({
      stage: "composing",
      viewport: 1280,
      resolve: true,
    })) as { ok?: boolean; error?: string };
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/resolve runs on visualizer start mcp/);
  });

  it("validates and switches App Sketch to Elyx via board_elyx_render and rejects invalid paths", async () => {
    const rendered: Array<{ file: string; ref?: string; theme?: "light" | "dark" }> = [];
    const { b } = bridge(picked());
    b.renderElyx = (req) => rendered.push(req);

    const elyxTool = tool(boardTools(b), "board_elyx_render");
    const okRes = await elyxTool.execute({ file: "design/app.elyx", ref: "Hero", theme: "dark" });
    expect(okRes).toEqual({ ok: true, file: "design/app.elyx", ref: "Hero" });
    expect(rendered).toEqual([{ file: "design/app.elyx", ref: "Hero", theme: "dark" }]);

    expect(await elyxTool.execute({ file: "design/app.png" })).toMatchObject({ ok: false });
    expect(await elyxTool.execute({ file: "../outside.elyx" })).toMatchObject({ ok: false });
    expect(await elyxTool.execute({ file: "/abs/path.elyx" })).toMatchObject({ ok: false });
    expect(await elyxTool.execute({ file: "-flag.elyx" })).toMatchObject({ ok: false });
    expect(await elyxTool.execute({ file: "design/app.elyx", ref: "-bad" })).toMatchObject({ ok: false });
    expect(await elyxTool.execute({ file: "design/app.elyx", theme: "sepia" })).toMatchObject({ ok: false });
    expect(await elyxTool.execute({ file: "design/app.elyx", contexts: ["bad"] })).toMatchObject({ ok: false });

    const inspected: unknown[] = [];
    const diagnosed: unknown[] = [];
    b.inspectElyx = async (req) => {
      inspected.push(req);
      return { ok: true, tree: { id: "root" } };
    };
    b.diagnoseElyx = async (req) => {
      diagnosed.push(req);
      return { status: "clean", issues: [] };
    };

    const inspectTool = tool(boardTools(b), "board_elyx_inspect");
    expect(
      await inspectTool.execute({ file: "design/app.elyx", mode: "tokens", ref: "Hero", contexts: ["lang=fr"] }),
    ).toEqual({ ok: true, tree: { id: "root" } });
    expect(inspected).toHaveLength(1);
    expect(await inspectTool.execute({ file: "design/app.elyx", mode: "find" })).toMatchObject({ ok: false });

    const diagTool = tool(boardTools(b), "board_elyx_diagnostics");
    expect(await diagTool.execute({ file: "design/app.elyx" })).toEqual({ status: "clean", issues: [] });
    expect(diagnosed).toEqual([{ file: "design/app.elyx" }]);
    expect(await diagTool.execute({ file: "../secret.elyx" })).toMatchObject({ ok: false });
  });

  it("validates and renders ArchifyLiteSpec via board_diagram_render and rejects > 6 KB payloads", async () => {
    const rendered: Array<{ spec: ArchifyLiteSpec; sheet: string; target: string }> = [];
    const { b, now } = bridge(picked());
    b.renderDiagram = (spec, sheet, target) => rendered.push({ spec, sheet, target });

    const validSpec: ArchifyLiteSpec = {
      version: 1,
      id: "bakery-arch",
      title: "Bakery Architecture",
      type: "architecture",
      nodes: [
        { id: "web", label: "Web UI", role: "frontend" },
        { id: "api", label: "Orders API", role: "backend" },
        { id: "db", label: "Orders DB", role: "database" },
      ],
      edges: [
        { id: "e1", from: "web", to: "api", label: "HTTPS" },
        { id: "e2", from: "api", to: "db", label: "SQL" },
      ],
    };

    const diagramTool = tool(boardTools(b), "board_diagram_render");
    const svgRes = await diagramTool.execute({ spec: validSpec, sheet: "system" });
    expect(svgRes).toMatchObject({
      ok: true,
      target: "svg",
      sheet: "system",
      nodeCount: 3,
      edgeCount: 2,
    });
    expect(rendered).toHaveLength(1);
    expect(rendered[0]?.target).toBe("svg");

    const excalidrawRes = await diagramTool.execute({ spec: validSpec, target: "excalidraw", sheet: "system" });
    expect(excalidrawRes).toMatchObject({
      ok: true,
      target: "excalidraw",
      sheet: "system",
      nodeCount: 3,
      edgeCount: 2,
    });
    expect(now().items.some((item) => item.id === "al-bakery-arch-n-web" && item.sheet === "system")).toBe(true);

    // Reject > 6144 byte payload
    const hugeSpec: ArchifyLiteSpec = {
      ...validSpec,
      nodes: [
        {
          id: "web",
          label: "Web UI",
          role: "frontend",
          summary: "x".repeat(7000),
        },
      ],
      edges: [],
    };
    const rejected = (await diagramTool.execute({ spec: hugeSpec, sheet: "system" })) as {
      ok: boolean;
      error?: string;
      bytes?: number;
    };
    expect(rejected.ok).toBe(false);
    expect(rejected.bytes).toBeGreaterThan(6144);
    expect(rejected.error).toContain("6144");
  });

  it("adds a note without asking, and refuses bad input and unknown sheets", async () => {
    const { b, asked, applied, now } = bridge(picked());
    const add = tool(boardTools(b), "board_sheet_add");
    expect(await add.execute({ sheet: "system", text: "cache layer" })).toMatchObject({ ok: true });
    expect(asked).toEqual([]);
    expect(applied).toEqual(["Note added to System: cache layer."]);
    expect(now().items.some((item) => item.sheet === "system" && item.text === "cache layer")).toBe(true);
    expect(await add.execute({ text: 4 })).toMatchObject({ ok: false });
    expect(await add.execute({ sheet: "nowhere", text: "x" })).toMatchObject({
      ok: false,
      error: "Unknown sheet: nowhere",
    });
  });

  it("records picks, answers, and decisions as agent suggestions until confirmed", async () => {
    const { b, asked, now } = bridge(emptySnapshot(), true);
    const tools = boardTools(b);
    expect(await tool(tools, "board_pick").execute({ appType: "webApp" })).toMatchObject({
      ok: true,
      said: "Suggested Web app.",
    });
    expect(now().type).toBeUndefined();
    expect(now().suggestions.type).toEqual({ choice: "webApp", by: "agent" });

    expect(await tool(tools, "board_confirm").execute({ card: "type" })).toMatchObject({ ok: true });
    expect(asked).toHaveLength(1);
    expect(now().type).toBe("webApp");
    expect(now().suggestions.type).toBeUndefined();
  });

  it("asks the person before an op that asks first, and changes nothing on a no", async () => {
    const no = bridge(picked(), false);
    expect(await tool(boardTools(no.b), "board_confirm").execute({ card: "type" })).toEqual({
      ok: false,
      error: "The person said no.",
    });
    expect(no.asked).toHaveLength(1);

    await tool(boardTools(no.b), "board_review").execute({});
    const reviewing = no.now();
    expect(await tool(boardTools(no.b), "board_hand_off").execute({})).toEqual({
      ok: false,
      error: "The person said no.",
    });
    expect(no.asked).toHaveLength(2);
    expect(no.now()).toBe(reviewing);

    const yes = bridge(picked(), true);
    await tool(boardTools(yes.b), "board_review").execute({});
    expect(await tool(boardTools(yes.b), "board_hand_off").execute({})).toMatchObject({ ok: true });
    expect(yes.asked.length).toBeGreaterThan(0);
    expect(yes.now().flow).toBe("handedOff");
  });
});

describe("WebMCP in the app", () => {
  const registered: BoardTool[] = [];
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.removeItem("visualizer:projects:v1");
    localStorage.removeItem("visualizer:current:v1");
    registered.length = 0;
    Object.defineProperty(document, "modelContext", {
      configurable: true,
      value: { registerTool: async (t: BoardTool) => void registered.push(t) },
    });
  });
  afterEach(() => {
    Reflect.deleteProperty(document, "modelContext");
    Reflect.deleteProperty(navigator, "modelContext");
  });

  it("registers the board tools, shows what the agent did, and waits for the person to confirm hand-off", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...picked(), flow: "reviewing" }));
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(registered.some((t) => t.name === "board_sheet_add")).toBe(true));
    const run = (name: string, input: unknown = {}) => tool(registered, name).execute(input);

    await act(() => run("board_sheet_add", { text: "Totals at the top" }));
    expect(await screen.findByText("Browser agent: Note added to App: Totals at the top.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();

    let reply: Promise<unknown> = Promise.resolve();
    act(() => {
      reply = run("board_hand_off");
    });
    await waitFor(() => expect(screen.getByText(/A browser agent asks to:/)).toBeTruthy());
    expect(storedSnapshot().flow).toBe("reviewing");
    await user.click(await screen.findByRole("button", { name: "Yes", hidden: true }));
    expect(await reply).toMatchObject({ ok: true });
    expect(storedSnapshot().flow).toBe("handedOff");
  });

  it("drives an empty board to Done with WebMCP tools only, keeping picks by agent until Confirm (AC-07)", async () => {
    Reflect.deleteProperty(document, "modelContext");
    Object.defineProperty(navigator, "modelContext", {
      configurable: true,
      value: { registerTool: async (t: BoardTool) => void registered.push(t) },
    });
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(registered.some((t) => t.name === "board_confirm")).toBe(true));
    const run = (name: string, input: unknown = {}) => tool(registered, name).execute(input);

    const askAndClick = async (name: string, input: unknown, button: "Yes" | "No") => {
      let reply: Promise<unknown> = Promise.resolve();
      act(() => {
        reply = run(name, input);
      });
      await waitFor(() => expect(screen.getByText(/A browser agent asks to:/)).toBeTruthy());
      await user.click(await screen.findByRole("button", { name: button, hidden: true }));
      return reply;
    };

    await act(() => run("board_prompt", { text: "a bakery order web app" }));
    await act(() => run("board_pick", { appType: "webApp" }));

    expect(storedSnapshot().type).toBeUndefined();
    expect(storedSnapshot().suggestions.type).toEqual({ choice: "webApp", by: "agent" });
    expect(screen.getByText("Agent suggested this. Web app")).toBeTruthy();
    const beforeTypeConfirm = (await run("board_handoff")) as { handoff: Handoff; open: string[] };
    expect(beforeTypeConfirm.handoff.template).toBe("unset");
    expect(beforeTypeConfirm.handoff.answers.what).toBeUndefined();

    expect(await askAndClick("board_confirm", { card: "type" }, "No")).toEqual({
      ok: false,
      error: "The person said no.",
    });
    expect(storedSnapshot().type).toBeUndefined();
    expect(storedSnapshot().suggestions.type).toEqual({ choice: "webApp", by: "agent" });

    expect(await askAndClick("board_confirm", { card: "type" }, "Yes")).toMatchObject({ ok: true });
    expect(storedSnapshot().type).toBe("webApp");
    expect(storedSnapshot().suggestions.type).toBeUndefined();
    expect(storedSnapshot().answers.who?.choice).toBe("users");

    for (const [id, choice] of [
      ["who", "users"],
      ["hold", "records"],
      ["reach", "page"],
    ] as const) {
      await act(() => run("board_answer", { id, choice }));
      expect(storedSnapshot().answers[id]?.choice).toBe(choice);
      expect(storedSnapshot().suggestions[id]).toEqual({ choice, by: "agent" });

      expect(await askAndClick("board_confirm", { card: id }, "Yes")).toMatchObject({ ok: true });
      expect(storedSnapshot().answers[id]).toEqual({ choice, by: "human" });
      expect(storedSnapshot().suggestions[id]).toBeUndefined();
    }

    await act(() => run("board_decide", { card: "auth", choice: "email" }));
    expect(storedSnapshot().suggestions.auth).toEqual({ choice: "email", by: "agent" });
    const beforeAuth = (await run("board_handoff")) as { handoff: Handoff; open: string[] };
    expect(beforeAuth.open).toEqual([]);

    expect(await askAndClick("board_confirm", { card: "auth" }, "Yes")).toMatchObject({ ok: true });
    expect(storedSnapshot().decisions).toEqual([{ card: "auth", choice: "email", by: "human", seq: 2 }]);
    expect(storedSnapshot().suggestions.auth).toBeUndefined();

    await act(() => run("board_sheet_add", { sheet: "system", text: "Orders database", x: 10, y: 20 }));
    await act(() => run("board_review"));
    expect(storedSnapshot().flow).toBe("reviewing");

    expect(await askAndClick("board_hand_off", {}, "Yes")).toMatchObject({ ok: true });
    expect(storedSnapshot().flow).toBe("handedOff");

    const done = (await run("board_handoff")) as { handoff: Handoff; open: string[] };
    expect(done.open).toEqual([]);
    expect(done.handoff.template).toBe("webApp");
    expect(done.handoff.answers).toEqual({ what: "webApp", who: "users", hold: "records", reach: "page" });
    expect(done.handoff.decisions).toEqual([{ card: "auth", choice: "email", by: "human", seq: 2 }]);
    expect(done.handoff.sheets?.[0]?.items[0]).toMatchObject({
      sheet: "system",
      text: "Orders database",
      x: 10,
      y: 20,
    });
  });

  it("produces the same handoff SHA-256 through WebMCP and the UI", async () => {
    const user = userEvent.setup();
    const uiRender = render(<App />);
    await waitFor(() => expect(registered.some((t) => t.name === "board_pick")).toBe(true));

    // Drive the UI as a human: submit a SaaS prompt from the start screen, open Questions, answer questions, decide auth, review, hand off.
    await user.type(screen.getByRole("textbox", { name: "Describe the idea" }), "a team inbox saas{Enter}");
    await user.click(screen.getByRole("radio", { name: "SaaS" }));
    if (!screen.queryByRole("complementary", { name: "Questions" })) {
      await user.click(screen.getByRole("button", { name: "Questions" }));
    }
    const sidebar = within(screen.getByRole("complementary", { name: "Questions" }));
    await user.click(sidebar.getByRole("radio", { name: "Users" }));
    await user.click(sidebar.getByRole("radio", { name: "Records" }));
    await user.click(sidebar.getByRole("radio", { name: "A page" }));
    await user.click(sidebar.getByRole("radio", { name: "Email" }));
    await user.click(sidebar.getByRole("button", { name: "Review" }));
    await user.click(sidebar.getByRole("button", { name: "Hand off" }));
    const uiHandoff = ((await tool(registered, "board_handoff").execute({})) as { handoff: Handoff }).handoff;
    expect(uiHandoff.text).toBe("a team inbox saas");
    expect(uiHandoff.system?.title).toBeTruthy();
    uiRender.unmount();

    // Drive the exact same spec through WebMCP tools only.
    sessionStorage.clear();
    localStorage.removeItem("visualizer:projects:v1");
    localStorage.removeItem("visualizer:current:v1");
    registered.length = 0;
    render(<App />);
    await waitFor(() => expect(registered.some((t) => t.name === "board_confirm")).toBe(true));
    const run = (name: string, input: unknown = {}) => tool(registered, name).execute(input);
    const confirmTool = async (name: string, input: unknown) => {
      let reply: Promise<unknown> = Promise.resolve();
      act(() => {
        reply = run(name, input);
      });
      await waitFor(() => expect(screen.getByText(/A browser agent asks to:/)).toBeTruthy());
      await user.click(await screen.findByRole("button", { name: "Yes", hidden: true }));
      return reply;
    };

    await act(() => run("board_prompt", { text: "a team inbox saas" }));
    await act(() => run("board_pick", { appType: "saas" }));
    await confirmTool("board_confirm", { card: "type" });
    await act(() => run("board_answer", { id: "who", choice: "users" }));
    await confirmTool("board_confirm", { card: "who" });
    await act(() => run("board_answer", { id: "hold", choice: "records" }));
    await confirmTool("board_confirm", { card: "hold" });
    await act(() => run("board_answer", { id: "reach", choice: "page" }));
    await confirmTool("board_confirm", { card: "reach" });
    await act(() => run("board_decide", { card: "auth", choice: "email" }));
    await confirmTool("board_confirm", { card: "auth" });
    await act(() => run("board_review"));
    await confirmTool("board_hand_off", {});

    const webmcpHandoff = ((await run("board_handoff")) as { handoff: Handoff }).handoff;
    expect(webmcpHandoff.text).toBe("a team inbox saas");
    const { system: uiSystem, systemMermaid: uiMermaid, ...uiRest } = uiHandoff;
    const { system: webmcpSystem, systemMermaid: webmcpMermaid, ...webmcpRest } = webmcpHandoff;
    expect(uiSystem).toBeTruthy();
    expect(uiMermaid).toContain("flowchart");
    expect(webmcpSystem).toBeUndefined();
    expect(webmcpMermaid).toBeUndefined();
    expect(await sha256Hex(canonical(webmcpRest))).toBe(await sha256Hex(canonical(uiRest)));
    expect(await sha256Hex(hashMaterial(webmcpHandoff))).toBe(
      await sha256Hex(hashMaterial({ ...uiHandoff, system: undefined, systemMermaid: undefined })),
    );
  });
});
