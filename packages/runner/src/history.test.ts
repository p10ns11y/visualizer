import { createServer, request as httpRequest, type Server } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ADMIT_BYTE_CAP, dayKey, historyLineSchema, mapRunnerLines } from "@p10ns11y/sdk";
import fc from "fast-check";
import { ACP_SESSION } from "./acp-session.fixture";
import { checkRequest } from "./guard";
import {
  admitPin,
  appendHistoryLine,
  collectHistory,
  historyMonthFile,
  inclusiveDays,
  isDay,
  monthsOverlapping,
  pinsFile,
  readRunnerFiles,
  readThread,
  resolveDataDir,
  savePin,
  shiftDay,
  withinHistoryRange,
} from "./history";
import { ReplayAdapter } from "./replay";
import { createRunnerRoutes, type RunnerRoutes } from "./server";

const tokenName = ["TEST", "TOKEN"].join("_");

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "visualizer-history-"));
}

function line(at: string, frame: Record<string, unknown>, speaker = "Replay") {
  return { v: 1 as const, at, threadId: "replay-1", runId: "run-1", agent: "replay", speaker, frame };
}

function letters(min: number, max: number) {
  return fc
    .array(fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz0123456789".split("")), { minLength: min, maxLength: max })
    .map((chars) => chars.join(""));
}

describe("history paths", () => {
  it("honors VISUALIZER_DATA_DIR, XDG_DATA_HOME, and the platform folders", () => {
    const home = join(tmpdir(), "vz-h", "place");
    expect(
      resolveDataDir(
        { VISUALIZER_DATA_DIR: join(tmpdir(), "vz-override"), XDG_DATA_HOME: join(tmpdir(), "xdg") },
        "linux",
        home,
      ),
    ).toBe(join(tmpdir(), "vz-override"));
    expect(resolveDataDir({ XDG_DATA_HOME: join(tmpdir(), "xdg") }, "linux", home)).toBe(
      join(tmpdir(), "xdg", "visualizer"),
    );
    expect(resolveDataDir({}, "linux", home)).toBe(join(home, ".local", "share", "visualizer"));
    expect(resolveDataDir({}, "darwin", home)).toBe(join(home, "Library", "Application Support", "visualizer"));
    expect(resolveDataDir({ LOCALAPPDATA: join(tmpdir(), "local-app") }, "win32", home)).toBe(
      join(tmpdir(), "local-app", "visualizer"),
    );
  });

  it("rolls a UTC month boundary into the next file and still finds the Stockholm day", async () => {
    const dataDir = tempDir();
    const evening = "2026-01-31T23:30:00.000Z";
    const morning = "2026-02-01T00:30:00.000Z";
    expect(
      await appendHistoryLine(line(evening, { type: "PERSON_PROMPT", text: "late", imageCount: 0 }), {
        dataDir,
        env: {},
        home: join(tmpdir(), "vz-h", "place"),
        username: "patron",
      }),
    ).toBe("written");
    expect(
      await appendHistoryLine(line(morning, { type: "PERSON_PROMPT", text: "next", imageCount: 0 }), {
        dataDir,
        env: {},
        home: join(tmpdir(), "vz-h", "place"),
        username: "patron",
      }),
    ).toBe("written");
    expect(readFileSync(historyMonthFile(dataDir, evening), "utf8")).toContain("late");
    expect(readFileSync(historyMonthFile(dataDir, morning), "utf8")).toContain("next");
    expect(readFileSync(historyMonthFile(dataDir, evening), "utf8")).not.toContain("next");
    const february = collectHistory({ from: "2026-02-01", to: "2026-02-01" }, { dataDir, env: {} });
    expect(february.days["2026-02-01"]?.map((event) => event.summary)).toEqual(["late", "next"]);
    expect(monthsOverlapping("2026-02-01", "2026-02-01").start).toBe("2026-01");
    expect(collectHistory({ from: "2026-01-31", to: "2026-01-31" }, { dataDir, env: {} }).days).toEqual({});
  });
});

describe("history redact and admit", () => {
  const home = join(tmpdir(), "vz-h", "patron");
  const username = "patron";
  const host = "workstation-alpha";
  const token = "t".repeat(32);

  function options(dataDir: string, log?: (entry: { msg: string; detail?: string }) => void) {
    return { dataDir, env: { [tokenName]: token }, home, username, hosts: { [host]: "laptop-1" as const }, log };
  }

  it("writes only admitted bytes, with secrets, home paths, user names and host names removed", async () => {
    const dataDir = tempDir();
    const text = `see ${token} at ${home}/notes by ${username} on ${host} Authorization: Bearer ${token}`;
    const result = await appendHistoryLine(
      line("2026-12-16T23:30:00.000Z", { type: "PERSON_PROMPT", text, imageCount: 1 }, "person"),
      options(dataDir),
    );
    expect(result).toBe("written");
    const raw = readFileSync(historyMonthFile(dataDir, "2026-12-16T23:30:00.000Z"), "utf8").trim();
    expect(raw.startsWith('{"v":1,"at":"')).toBe(true);
    expect(raw).not.toContain(token);
    expect(raw).not.toContain(home);
    expect(raw).not.toContain(username);
    expect(raw).not.toContain(host);
    expect(raw).toContain("[redacted]");
    expect(raw).toContain("~/notes");
    expect(raw).toContain("<user>");
    expect(raw).toContain("laptop-1");
    expect(raw).toContain('"speaker":"person"');
    expect(raw).toContain('"imageCount":1');
    const parsed = historyLineSchema.parse(JSON.parse(raw));
    expect(mapRunnerLines([parsed]).events[0]).toMatchObject({
      actor: "person",
      kind: "session",
      summary: expect.stringContaining("[1 images]"),
    });
    expect(dayKey(parsed.at)).toBe("2026-12-17");
  });

  it("logs runner.rejected and does not write a line that fails admit", async () => {
    const dataDir = tempDir();
    const log: { msg: string }[] = [];
    const rejected = await appendHistoryLine(
      { ...line("2026-12-01T00:00:00.000Z", { type: "PERSON_PROMPT", text: "no", imageCount: 0 }), v: 2 },
      options(dataDir, (entry) => log.push(entry)),
    );
    expect(rejected).toBe("rejected");
    expect(log.map((entry) => entry.msg)).toEqual(["runner.rejected"]);
    expect(() => readdirSync(join(dataDir, "history"))).toThrow();
    const huge = await appendHistoryLine(
      line("2026-12-01T00:00:00.000Z", { type: "PERSON_PROMPT", text: "z".repeat(ADMIT_BYTE_CAP), imageCount: 0 }),
      options(dataDir, (entry) => log.push(entry)),
    );
    expect(huge).toBe("rejected");
    expect(log.filter((entry) => entry.msg === "runner.rejected").length).toBeGreaterThan(1);
    expect(() => readdirSync(join(dataDir, "history"))).toThrow();
  });

  it("logs history.write_failed and leaves the session caller with a result", async () => {
    const dataDir = tempDir();
    const blocker = join(dataDir, "not-a-directory");
    writeFileSync(blocker, "x");
    const log: { msg: string }[] = [];
    const result = await appendHistoryLine(
      line("2026-12-01T00:00:00.000Z", { type: "PERSON_PROMPT", text: "kept", imageCount: 0 }),
      options(blocker, (entry) => log.push(entry)),
    );
    expect(result).toBe("failed");
    expect(log.map((entry) => entry.msg)).toEqual(["history.write_failed"]);
  });

  it("keeps every admitted line free of planted secrets and finds it on its Stockholm day", async () => {
    await fc.assert(
      fc.asyncProperty(
        letters(8, 16),
        letters(8, 12),
        letters(8, 12),
        fc.string({ maxLength: 24 }),
        fc.integer({ min: Date.parse("2024-06-01T00:00:00Z"), max: Date.parse("2027-06-01T00:00:00Z") }),
        fc.boolean(),
        async (secret, userName, hostName, prose, ms, huge) => {
          const at = new Date(ms).toISOString();
          const bag: Record<string, string> = {};
          for (const part of new Intl.DateTimeFormat("en-GB", {
            timeZone: "Europe/Stockholm",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).formatToParts(new Date(ms))) {
            if (part.type !== "literal") bag[part.type] = part.value;
          }
          expect(dayKey(at)).toBe(`${bag.year}-${bag.month}-${bag.day}`);
          const dataDir = tempDir();
          const plantedUser = `usr${userName}`;
          const plantedHome = join(tmpdir(), "vz-h", userName);
          const plantedHost = `host-${hostName}`;
          const planted = `sek${secret}${"x".repeat(20)}`;
          const log: { msg: string }[] = [];
          const opts = {
            dataDir,
            env: { [tokenName]: planted },
            home: plantedHome,
            username: plantedUser,
            hosts: { [plantedHost]: "laptop-2" as const },
            log: (entry: { msg: string }) => log.push(entry),
          };
          if (huge) {
            const rejected = await appendHistoryLine(
              line(at, { type: "PERSON_PROMPT", text: "z".repeat(ADMIT_BYTE_CAP), imageCount: 0 }),
              opts,
            );
            return rejected === "rejected" && log.some((entry) => entry.msg === "runner.rejected") && !exists(dataDir);
          }
          const frame = {
            type: "PERSON_PROMPT",
            text: `${prose} ${planted} ${plantedHome}/notes ${plantedUser} ${plantedHost}`,
            imageCount: 0,
          };
          const written = await appendHistoryLine(line(at, frame, "person"), opts);
          if (written !== "written") return false;
          const raw = readFileSync(historyMonthFile(dataDir, at), "utf8").trim();
          if (
            raw.includes(planted) ||
            raw.includes(plantedHome) ||
            raw.includes(plantedUser) ||
            raw.includes(plantedHost)
          )
            return false;
          const parsed = historyLineSchema.safeParse(JSON.parse(raw));
          if (!parsed.success) return false;
          const read = readRunnerFiles(dataDir, { from: dayKey(at), to: dayKey(at) });
          const again = mapRunnerLines([parsed.data]);
          if (JSON.stringify(read.events) !== JSON.stringify(again.events)) return false;
          const body = JSON.stringify(read.events);
          return (
            !body.includes(planted) &&
            !body.includes(plantedHome) &&
            !body.includes(plantedUser) &&
            !body.includes(plantedHost)
          );
        },
      ),
      { numRuns: 30 },
    );
  });
});

function exists(dataDir: string): boolean {
  try {
    readdirSync(join(dataDir, "history"));
    return true;
  } catch {
    return false;
  }
}

describe("history sources", () => {
  it("returns partial for a missing or broken source and does not change the file", () => {
    const dataDir = tempDir();
    const root = tempDir();
    const identity = { env: {}, home: join(tmpdir(), "vz-h", "patron"), username: "patron" };
    const missing = collectHistory(
      { from: "2026-12-01", to: "2026-12-02" },
      {
        dataDir,
        ...identity,
        decisionsPath: join(root, "missing.md"),
        pulsesPath: join(root, "missing.json"),
        notesPath: join(root, "missing.txt"),
      },
    );
    expect(missing.days).toEqual({});
    expect(missing.partial.map((item) => item.source).sort()).toEqual(["decision", "note", "pulse", "runner"]);
    const notes = join(root, "notes.txt");
    const decisions = join(root, "decisions.md");
    const pulses = join(root, "pulses.json");
    writeFileSync(notes, "[2026-12-17 00:30] [NOTE] Night desk\n");
    writeFileSync(
      decisions,
      "| key | date | kind | fact or decision | source | status | supersedes |\n| --- | --- | --- | --- | --- | --- | --- |\n| D-1 | 2026-12-01 | decision | Keep the history log append-only | ledger/row.md | user-stated | |\n",
    );
    writeFileSync(
      pulses,
      JSON.stringify({
        format: "pulse-pack-v1",
        host: "mac-mini",
        traces: [
          {
            nat_key: "mem-9",
            snippet: "A made up pulse",
            source: "notes/sample.md",
            time: "2026-12-02T10:00:00Z",
            lock: "open",
            status: "unknown",
          },
        ],
      }),
    );
    const before = [notes, decisions, pulses].map((file) => readFileSync(file));
    const read = collectHistory(
      { from: "2026-12-01", to: "2026-12-17" },
      {
        dataDir: join(root, "empty-history"),
        ...identity,
        decisionsPath: decisions,
        pulsesPath: pulses,
        notesPath: notes,
      },
    );
    mkdirSync(join(root, "empty-history", "history"), { recursive: true });
    const present = collectHistory(
      { from: "2026-12-01", to: "2026-12-17" },
      {
        dataDir: join(root, "empty-history"),
        ...identity,
        decisionsPath: decisions,
        pulsesPath: pulses,
        notesPath: notes,
      },
    );
    expect(present.partial).toEqual([]);
    expect(present.days["2026-12-17"]?.[0]).toMatchObject({ source: "note", title: "Night desk" });
    expect(present.days["2026-12-17"]?.[0]?.actor).toBeUndefined();
    expect(present.days["2026-12-01"]?.[0]).toMatchObject({ source: "decision", id: "decision:D-1" });
    expect(present.days["2026-12-02"]?.[0]).toMatchObject({ source: "pulse", host: "mac-mini" });
    expect([notes, decisions, pulses].map((file) => readFileSync(file))).toEqual(before);
    expect(read.partial.some((item) => item.source === "runner")).toBe(true);
    writeFileSync(pulses, "{");
    expect(
      collectHistory(
        { from: "2026-12-01", to: "2026-12-02", source: "pulse" },
        { dataDir, ...identity, pulsesPath: pulses },
      ).partial,
    ).toEqual([{ source: "pulse", reason: "pulse pack is not JSON" }]);
    expect(
      collectHistory({ from: "2026-12-01", to: "2026-12-02", source: "board" }, { dataDir, ...identity }).partial,
    ).toEqual([{ source: "board", reason: "that source is not read by this route" }]);
    const hidden = collectHistory(
      { from: "2026-12-01", to: "2026-12-02", source: "../secret" },
      { dataDir, ...identity },
    );
    expect(JSON.stringify(hidden.partial)).not.toContain("secret");
    expect(hidden.partial.every((item) => isPlain(item.reason))).toBe(true);
    writeFileSync(pinsFile(dataDir), `{ ${root}`);
    const broken = collectHistory({ from: "2026-12-01", to: "2026-12-02", source: "runner" }, { dataDir, ...identity });
    expect(broken.partial.map((item) => item.reason)).toEqual(["history is missing", "pins could not be read"]);
    expect(JSON.stringify(broken.partial)).not.toContain(root);
  });
});

function isPlain(reason: string): boolean {
  return reason.length > 0 && reason.length <= 80 && !/[/\\~]/.test(reason) && reason === reason.toLowerCase();
}

describe("history range, pins and thread pages", () => {
  it("counts inclusive days and stops after 62", () => {
    expect(inclusiveDays("2026-01-01", "2026-03-03")).toBe(62);
    expect(withinHistoryRange("2026-01-01", "2026-03-03")).toBe(true);
    expect(inclusiveDays("2026-01-01", "2026-03-04")).toBe(63);
    expect(withinHistoryRange("2026-01-01", "2026-03-04")).toBe(false);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 800 }), fc.integer({ min: 0, max: 120 }), (start, span) => {
        const from = shiftDay("2020-01-01", start);
        const to = shiftDay(from, span);
        return inclusiveDays(from, to) === span + 1 && withinHistoryRange(from, to) === span <= 61;
      }),
    );
  });

  it("stores a pin under the data dir and marks the event", async () => {
    const dataDir = tempDir();
    const home = join(tmpdir(), "vz-h", "patron");
    const at = "2026-12-10T12:00:00.000Z";
    const id = `runner:thread-a:person:${at}`;
    expect(
      await appendHistoryLine(
        {
          v: 1,
          at,
          threadId: "thread-a",
          runId: "run-a",
          agent: "grok-4-7",
          harness: "grok-4-7",
          speaker: "person",
          frame: { type: "PERSON_PROMPT", text: "one", imageCount: 0 },
        },
        { dataDir, env: { VISUALIZER_DATA_DIR: dataDir }, home, username: "patron" },
      ),
    ).toBe("written");
    expect(savePin(dataDir, id, true)).toBe("written");
    expect(readFileSync(pinsFile(dataDir), "utf8")).toContain(id);
    expect(pinsFile(dataDir).startsWith(dataDir)).toBe(true);
    const listed = collectHistory(
      { from: "2026-12-10", to: "2026-12-10" },
      { dataDir, env: {}, home, username: "patron" },
    );
    expect(listed.days["2026-12-10"]?.[0]).toMatchObject({
      id,
      pinned: true,
      important: true,
      agent: "grok-4-7",
      harness: "grok-4-7",
      importantWhy: ["pinned"],
    });
    expect(savePin(dataDir, id, false)).toBe("written");
    expect(readFileSync(pinsFile(dataDir), "utf8")).not.toContain(id);
    const cleared = collectHistory(
      { from: "2026-12-10", to: "2026-12-10" },
      { dataDir, env: {}, home, username: "patron" },
    );
    expect(cleared.days["2026-12-10"]?.[0]).toMatchObject({ pinned: false, important: false });
    const rejected = await admitPin(new TextEncoder().encode(`{"id":"${join(dataDir, "nope")}","pinned":true}`));
    expect(rejected.ok).toBe(false);
    expect(readFileSync(pinsFile(dataDir), "utf8")).not.toContain("nope");
  });

  it("pages one thread and leaves the cursor turn behind", async () => {
    const dataDir = tempDir();
    const home = join(tmpdir(), "vz-h", "patron");
    const opts = { dataDir, env: {}, home, username: "patron" };
    for (const [index, text] of ["one", "two", "three"].entries()) {
      const at = `2026-12-1${index}T12:00:00.000Z`;
      expect(
        await appendHistoryLine(
          {
            v: 1,
            at,
            threadId: "thread-a",
            runId: "run-a",
            agent: "replay",
            speaker: "person",
            frame: { type: "PERSON_PROMPT", text, imageCount: 0 },
          },
          opts,
        ),
      ).toBe("written");
    }
    const first = readThread("thread-a", undefined, opts, 2);
    expect(first.turns.map((turn) => turn.events[0]?.summary)).toEqual(["one", "two"]);
    expect(first.next).toBe(first.turns[1]?.id);
    const second = readThread("thread-a", first.next, opts, 2);
    expect(second.turns.map((turn) => turn.events[0]?.summary)).toEqual(["three"]);
    expect(second.next).toBeUndefined();
    expect(readThread("thread-a", "missing-cursor", opts).partial.map((item) => item.reason)).toContain(
      "cursor is not in this thread",
    );
    expect(readThread("../thread-a", undefined, opts)).toEqual({
      id: "",
      turns: [],
      partial: [{ source: "runner", reason: "thread is missing" }],
    });
  });
});

