import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { journeyActions, journeyStage, journeyStatus, type JourneySnapshot } from "@p10ns11y/sdk";
import type { AcpUsage } from "../acp";
import type { Sink } from "../adapter";
import { JourneySession } from "./session";
import type { JourneyAdapter, JourneyAgentFactory } from "./si";

const PROMPT = "A sign-up sheet for the street's tool library: neighbours lend tools and see who has what";

const json = (v: unknown) => `\`\`\`json\n${JSON.stringify(v)}\n\`\`\``;

const SERVER = (title: string) => `import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
export function createApp() {
  return createServer((req, res) => {
    if (req.url === "/api/tools") { res.writeHead(200, { "content-type": "application/json" }); return res.end("[]"); }
    res.writeHead(200, { "content-type": "text/html" });
    res.end(${JSON.stringify(title)});
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 0);
  createApp().listen(port, "127.0.0.1", () => console.log("running at http://127.0.0.1:" + port + "/"));
}
`;

const TESTS = `import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../server.mjs";
const up = async () => { const s = createApp(); await new Promise((r) => s.listen(0, "127.0.0.1", r)); return s; };
test("lists tools", async () => { const s = await up(); const r = await fetch("http://127.0.0.1:" + s.address().port + "/api/tools"); assert.equal(r.status, 200); s.close(); });
test("serves the page", async () => { const s = await up(); const r = await fetch("http://127.0.0.1:" + s.address().port + "/"); assert.equal(r.status, 200); s.close(); });
test("one plus one", () => assert.equal(1 + 1, 2));
`;

