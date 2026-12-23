import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { AcpAdapter } from "./acp";
import { ACP_SESSION } from "./acp-session.fixture";
import { createAcpTranslator } from "./acp-translate";
import type { Adapter, Capabilities, Mode } from "./adapter";
import { toAgUi } from "./agui";
import { APPROVAL_KINDS, parseEvent, type AgUiEvent } from "./events";
import { ReplayAdapter } from "./replay";
import { Runner, type LogEntry } from "./runner";
import { isIrreversible } from "./decision";
import { isOpen, pending, reduce, startSession } from "./session";

const script = [...ACP_SESSION];

async function replayRunner(options: { mode?: Mode; capabilities?: Capabilities } = {}) {
  const adapter = new ReplayAdapter(script, options.capabilities);
  const log: LogEntry[] = [];
  const runner = new Runner(adapter, { mode: options.mode, log: (entry) => log.push(entry) });
  const events: AgUiEvent["type"][] = [];
  runner.subscribe((event) => events.push(event.type));
  await runner.start();
  return { runner, events, log };
}

describe("runner over a recorded ACP session", () => {
  it("LR-05: a new session starts in Supervised", async () => {
    const { runner } = await replayRunner();
    expect(runner.session.mode).toBe("supervised");
  });

  it("LR-02: streams messages and tool calls as AG-UI events", async () => {
    const { runner, events } = await replayRunner();
    await runner.prompt("tidy the readme");
    expect(events.slice(0, 6)).toEqual([
      "RUN_STARTED",
      "TEXT_MESSAGE_START",
      "TEXT_MESSAGE_CONTENT",
      "TEXT_MESSAGE_CONTENT",
      "TEXT_MESSAGE_END",
      "TOOL_CALL_START",
    ]);
    expect(runner.session.messages[0]?.text).toBe("I'll read the README first.");
    expect(runner.session.tools[0]).toMatchObject({ title: "Read README.md", kind: "read", status: "done" });
  });

  it("LR-06: in Supervised an edit waits for yes, then runs", async () => {
    const { runner } = await replayRunner();
    await runner.prompt("tidy the readme");
    expect(pending(runner.session).map((a) => a.title)).toEqual(["Edit README.md"]);
    expect(runner.session.tools.some((t) => t.id === "tool-2")).toBe(false);
    expect(runner.answer("perm-7", true)).toBe(true);
    expect(runner.session.tools.find((t) => t.id === "tool-2")?.status).toBe("done");
    expect(runner.session.status).toBe("finished");
    expect(runner.session.messages.at(-1)?.text).toBe("Done.");
  });

  it("LR-06: a no stops that action and the agent is told", async () => {
    const { runner } = await replayRunner();
    await runner.prompt("tidy the readme");
    expect(runner.answer("perm-7", false)).toBe(true);
    expect(runner.session.approvals[0]).toMatchObject({ state: "declined", by: "person" });
    expect(runner.session.tools.some((t) => t.id === "tool-2")).toBe(false);
    expect(runner.session.status).toBe("finished");
    expect(runner.answer("perm-7", true)).toBe(false);
  });

  it("LR-07: a pending request closes when the session is stopped", async () => {
    const { runner } = await replayRunner();
    await runner.prompt("tidy the readme");
    await runner.stop();
    expect(runner.session.status).toBe("stopped");
    expect(runner.session.approvals[0]).toMatchObject({ state: "cancelled", by: "end" });
  });

  it("LR-07: a pending request closes when the agent exits or the turn ends", () => {
    for (const reason of ["exited", "done"] as const) {
      let session = startSession({ label: "x", modes: ["supervised"] });
      session = reduce(session, { type: "RUN_STARTED", runId: "r" });
      session = reduce(session, {
        type: "APPROVAL_REQUEST",
        requestId: "a",
        kind: "command",
        title: "rm -rf build",
        detail: "",
      });
      session = reduce(session, { type: "RUN_FINISHED", runId: "r", reason });
      expect(pending(session)).toEqual([]);
      expect(session.approvals[0]?.state).toBe("cancelled");
    }
  });

  it("LR-08: a mode the adapter cannot enforce is not offered", async () => {
    const { runner } = await replayRunner({ mode: "full", capabilities: { label: "Narrow", modes: ["supervised"] } });
    expect(runner.session.offered).toEqual(["supervised"]);
    expect(runner.session.mode).toBe("supervised");
    expect(runner.mode("full")).toBe(false);
  });

  it("Auto-accept edits lets the edit through and answers the agent itself", async () => {
    const { runner } = await replayRunner({ mode: "autoEdits" });
    await runner.prompt("tidy the readme");
    expect(runner.session.approvals[0]).toMatchObject({ state: "allowed", by: "mode" });
    expect(runner.session.status).toBe("finished");
  });

  it("LR-03: invalid events and surfaces are rejected and logged; the session stays usable", async () => {
    const { runner, log } = await replayRunner();
    const before = runner.session;
    runner.ingest({ type: "TOOL_CALL_START", toolCallId: "t" });
    runner.ingest({
      type: "A2UI_SURFACE",
      surfaceId: "s",
      rootId: "r",
      nodes: [{ id: "r", component: "Iframe", props: {} }],
    });
    runner.ingest("not an event");
    await runner.settled();
    expect(runner.rejected).toBe(3);
    expect(runner.session).toBe(before);
    expect(log.every((entry) => entry.level === "warn")).toBe(true);
    await runner.prompt("still works");
    expect(runner.session.status).toBe("running");
  });

  it("LR-04: the session depends on events and capabilities, not the agent's name", async () => {
    const a = await replayRunner({ capabilities: { label: "Gemini", modes: ["supervised", "autoEdits", "full"] } });
    const b = await replayRunner({
      capabilities: { label: "Something else", modes: ["supervised", "autoEdits", "full"] },
    });
    await a.runner.prompt("x");
    await b.runner.prompt("x");
    expect(a.runner.session).toEqual(b.runner.session);
  });

  it("applies incremental A2UI_SURFACE_PATCH and A2UI_DATA_MODEL_UPDATE events and translates them to AG-UI", async () => {
    const adapter = new SilentAdapter();
    const runner = new Runner(adapter, { mode: "supervised" });
    const emitted: ReturnType<typeof toAgUi> = [];
    runner.subscribe((event) => emitted.push(...toAgUi(event, "t-1")));
    await runner.start();

    runner.ingest({
      type: "A2UI_SURFACE",
      surfaceId: "config",
      rootId: "root",
      dataModel: { target: "staging", enabled: false },
      nodes: [
        { id: "root", component: "Column", props: { children: ["heading"] } },
        { id: "heading", component: "Text", props: { text: { path: "/target" }, variant: "h3" } },
      ],
    });
    runner.ingest({
      type: "A2UI_SURFACE_PATCH",
      surfaceId: "config",
      nodes: [
        { id: "root", component: "Column", props: { children: ["heading", "toggle"] } },
        { id: "toggle", component: "Switch", props: { label: "Enable deploy", checked: { path: "/enabled" } } },
      ],
    });
    runner.ingest({
      type: "A2UI_DATA_MODEL_UPDATE",
      surfaceId: "config",
      ops: [
        { path: "/target", value: "production" },
        { path: "/enabled", value: true },
      ],
    });
    // Invalid patch is rejected cleanly without corrupting the surface.
    runner.ingest({
      type: "A2UI_SURFACE_PATCH",
      surfaceId: "config",
      nodes: [{ id: "bad", component: "Iframe", props: {} }],
    });
    await runner.settled();

    expect(runner.rejected).toBe(1);
    expect(runner.session.surfaces).toHaveLength(1);
    expect(runner.session.surfaces[0]?.nodes.map((n) => n.id)).toEqual(["root", "heading", "toggle"]);
    expect(runner.session.surfaces[0]?.dataModel).toEqual({ target: "production", enabled: true });
    expect(emitted.some((f) => f.type === "CUSTOM" && f.name === "a2ui_surface_patch")).toBe(true);
    expect(emitted.some((f) => f.type === "CUSTOM" && f.name === "a2ui_data_model_update")).toBe(true);

    // Direct reduce ignores patches for unknown surfaces or patches that remove rootId.
    const parsedUnknown = parseEvent({
      type: "A2UI_DATA_MODEL_UPDATE",
      surfaceId: "missing",
      path: "/x",
      value: 1,
    });
    expect(parsedUnknown.ok).toBe(true);
    if (parsedUnknown.ok) {
      expect(reduce(runner.session, parsedUnknown.event)).toBe(runner.session);
    }
    const parsedBadRoot = parseEvent({
      type: "A2UI_SURFACE_PATCH",
      surfaceId: "config",
      removeNodeIds: ["root"],
    });
    expect(parsedBadRoot.ok).toBe(true);
    if (parsedBadRoot.ok) {
      expect(reduce(runner.session, parsedBadRoot.event)).toBe(runner.session);
    }
  });
});