describe("GET /runner/history", () => {
  let server: Server;
  let routes: RunnerRoutes;
  let port = 0;
  let dataDir = "";
  const logs: { msg: string }[] = [];
  const home = join(tmpdir(), "vz-h", "patron");
  const username = "patron";
  const host = "workstation-alpha";
  const token = "u".repeat(32);
  const image = "IMGDATA0123456789abcd";

  beforeAll(async () => {
    dataDir = tempDir();
    routes = createRunnerRoutes({ replay: () => new ReplayAdapter([...ACP_SESSION]) }, (entry) => logs.push(entry), {
      history: { dataDir, env: { [tokenName]: token }, home, username, hosts: { [host]: "laptop-1" } },
    });
    server = createServer(async (req, res) => {
      const verdict = checkRequest(
        {
          method: req.method ?? "GET",
          host: req.headers.host,
          origin: req.headers.origin,
          fetchSite: req.headers["sec-fetch-site"] as string | undefined,
          contentType: req.headers["content-type"],
        },
        port,
      );
      if (!verdict.ok) {
        res.writeHead(verdict.status).end(verdict.reason);
        return;
      }
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (!(await routes.handle(req, res, url.pathname))) res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await routes.close();
    await new Promise((resolve) => server.close(resolve));
  });

  function call(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<{ status: number; body: string }> {
    return new Promise((resolve, reject) => {
      const req = httpRequest(
        {
          hostname: "127.0.0.1",
          port,
          method,
          path,
          headers: { "content-type": "application/json", origin: `http://127.0.0.1:${port}`, ...headers },
        },
        (res) => {
          let text = "";
          res.on("data", (chunk: Buffer) => (text += chunk.toString()));
          res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text }));
        },
      );
      req.on("error", reject);
      if (body !== undefined) req.write(JSON.stringify(body));
      req.end();
    });
  }

  it("buckets an accepted person prompt on loopback and refuses a foreign Host", async () => {
    expect(isDay("2026-02-31")).toBe(false);
    expect((await call("GET", "/runner/history?from=2026-13-01&to=2026-12-01")).status).toBe(400);
    expect((await call("POST", "/runner/start", { agent: "replay" })).status).toBe(200);
    const prompt = `see ${token} at ${home}/notes by ${username} on ${host}`;
    expect(
      (await call("POST", "/runner/prompt", { text: prompt, images: [{ mimeType: "image/png", data: image }] })).status,
    ).toBe(202);
    const start = Date.now();
    while (routes.runner?.session.approvals[0]?.state !== "pending") {
      if (Date.now() - start > 1000) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect((await call("POST", "/runner/answer", { requestId: "perm-7", allow: true })).status).toBe(200);
    const finished = Date.now();
    while (routes.runner?.session.status !== "finished") {
      if (Date.now() - finished > 1000) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const marker = "marker-not-a-source";
    const today = dayKey(new Date().toISOString());
    const listed = await call(
      "GET",
      `/runner/history?from=${shiftDay(today, -7)}&to=${shiftDay(today, 7)}&path=${marker}&file=${marker}`,
    );
    const files = readdirSync(join(dataDir, "history"));
    const raw = files.map((name) => readFileSync(join(dataDir, "history", name), "utf8")).join("\n");
    expect(raw).toContain('"speaker":"person"');
    expect(raw).toContain('"imageCount":1');
    expect(raw).not.toContain(token);
    expect(raw).not.toContain(home);
    expect(raw).not.toContain(username);
    expect(raw).not.toContain(host);
    expect(raw).not.toContain(image);
    expect(listed.status).toBe(200);
    expect(listed.body).not.toContain(marker);
    const body = JSON.parse(listed.body) as {
      days: Record<
        string,
        { actor?: string; kind: string; summary?: string; agent?: string; harness?: string; pinned?: boolean }[]
      >;
      partial: { source: string; reason: string }[];
    };
    const events = Object.values(body.days).flat();
    expect(
      events.some(
        (event) =>
          event.actor === "person" &&
          event.kind === "session" &&
          event.agent === "replay" &&
          event.harness === undefined &&
          event.pinned === false,
      ),
    ).toBe(true);
    expect(events.find((event) => event.kind === "approval")?.summary).toContain("lane: human");
    expect(events.find((event) => event.kind === "approval")?.summary).toContain("reason:");
    expect(body.partial.map((item) => item.source).sort()).toEqual(["decision", "note", "pulse"]);
    expect(body.partial.every((item) => isPlain(item.reason))).toBe(true);
    const foreign = await call("GET", "/runner/history?from=2026-01-01&to=2026-01-02", undefined, {
      host: `evil.example:${port}`,
    });
    expect(foreign.status).toBe(421);
  });

  it("refuses a span past 62 days, a foreign host, and a pin that fails admit", async () => {
    expect((await call("GET", "/runner/history?from=2026-01-01&to=2026-03-03")).status).toBe(200);
    expect((await call("GET", "/runner/history?from=2026-01-01&to=2026-03-04")).status).toBe(400);
    const foreignThread = await call("GET", "/runner/history/thread?id=replay-1", undefined, {
      host: `evil.example:${port}`,
    });
    expect(foreignThread.status).toBe(421);
    const foreignPin = await call(
      "POST",
      "/runner/history/pin",
      { id: "runner:replay-1:person:x", pinned: true },
      { host: `evil.example:${port}` },
    );
    expect(foreignPin.status).toBe(421);
    expect(() => readFileSync(pinsFile(dataDir), "utf8")).toThrow();
    const before = logs.length;
    const rejected = await call("POST", "/runner/history/pin", { id: "../pins.json", pinned: true });
    expect(rejected.status).toBe(400);
    expect(logs.slice(before).map((entry) => entry.msg)).toContain("runner.rejected");
    expect(() => readFileSync(pinsFile(dataDir), "utf8")).toThrow();
    const thread = await call("GET", "/runner/history/thread?id=replay-1");
    expect(thread.status).toBe(200);
    const page = JSON.parse(thread.body) as {
      id: string;
      turns: { events: { actor?: string; pinned?: boolean; id: string }[] }[];
      partial: { reason: string }[];
    };
    expect(page.id).toBe("replay-1");
    const person = page.turns.flatMap((turn) => turn.events).find((event) => event.actor === "person");
    expect(person?.id.startsWith("runner:replay-1:person:")).toBe(true);
    const pinned = await call("POST", "/runner/history/pin", { id: person?.id, pinned: true });
    expect(pinned.status).toBe(200);
    expect(JSON.parse(pinned.body)).toEqual({ id: person?.id, pinned: true });
    expect(readFileSync(pinsFile(dataDir), "utf8")).toContain(person?.id);
    const again = JSON.parse((await call("GET", "/runner/history/thread?id=replay-1")).body) as {
      turns: { events: { id: string; pinned?: boolean; important?: boolean; importantWhy?: string[] }[] }[];
    };
    const marked = again.turns.flatMap((turn) => turn.events).find((event) => event.id === person?.id);
    expect(marked).toMatchObject({ pinned: true, important: true, importantWhy: ["pinned"] });
    const cleared = await call("POST", "/runner/history/pin", { id: person?.id, pinned: false });
    expect(cleared.status).toBe(200);
    expect(readFileSync(pinsFile(dataDir), "utf8")).not.toContain(person?.id);
    const missing = await call("GET", "/runner/history/thread");
    expect(missing.status).toBe(400);
    const badCursor = JSON.parse((await call("GET", "/runner/history/thread?id=replay-1&cursor=not-a-turn")).body) as {
      turns: unknown[];
      partial: { reason: string }[];
    };
    expect(badCursor.turns).toEqual([]);
    expect(badCursor.partial.map((item) => item.reason)).toContain("cursor is not in this thread");
    expect(JSON.stringify(badCursor.partial)).not.toContain("not-a-turn");
  });
});