/** Stands in for an ACP harness: answers each journey turn and, on build turns, writes files like SI would. */
class FakeSi implements JourneyAdapter {
  readonly capabilities = { label: "Fake SI", modes: ["full"] as const };
  readonly modes = ["default", "acceptEdits"];
  readonly asked: string[] = [];
  readonly setModes: string[] = [];
  private sink: Sink = () => undefined;
  constructor(
    private readonly cwd: string,
    private readonly onUsage: (u: AcpUsage) => void,
  ) {}
  async start(sink: Sink) {
    this.sink = sink;
  }
  async setMode(mode: string) {
    this.setModes.push(mode);
    return true;
  }
  private write(name: string, body: string) {
    mkdirSync(join(this.cwd, name, ".."), { recursive: true });
    writeFileSync(join(this.cwd, name), body);
  }
  private say(text: string) {
    this.sink({ type: "TEXT_MESSAGE_CONTENT", delta: text });
  }
  async prompt(text: string) {
    this.asked.push(text);
    this.onUsage({ inputTokens: 100, outputTokens: 20, totalTokens: 120 });
    // A write outside the folder is asked for once, and must be refused.
    if (text.includes("Stage 3, build"))
      this.sink({ type: "APPROVAL_REQUEST", requestId: "p1", kind: "edit", title: "Write /etc/hosts" });
    if (text.includes("Stage 1, understand"))
      return this.say(
        json({
          appName: "Tool Shelf",
          goal: "You want neighbours to lend tools and see who has what.",
          plan: ["List the tools", "Borrow one", "See who has it"],
          assumptions: [{ question: "Accounts?", assumed: "Name only", why: "Smallest choice." }],
          risks: [{ title: "Tools may not come back", why: "No reminders." }],
        }),
      );
    if (text.includes("sketch the architecture"))
      return this.say(
        json({
          nodes: [
            { id: "pages", label: "Pages", layer: "ui", files: ["public/index.html"] },
            {
              id: "api",
              label: "Server",
              layer: "runtime",
              files: ["server.mjs", "test/app.test.mjs", "package.json"],
            },
            { id: "store", label: "Tools file", layer: "infra", files: ["data/tools.json"] },
          ],
          edges: [{ from: "pages", to: "api", label: "fetch" }],
          futures: [
            { title: "Now", adds: [], cost: "nothing", risk: "one file" },
            { title: "Reminders", adds: ["mail"], cost: "a mail account", risk: "spam" },
            { title: "Deposits", adds: ["payments"], cost: "a provider", risk: "money moves" },
          ],
          note: "One process keeps it simple.",
        }),
      );
    if (text.includes("draw the main flow"))
      return this.say(
        json({
          initial: "browsing",
          states: [
            { id: "browsing", label: "Tools", screen: "#list" },
            { id: "borrowing", label: "Borrow", screen: "#borrow" },
            { id: "done", label: "Borrowed", screen: "#done", final: true },
          ],
          edges: [
            { from: "browsing", to: "borrowing", event: "PICK" },
            { from: "borrowing", to: "done", event: "CONFIRM" },
          ],
          gaps: [],
        }),
      );
    if (text.includes("propose three visual looks")) {
      const look = (name: string) => ({
        name,
        mood: "Plain and calm for a street.",
        tokens: {
          bg: "oklch(0.97 0.02 85)",
          surface: "oklch(0.99 0.01 85)",
          ink: "oklch(0.25 0.02 60)",
          muted: "oklch(0.5 0.03 60)",
          accent: "oklch(0.45 0.12 45)",
          accentInk: "oklch(0.98 0.01 85)",
          line: "oklch(0.88 0.03 80)",
          radius: 10,
          font: "sans",
          display: "serif",
        },
      });
      return this.say(json({ designs: [look("Shed"), look("Garden"), look("Night")], pick: 0, why: "Warm." }));
    }
    if (text.includes("Stage 3, build")) {
      // First write forgets the <h1>: the runner's check must send it back.
      this.write(
        "package.json",
        JSON.stringify({ type: "module", scripts: { start: "node server.mjs", test: "node --test" } }),
      );
      this.write("server.mjs", SERVER("<p>Tool Shelf</p>"));
      this.write("test/app.test.mjs", TESTS);
      return this.say("Wrote the app.");
    }
    if (text.startsWith("The runner's check failed")) {
      this.write("server.mjs", SERVER("<h1>Tool Shelf</h1>"));
      return this.say("Added the heading.");
    }
    if (text.includes("asks for a change")) {
      this.write("server.mjs", SERVER("<h1>Tool Shelf for Elm Street</h1>"));
      return this.say("Renamed it.");
    }
    if (text.startsWith("Review"))
      return this.say(json({ verdict: "concern", notes: [{ title: "No return date", why: "Borrowers forget." }] }));
    return this.say("Tools go back on the shelf when returned.");
  }
  answer() {}
  async stop() {}
}

function until(session: JourneySession, ok: (s: JourneySnapshot) => boolean, ms = 30_000): Promise<JourneySnapshot> {
  return new Promise((resolve, reject) => {
    if (ok(session.snap)) return resolve(session.snap);
    const timer = setTimeout(() => {
      off();
      reject(new Error(`timed out in ${session.snap.phase}: ${session.snap.error ?? ""}`));
    }, ms);
    const off = session.subscribe(() => {
      if (ok(session.snap)) {
        clearTimeout(timer);
        off();
        resolve(session.snap);
      }
    });
  });
}