class SilentAdapter implements Adapter {
  readonly capabilities: Capabilities = { label: "silent", modes: ["supervised", "autoEdits", "full"] };
  answers: [string, boolean][] = [];
  async start() {}
  async prompt() {}
  answer(requestId: string, allow: boolean) {
    this.answers.push([requestId, allow]);
  }
  async stop() {}
}

const eventArb: fc.Arbitrary<AgUiEvent> = fc.oneof(
  fc.constant<AgUiEvent>({ type: "RUN_STARTED", runId: "r" }),
  fc.record({
    type: fc.constant("APPROVAL_REQUEST" as const),
    requestId: fc.constantFrom("a", "b", "c", "d"),
    kind: fc.constantFrom(...APPROVAL_KINDS),
    title: fc.constant("act"),
    detail: fc.constant(""),
  }),
  fc.record({
    type: fc.constant("APPROVAL_RESOLVED" as const),
    requestId: fc.constantFrom("a", "b", "c", "d"),
    outcome: fc.constantFrom("allowed" as const, "declined" as const),
  }),
  fc.record({
    type: fc.constant("RUN_FINISHED" as const),
    runId: fc.constant("r"),
    reason: fc.constantFrom("done" as const, "stopped" as const, "exited" as const),
  }),
);

describe("session invariants", () => {
  it("no request is pending once a turn has ended", () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 60 }), (events) => {
        const session = events.reduce(reduce, startSession({ label: "x", modes: ["supervised", "autoEdits", "full"] }));
        return isOpen(session) || pending(session).length === 0;
      }),
    );
  });

  it("in Supervised nothing but a read is allowed without the person", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(eventArb, { maxLength: 40 }), async (events) => {
        const runner = new Runner(new SilentAdapter(), { mode: "supervised" });
        await runner.start();
        for (const event of events) runner.ingest(event);
        await runner.settled();
        return runner.session.approvals.every(
          (a) =>
            a.state !== "allowed" ||
            a.by === "person" ||
            (a.kind === "read" && a.lane === "rule" && !isIrreversible(a)),
        );
      }),
    );
  });

  it("the runner answers the agent at most once per request, and only for allowed ones it did not ask about", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(eventArb, { maxLength: 40 }),
        fc.constantFrom<Mode>("supervised", "autoEdits", "full"),
        async (events, mode) => {
          const adapter = new SilentAdapter();
          const runner = new Runner(adapter, { mode });
          await runner.start();
          for (const event of events) runner.ingest(event);
          await runner.settled();
          const ids = adapter.answers.map(([id]) => id);
          const allowed = runner.session.approvals.filter((a) => a.state === "allowed" && a.by === "mode");
          return (
            new Set(ids).size === ids.length &&
            adapter.answers.every(([, allow]) => allow) &&
            allowed.every((a) => ids.includes(a.requestId))
          );
        },
      ),
    );
  });
});

