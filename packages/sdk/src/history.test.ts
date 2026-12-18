import fc from "fast-check";
import { mapBoardProjects as boardFromPackage } from "./index";
import {
  dayKey,
  historyEventSchema,
  mapBoardProjects,
  mapDecisionMarkdown,
  mapDecisionRecordLog,
  mapNotes,
  mapPulsePack,
  mapRunnerLines,
  stockholmLocalToUtc,
  type HistoryEvent,
  type HistoryLine,
  type HistoryRead,
} from "./history";

function lastSunday(year: number, monthIndex: number): number {
  const last = new Date(Date.UTC(year, monthIndex + 1, 0));
  return last.getUTCDate() - last.getUTCDay();
}

function euOffsetHours(ms: number): number {
  const year = new Date(ms).getUTCFullYear();
  const start = Date.UTC(year, 2, lastSunday(year, 2), 1, 0, 0);
  const end = Date.UTC(year, 9, lastSunday(year, 9), 1, 0, 0);
  return ms >= start && ms < end ? 2 : 1;
}

function independentDay(ms: number): string {
  const shifted = new Date(ms + euOffsetHours(ms) * 3_600_000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function assertSchema(read: HistoryRead): void {
  for (const event of read.events) {
    expect(historyEventSchema.safeParse(event).success).toBe(true);
    expect(event.id.startsWith(`${event.source}:`)).toBe(true);
  }
}

const decisionRow = {
  key: "D-1",
  date: "2026-12-01",
  kind: "decision",
  fact: "Keep the history log append-only",
  source: "ledger/row.md",
  status: "user-stated",
  supersedes: "D-0",
};

const decisionMarkdown = `| key | date | kind | fact or decision | source | status | supersedes |
| --- | --- | --- | --- | --- | --- | --- |
| D-1 | 2026-12-01 | decision | Keep the history log append-only | ledger/row.md | user-stated | D-0 |
`;

describe("dayKey", () => {
  it("puts late UTC evenings on the next Stockholm date", () => {
    expect(dayKey("2026-10-24T22:30:00Z")).toBe("2026-10-25");
    expect(dayKey("2026-12-16T23:30:00Z")).toBe("2026-12-17");
  });

  it("stays on the same Stockholm date across both DST changes", () => {
    expect(dayKey("2026-03-29T00:30:00Z")).toBe("2026-03-29");
    expect(dayKey("2026-03-29T01:30:00Z")).toBe("2026-03-29");
    expect(dayKey("2026-10-25T00:30:00Z")).toBe("2026-10-25");
    expect(dayKey("2026-10-25T01:30:00Z")).toBe("2026-10-25");
    for (const start of ["2026-03-28T00:00:00Z", "2026-10-24T00:00:00Z"]) {
      let ms = Date.parse(start);
      const end = ms + 3 * 86_400_000;
      let previous = dayKey(new Date(ms).toISOString());
      while (ms < end) {
        const key = dayKey(new Date(ms).toISOString());
        expect(key).toBe(independentDay(ms));
        expect(key >= previous).toBe(true);
        previous = key;
        ms += 15 * 60_000;
      }
    }
  });

  it("matches the EU civil date, is monotonic, and changes only at Stockholm midnight", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: Date.parse("2024-01-01T00:00:00Z"), max: Date.parse("2032-01-01T00:00:00Z") }),
        fc.integer({ min: 0, max: 40 * 86_400_000 }),
        (ms, delta) => {
          const later = ms + delta;
          const first = dayKey(new Date(ms).toISOString());
          const second = dayKey(new Date(later).toISOString());
          if (first !== independentDay(ms) || second !== independentDay(later) || first > second) return false;
          if (ms >= 1000 && first !== dayKey(new Date(ms - 1000).toISOString())) {
            const shifted = new Date(ms + euOffsetHours(ms) * 3_600_000);
            if (shifted.getUTCHours() !== 0 || shifted.getUTCMinutes() !== 0 || shifted.getUTCSeconds() !== 0)
              return false;
          }
          return true;
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe("history adapters", () => {
  it("maps a board project without reading a server copy", () => {
    const read = mapBoardProjects([
      {
        id: "p1",
        title: "Bakery board",
        type: "webApp",
        done: true,
        updatedAt: Date.parse("2026-12-03T15:00:00.000Z"),
        snapshot: { text: "kept on the client" },
      },
      { id: "", title: "skip" },
    ]);
    expect(read.partial).toEqual([{ source: "board", reason: "a board project was skipped" }]);
    expect(read.events).toEqual([
      {
        id: "board:p1",
        source: "board",
        kind: "board",
        start: "2026-12-03T15:00:00.000Z",
        title: "Bakery board",
        summary: "webApp",
        status: "handed off",
        important: false,
        links: [],
      },
    ]);
    expect(mapBoardProjects({ missing: true })).toEqual({
      events: [],
      partial: [{ source: "board", reason: "board projects are missing" }],
    });
    expect(boardFromPackage).toBe(mapBoardProjects);
    assertSchema(read);
  });

  it("maps the decision mirror and the record log onto the same events", () => {
    const markdown = mapDecisionMarkdown(decisionMarkdown);
    const record = mapDecisionRecordLog(`${JSON.stringify(decisionRow)}\n`);
    expect(record.events).toEqual(markdown.events);
    expect(record.partial).toEqual([]);
    expect(markdown.events[0]).toMatchObject({
      id: "decision:D-1",
      source: "decision",
      kind: "decision",
      start: "2026-12-01T00:00:00.000Z",
      title: "Keep the history log append-only",
      status: "user-stated",
      important: true,
      supersedes: "decision:D-0",
      links: [{ label: "source", href: "ledger/row.md" }],
    });
    expect(markdown.events[0]?.importantWhy).toEqual(["user-stated", "decision"]);
    const quiet = mapDecisionMarkdown(
      "| key | date | kind | fact or decision | source | status | supersedes |\n| --- | --- | --- | --- | --- | --- | --- |\n| D-2 | 2026-12-02 | fact | A plain fact | ledger/row.md | inferred | |\n| R-1 | 2026-12-02 | rule | A card kind | ledger/row.md | inferred | |\n",
    );
    expect(quiet.events.map((event) => event.important)).toEqual([false, false]);
    expect(quiet.events.every((event) => event.importantWhy === undefined)).toBe(true);
    expect(mapDecisionMarkdown("not a table")).toEqual({
      events: [],
      partial: [{ source: "decision", reason: "decision mirror has no table" }],
    });
    expect(mapDecisionRecordLog("{")).toEqual({
      events: [],
      partial: [{ source: "decision", reason: "decision record log could not be read" }],
    });
    assertSchema(markdown);
  });

  it("maps a pulse-pack-v1 trace and leaves a non-alias host off the event", () => {
    const pack = {
      format: "pulse-pack-v1",
      exported_at: "2026-12-02T10:00:00Z",
      host: "box",
      traces: [
        {
          nat_key: "mem-1",
          snippet: "Monthly files stay small.",
          source: "notes/sample.md",
          time: "2026-12-02T10:00:00Z",
          first_seen: "2026-12-02T10:00:00Z",
          last_seen: "2026-12-02T11:00:00Z",
          status: "user-stated",
          kind: "fact",
          lock: "locked",
          verify_hash: null,
          prefetch_key: null,
          superseded_by: null,
          seen_count: 1,
          ext: { metadata: { important: true }, coherence_milli: 800 },
        },
        {
          nat_key: "mem-2",
          snippet: "A later note replaces the first.",
          source: "notes/sample.md",
          time: "2026-12-04T10:00:00Z",
          first_seen: "2026-12-04T10:00:00Z",
          last_seen: "2026-12-04T10:00:00Z",
          status: "inferred",
          kind: "memory",
          lock: "open",
          verify_hash: null,
          prefetch_key: null,
          superseded_by: null,
          seen_count: 1,
        },
      ],
      archive: [],
    };
    const first = {
      ...pack,
      traces: pack.traces.map((trace, index) => (index === 0 ? { ...trace, superseded_by: "mem-2" } : trace)),
    };
    const read = mapPulsePack(first);
    expect(read.partial).toEqual([]);
    expect(read.events[0]).toMatchObject({
      id: "pulse:mem-1",
      source: "pulse",
      kind: "pulse",
      host: "box",
      important: true,
      status: "user-stated",
      links: [{ label: "source", href: "notes/sample.md" }],
    });
    expect(read.events[0]?.importantWhy).toEqual(["locked", "important"]);
    expect(read.events[1]).toMatchObject({
      id: "pulse:mem-2",
      supersedes: "pulse:mem-1",
      host: "box",
      important: false,
    });
    const hidden = mapPulsePack({ ...pack, host: "plant-host" });
    expect(hidden.events[0]?.host).toBeUndefined();
    expect(mapPulsePack({ format: "other" })).toEqual({
      events: [],
      partial: [{ source: "pulse", reason: "pulse pack is missing or not pulse-pack-v1" }],
    });
    assertSchema(read);
  });

  it("reads a premflow note as Stockholm local time", () => {
    const read = mapNotes("[2026-12-17 00:30] [NOTE] Night desk\n[2026-12-17 00:31] other\n");
    expect(read.partial).toEqual([]);
    expect(read.events).toHaveLength(1);
    const event = read.events[0] as HistoryEvent;
    expect(event).toMatchObject({
      source: "note",
      kind: "note",
      start: "2026-12-16T23:30:00.000Z",
      title: "Night desk",
      summary: "Night desk",
      important: true,
      importantWhy: ["note"],
      links: [],
    });
    expect(event.id.startsWith("note:2026-12-17T00:30:")).toBe(true);
    expect(dayKey(event.start)).toBe("2026-12-17");
    expect(stockholmLocalToUtc(2026, 12, 17, 0, 30)).toBe("2026-12-16T23:30:00.000Z");
    assertSchema(read);
  });

  it("keeps a note on the Stockholm date across the DST gap and the repeated hour", () => {
    expect(dayKey(stockholmLocalToUtc(2026, 6, 15, 12, 0))).toBe("2026-06-15");
    expect(dayKey(stockholmLocalToUtc(2026, 10, 25, 2, 30))).toBe("2026-10-25");
    expect(() => stockholmLocalToUtc(2026, 3, 29, 2, 30)).not.toThrow();
  });

  it("attaches the latest decision lane and reason to the approval", () => {
    const line = (at: string, frame: Record<string, unknown>): HistoryLine => ({
      v: 1,
      at,
      threadId: "replay-1",
      runId: "run-1",
      agent: "replay",
      speaker: "Replay",
      frame,
    });
    const read = mapRunnerLines([
      {
        ...line("2026-12-01T10:00:00.000Z", { type: "PERSON_PROMPT", text: "tidy the notes", imageCount: 2 }),
        harness: "grok-4-7",
      },
      line("2026-12-01T10:00:01.000Z", {
        type: "CUSTOM",
        name: "approval_request",
        value: { requestId: "perm-7", title: "Edit NOTES.md", detail: "docs only" },
      }),
      line("2026-12-01T10:00:02.000Z", {
        type: "CUSTOM",
        name: "decision",
        value: { requestId: "perm-7", verdict: "ask", lane: "human", reason: "A person has to allow it." },
      }),
      line("2026-12-01T10:00:03.000Z", {
        type: "CUSTOM",
        name: "decision",
        value: { requestId: "perm-7", verdict: "allow", lane: "human", reason: "The person allowed this." },
      }),
      line("2026-12-01T10:00:04.000Z", {
        type: "CUSTOM",
        name: "approval_resolved",
        value: { requestId: "perm-7", outcome: "allowed" },
      }),
      line("2026-12-01T10:00:05.000Z", { type: "TOOL_CALL_START", toolCallId: "tool-1", toolCallName: "edit" }),
    ]);
    expect(read.events.find((event) => event.actor === "person")).toMatchObject({
      kind: "session",
      summary: "tidy the notes [2 images]",
      agent: "replay",
      harness: "grok-4-7",
    });
    expect(read.events.find((event) => event.kind === "approval")).toMatchObject({
      id: "runner:perm-7",
      title: "Edit NOTES.md",
      status: "allowed",
      summary: "docs only\nlane: human; reason: The person allowed this.",
    });
    expect(read.events.find((event) => event.kind === "tool_call")).toMatchObject({
      id: "runner:tool-1",
      title: "edit",
    });
    assertSchema(read);
  });

  it("never throws on a broken source", () => {
    fc.assert(
      fc.property(fc.anything(), fc.string({ maxLength: 300 }), (value, text) => {
        const reads = [
          mapBoardProjects(value),
          mapPulsePack(value),
          mapDecisionMarkdown(text),
          mapDecisionRecordLog(text),
          mapNotes(text),
        ];
        return reads.every(
          (read) =>
            Array.isArray(read.events) &&
            Array.isArray(read.partial) &&
            read.events.every((event) => historyEventSchema.safeParse(event).success),
        );
      }),
    );
  });
});