describe("JourneySession", () => {
  let session: JourneySession | undefined;
  afterEach(async () => {
    await session?.stop();
    session = undefined;
  });

  it("goes from one prompt to a running app SI wrote, fixes what the check finds, and only finishing waits", async () => {
    const data = mkdtempSync(join(tmpdir(), "journey-"));
    let fake: FakeSi | undefined;
    const factory: JourneyAgentFactory = (cwd, onUsage) => {
      fake = new FakeSi(cwd, onUsage);
      return { adapter: fake, label: "Fake SI", mcp: ["visualizer"] };
    };
    session = new JourneySession({ root: join(data, "journeys"), runs: { dataDir: data }, paceMs: 0, si: factory });
    void session.start(PROMPT);

    const live = await until(session, (s) => Boolean(s.approval));
    expect(live.brief?.appName).toBe("Tool Shelf");
    expect(live.flow?.states.map((s) => s.id)).toEqual(["browsing", "borrowing", "done"]);
    expect(live.designs?.map((d) => d.id)).toEqual(["d1", "d2", "d3"]);
    expect(Object.values(live.made).every((m) => m.by === "si")).toBe(true);
    expect(live.made.app?.note).toMatch(/1 fix round/);
    expect(live.check).toMatchObject({ ok: true, passed: 3, failed: 0 });
    expect(live.si.tokens.total).toBeGreaterThan(0);
    expect(live.si.simulated).toBe(false);
    expect(live.decisions.some((d) => d.title.includes("/etc/hosts") && d.verdict === "reject")).toBe(true);
    expect(fake?.setModes).toContain("acceptEdits");
    expect(journeyStage(live)).toBe("run");
    expect(
      journeyActions(live)
        .filter((a) => a.primary)
        .map((a) => a.id),
    ).toEqual(["finish"]);
    expect(journeyStatus(live)).toMatch(/running/);
    const page = await (await fetch(live.app?.url ?? "")).text();
    expect(page).toBe("<h1>Tool Shelf</h1>");

    // SI's review lands later, beside the work.
    await until(session, (s) => s.risks.some((r) => r.title === "No return date"));

    // A change: SI edits, the runner checks and restarts on the same address.
    const before = session.snap.app;
    expect(await session.act("change", "Name it for Elm Street")).toEqual({ ok: true });
    expect(session.snap.app?.url).toBe(before?.url);
    expect(await (await fetch(session.snap.app?.url ?? "")).text()).toMatch(/Elm Street/);
    expect(session.snap.revisions.at(-1)?.changed).toEqual(["server.mjs"]);
    expect(session.snap.app?.restarts).toBe((before?.restarts ?? 0) + 1);

    const asked = await session.act("ask", "What happens when a tool comes back?");
    expect(asked).toMatchObject({ ok: true, reply: expect.stringMatching(/shelf/) });

    expect(await session.act("finish", undefined)).toEqual({ ok: true });
    expect(session.snap.phase).toBe("shipped");
    expect(session.snap.shipped?.commit).toMatch(/^[0-9a-f]{7,}$/);
    expect(existsSync(join(data, "runs", `journey-${session.id}`, "si.json"))).toBe(true);
    expect(readFileSync(join(data, "runs", `journey-${session.id}`, "brief.json"), "utf8")).toMatch(/Tool Shelf/);
  }, 60_000);

  it("stops and says why when there is no SI, and makes nothing", async () => {
    const data = mkdtempSync(join(tmpdir(), "journey-"));
    session = new JourneySession({ root: join(data, "journeys"), paceMs: 0, siOff: "VISUALIZER_JOURNEY_SI=off" });
    await session.start(PROMPT);
    expect(session.snap.phase).toBe("failed");
    expect(session.snap.error).toMatch(/SI is off \(VISUALIZER_JOURNEY_SI=off\)/);
    expect(session.snap.brief).toBeUndefined();
    expect(session.snap.files).toEqual([]);
    expect(journeyStatus(session.snap)).toMatch(/^Stopped: SI is off/);
    expect(journeyActions(session.snap)[0]).toMatchObject({ id: "retry", primary: true });
  });

  it("stops and says why when the harness cannot start a session", async () => {
    const data = mkdtempSync(join(tmpdir(), "journey-"));
    const factory: JourneyAgentFactory = () => ({
      adapter: {
        capabilities: { label: "Broken", modes: ["full"] },
        start: async () => {
          throw new Error("Authentication required");
        },
        prompt: async () => undefined,
        answer: () => undefined,
        stop: async () => undefined,
      },
      label: "Broken",
      mcp: [],
    });
    session = new JourneySession({ root: join(data, "journeys"), paceMs: 0, si: factory });
    await session.start(PROMPT);
    expect(session.snap.error).toBe("SI could not connect: Authentication required");
    expect(session.snap.si.state).toBe("unavailable");
  });
});