describe("ACP translation", () => {
  it("a tool's title follows the agent's later, more specific title", async () => {
    const { createAcpTranslator } = await import("./acp-translate");
    const t = createAcpTranslator(() => "s");
    const note = (update: object) => ({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "s", update } });
    t.fromAgent(note({ sessionUpdate: "tool_call", toolCallId: "c1", title: "Terminal", kind: "execute" }));
    t.fromAgent(note({ sessionUpdate: "tool_call_update", toolCallId: "c1", title: "`ls -la`" }));
    const end = t.fromAgent(note({ sessionUpdate: "tool_call_update", toolCallId: "c1", status: "completed" }));
    expect(end.events).toEqual([{ type: "TOOL_CALL_END", toolCallId: "c1", status: "done", title: "`ls -la`" }]);
    let session = startSession({ label: "t", modes: ["supervised"] });
    session = reduce(session, { type: "TOOL_CALL_START", toolCallId: "c1", title: "Terminal", kind: "command" });
    session = reduce(session, end.events[0] as AgUiEvent);
    expect(session.tools[0]).toMatchObject({ title: "`ls -la`", status: "done" });
  });

  it("maps a plan into steps and edges, and keeps other updates out of the chat", () => {
    const t = createAcpTranslator(() => "s");
    const note = (update: object) => ({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "s", update } });
    const first = t.fromAgent(
      note({
        sessionUpdate: "plan",
        entries: [
          { content: "Plan", priority: "high", status: "completed" },
          { content: "Build", priority: "high", status: "in_progress" },
          { content: "Review", priority: "medium", status: "pending" },
        ],
      }),
    );
    expect(first.events).toEqual([
      {
        type: "PLAN_UPDATE",
        entries: [
          { content: "Plan", status: "completed", priority: "high" },
          { content: "Build", status: "in_progress", priority: "high" },
          { content: "Review", status: "pending", priority: "medium" },
        ],
      },
    ]);
    const added = t.fromAgent(
      note({
        sessionUpdate: "plan_update",
        plan: {
          type: "items",
          planId: "plan-1",
          entries: [
            { content: "Plan", priority: "high", status: "completed" },
            { content: "Build", priority: "high", status: "completed" },
            { content: "Test", priority: "medium", status: "pending" },
            { content: "Review", priority: "low", status: "pending" },
          ],
        },
      }),
    );
    expect(added.events[0]).toMatchObject({
      type: "PLAN_UPDATE",
      entries: [{ content: "Plan" }, { content: "Build" }, { content: "Test" }, { content: "Review" }],
    });
    const thought = t.fromAgent(
      note({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "thinking" } }),
    );
    const commands = t.fromAgent(note({ sessionUpdate: "available_commands_update", availableCommands: [] }));
    const info = t.fromAgent(note({ sessionUpdate: "session_info_update", title: "Workflow" }));
    const unknown = t.fromAgent(note({ sessionUpdate: "not_a_real_update" }));
    const aside = [thought, commands, info, unknown].flatMap((item) => item.events);
    expect(aside).toEqual([
      { type: "ACP_DEBUG", message: "ACP update: agent_thought_chunk" },
      { type: "ACP_DEBUG", message: "ACP update: available_commands_update" },
      { type: "ACP_DEBUG", message: "ACP update: session_info_update" },
      { type: "ACP_DEBUG", message: "ACP update: not_a_real_update" },
    ]);
    expect(JSON.stringify(aside)).not.toContain("Unmapped");
    let session = startSession({ label: "t", modes: ["supervised"] });
    for (const event of aside) session = reduce(session, event as AgUiEvent);
    expect(session.messages).toEqual([]);
  });
});

describe("a trailing Next on path line", () => {
  const chunk = (text: string) => ({
    jsonrpc: "2.0",
    method: "session/update",
    params: { sessionId: "s", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } } },
  });

  function spoken(text: string) {
    const translator = createAcpTranslator(() => "run");
    const events = [
      ...translator.started(),
      ...translator.fromAgent(chunk(text)).events,
      ...translator.finished("done"),
    ];
    let session = startSession({ label: "x", modes: ["supervised"] });
    for (const event of events) {
      if (
        event &&
        typeof event === "object" &&
        "type" in event &&
        event.type !== "RUN_STARTED" &&
        event.type !== "RUN_FINISHED"
      ) {
        session = reduce(session, event as AgUiEvent);
      }
    }
    const deltas = events.flatMap((event) =>
      event && typeof event === "object" && "type" in event && event.type === "TEXT_MESSAGE_CONTENT" && "delta" in event
        ? [String(event.delta)]
        : [],
    );
    return { events, session, deltas };
  }

  it("is dropped from the stored message and from the events when the message ends", () => {
    const { session, deltas } = spoken("Built the page.\n\nNext on path: draw the board");
    expect(deltas.join("")).toBe("Built the page.");
    expect(deltas.join("")).not.toContain("Next on path:");
    expect(session.messages).toEqual([{ id: "msg-1-1", text: "Built the page.", done: true }]);

    let direct = startSession({ label: "x", modes: ["supervised"] });
    direct = reduce(direct, { type: "TEXT_MESSAGE_START", messageId: "m" });
    direct = reduce(direct, {
      type: "TEXT_MESSAGE_CONTENT",
      messageId: "m",
      delta: "Built the page.\n\nNext on path: draw the board",
    });
    expect(direct.messages[0]?.text).toContain("Next on path:");
    direct = reduce(direct, { type: "TEXT_MESSAGE_END", messageId: "m" });
    expect(direct.messages).toEqual([{ id: "m", text: "Built the page.", done: true }]);
  });

  it("keeps a Next on path line that is not the end of the message", () => {
    const { session, deltas } = spoken("Next on path: keep\n\nThen the page.");
    expect(deltas.join("")).toContain("Next on path: keep");
    expect(session.messages[0]?.text).toContain("Next on path: keep");
    expect(session.messages[0]?.text).toContain("Then the page.");
  });
});

const PROVIDER_KEYS = [
  "XAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "GEMINI_API_KEY",
  "OPENAI_API_KEY",
  "GOOGLE_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "CURSOR_API_KEY",
  "TYPESAFE_API_KEY",
] as const;

function productionSource(): string {
  const roots = [
    fileURLToPath(new URL(".", import.meta.url)),
    fileURLToPath(new URL("../../cli/src/", import.meta.url)),
  ];
  const parts: string[] = [];
  const pending = [...roots];
  while (pending.length > 0) {
    const dir = pending.pop();
    if (!dir) continue;
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        pending.push(path);
        continue;
      }
      if (name.endsWith(".test.ts")) continue;
      if (!name.endsWith(".ts") && !name.endsWith(".mjs")) continue;
      parts.push(readFileSync(path, "utf8"));
    }
  }
  return parts.join("\n");
}

function childScript(proof: string): string {
  return `const fs = require("node:fs");
const rl = require("node:readline").createInterface({ input: process.stdin });
const send = (message) => process.stdout.write(JSON.stringify(message) + "\\n");
const keys = ${JSON.stringify(PROVIDER_KEYS)};
rl.on("line", (line) => {
  const message = JSON.parse(line);
  if (message.method === "initialize") {
    send({ jsonrpc: "2.0", id: message.id, result: { protocolVersion: 1, authMethods: [{ id: "login", name: "Log in" }] } });
    return;
  }
  if (message.method === "session/new") {
    send({ jsonrpc: "2.0", id: message.id, result: { sessionId: "s1" } });
    return;
  }
  if (message.method === "session/prompt") {
    const seen = {};
    for (const key of keys) seen[key] = Object.prototype.hasOwnProperty.call(process.env, key) ? process.env[key] : null;
    fs.writeFileSync(${JSON.stringify(proof)}, JSON.stringify(seen));
    send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "s1", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "ready" } } } });
    send({ jsonrpc: "2.0", id: message.id, result: { stopReason: "end_turn" } });
  }
});
`;
}

describe("LR-11 provider keys", () => {
  const source = productionSource();

  it("names no provider key in the runner or the cli", () => {
    expect(source.match(/[A-Z][A-Z0-9]*_API_KEY/g) ?? []).toEqual([]);
    const methodAt = source.indexOf("#openChild():");
    const openChild = source.slice(methodAt, source.indexOf("async #handshake", methodAt));
    expect(openChild).toContain("spawn(");
    expect(openChild).not.toMatch(/\benv\s*:/);
    fc.assert(
      fc.property(fc.constantFrom(...PROVIDER_KEYS), (name) => !source.includes(name) && !openChild.includes(name)),
    );
  });

  it("leaves the child env unchanged and does not log or store a provider key", async () => {
    const dir = mkdtempSync(join(tmpdir(), "lr11-"));
    const proof = join(dir, "seen.json");
    const script = join(dir, "child.cjs");
    writeFileSync(script, childScript(proof));
    const previous = new Map<string, string | undefined>(PROVIDER_KEYS.map((key) => [key, process.env[key]]));
    const record = process.env.VISUALIZER_ACP_RECORD;
    const sentinels = Object.fromEntries(PROVIDER_KEYS.map((key, index) => [key, `kept-${index}-value-xxxxxxxx`]));
    delete process.env.VISUALIZER_ACP_RECORD;
    for (const key of PROVIDER_KEYS) process.env[key] = sentinels[key];
    const log: LogEntry[] = [];
    const adapter = new AcpAdapter({ label: "Grok Build", command: process.execPath, args: [script] }, dir);
    const runner = new Runner(adapter, { log: (entry) => log.push(entry) });
    try {
      await runner.start();
      await runner.prompt("hello");
      const seen = JSON.parse(readFileSync(proof, "utf8")) as Record<string, string | null>;
      expect(seen).toEqual(sentinels);
      expect(adapter.checksSignIn).toBe(true);
      const dumped = JSON.stringify({ log, session: runner.session });
      fc.assert(
        fc.property(
          fc.constantFrom(...PROVIDER_KEYS),
          (name) => !dumped.includes(name) && !dumped.includes(sentinels[name] ?? ""),
        ),
      );
    } finally {
      await runner.stop();
      if (record === undefined) delete process.env.VISUALIZER_ACP_RECORD;
      else process.env.VISUALIZER_ACP_RECORD = record;
      for (const [key, value] of previous) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
