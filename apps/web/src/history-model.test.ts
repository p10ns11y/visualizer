import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dayKey, type HistoryEvent } from "@p10ns11y/sdk";
import {
  addDays,
  agendaRows,
  chatPlainText,
  dayButtonName,
  dayGroups,
  emptyFilterCopy,
  fetchSpan,
  formatHistoryHash,
  gapCopy,
  gridTarget,
  itemLink,
  mergeHistory,
  monthCells,
  neverRecorded,
  parseHistoryHash,
  parseHistoryPayload,
  partialSentence,
  providerOf,
  timeLabels,
  threadIdOf,
  weekStart,
} from "./archive/history/model";

const here = dirname(fileURLToPath(import.meta.url));

function event(patch: Pick<HistoryEvent, "id" | "start" | "title"> & Partial<HistoryEvent>): HistoryEvent {
  return {
    source: "runner",
    kind: "session",
    important: false,
    links: [],
    ...patch,
  };
}

describe("history calendar model", () => {
  it("keeps Stockholm days from the endpoint, including the late UTC checks", () => {
    expect(dayKey("2026-10-24T22:30:00Z")).toBe("2026-10-25");
    expect(dayKey("2026-12-16T23:30:00Z")).toBe("2026-12-17");
    const october = monthCells("2026-10-25");
    const march = monthCells("2026-03-29");
    expect(october.filter((cell) => cell.day === "2026-10-25")).toHaveLength(1);
    expect(march.filter((cell) => cell.day === "2026-03-29")).toHaveLength(1);
    for (const cells of [october, march]) {
      expect(cells.length % 7).toBe(0);
      expect(weekStart(cells[0]?.day ?? "")).toBe(cells[0]?.day);
      expect(addDays(weekStart(cells[cells.length - 1]?.day ?? ""), 6)).toBe(cells[cells.length - 1]?.day);
      const inMonth = cells.filter((cell) => cell.inMonth).map((cell) => cell.day);
      expect(new Set(inMonth).size).toBe(inMonth.length);
      expect(inMonth[0]?.slice(8)).toBe("01");
    }
    expect(march.filter((cell) => cell.inMonth)).toHaveLength(31);
    expect(october.filter((cell) => cell.inMonth)).toHaveLength(31);
  });

  it("labels a repeated 02:30 with the Stockholm offset and keeps endpoint order", () => {
    const early = event({
      id: "runner:thread-1:run-early",
      start: "2026-10-25T00:30:00.000Z",
      title: "Before the clock falls back",
      agent: "grok",
    });
    const late = event({
      id: "runner:thread-1:run-late",
      start: "2026-10-25T01:30:00.000Z",
      title: "After the clock falls back",
      agent: "grok",
    });
    const labels = timeLabels([early, late]);
    expect(labels.get(early.id)).toBe("02:30 (CEST)");
    expect(labels.get(late.id)).toBe("02:30 (CET)");
    expect(dayKey(early.start)).toBe("2026-10-25");
    expect(dayKey(late.start)).toBe("2026-10-25");
  });

  it("groups runner sessions by agent and leaves harness unset agents on that agent", () => {
    const events = [
      event({ id: "runner:t:grok", start: "2026-12-16T13:05:00.000Z", title: "Bakery order", agent: "grok-4-7" }),
      event({
        id: "runner:t:claude",
        start: "2026-12-16T14:05:00.000Z",
        title: "Shelf planner",
        agent: "claude-mac-mini",
      }),
      event({ id: "runner:t:other", start: "2026-12-16T15:05:00.000Z", title: "Unknown walk", agent: "other-agent" }),
      event({ id: "note:1", source: "note", kind: "note", start: "2026-12-16T16:05:00.000Z", title: "A note" }),
    ];
    expect(providerOf(events[0] as HistoryEvent).label).toBe("Grok");
    expect(providerOf(events[1] as HistoryEvent).label).toBe("Claude");
    expect(providerOf(events[2] as HistoryEvent).label).toBe("Other");
    const titles = dayGroups(events).map((group) => group.title);
    expect(titles[0]).toBe("Claude, 1 session");
    expect(titles[1]).toBe("Grok, 1 session");
    expect(titles[2]).toBe("Other, 1 session");
    expect(titles[3]).toBe("Notes, 1");
  });

  it("names days, empty filters, partial sources, and the item link", () => {
    expect(dayButtonName("2026-12-17", 3, 0, 0, true)).toBe("17 December, today, 3 items");
    expect(dayButtonName("2026-12-16", 5, 1, 2, false)).toBe("16 December, 5 items, 1 important, 2 pinned");
    expect(dayButtonName("2026-12-14", 0, 0, 0, false)).toBe("14 December, no items");
    expect(emptyFilterCopy({ providers: ["grok"], sources: [], important: false, pinned: false }, "day")).toBe(
      "No Grok sessions on this day.",
    );
    expect(partialSentence("note")).toBe("Notes could not be read.");
    expect(partialSentence("ledger")).toBe("ledger could not be read.");
    expect(gapCopy(3)).toBe("3 days with no items");
    const rows = agendaRows(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"], new Map([["2026-12-04", 2]]));
    expect(rows.map((row) => row.kind)).toEqual(["gap", "day"]);
    const link = itemLink("http://127.0.0.1:4317/", "runner:thread-1:person:2026-12-16T13:05:00.000Z", "2026-12-16");
    const hash = new URL(link).hash;
    expect(hash.startsWith("#history/item/")).toBe(true);
    expect(hash).toContain("day=2026-12-16");
    expect(hash).not.toContain("provider");
    expect(hash).not.toContain("Bakery");
    const parsed = parseHistoryHash(hash, "2026-12-01");
    expect(parsed?.view).toBe("item");
    expect(parsed?.day).toBe("2026-12-16");
    expect(parsed?.itemId).toBe("runner:thread-1:person:2026-12-16T13:05:00.000Z");
    expect(
      threadIdOf(
        event({ id: parsed?.itemId ?? "", start: "2026-12-16T13:05:00.000Z", title: "Prompt", actor: "person" }),
      ),
    ).toBe("thread-1");
  });

  it("moves the grid by a day, a week, a month, and a year", () => {
    expect(gridTarget("2026-12-16", "ArrowRight", false)).toBe("2026-12-17");
    expect(gridTarget("2026-12-16", "ArrowUp", false)).toBe("2026-12-09");
    expect(gridTarget("2026-12-16", "Home", false)).toBe(weekStart("2026-12-16"));
    expect(gridTarget("2026-12-16", "End", false)).toBe(addDays(weekStart("2026-12-16"), 6));
    expect(gridTarget("2026-12-16", "PageDown", false)).toBe("2027-01-16");
    expect(gridTarget("2026-12-16", "PageUp", true)).toBe("2025-12-16");
    const span = fetchSpan({
      view: "month",
      day: "2026-12-16",
      via: "month",
      filters: { providers: [], sources: [], important: false, pinned: false },
    });
    const days = (Date.parse(`${span.to}T00:00:00.000Z`) - Date.parse(`${span.from}T00:00:00.000Z`)) / 86_400_000 + 1;
    expect(days).toBeLessThanOrEqual(42);
  });

  it("keeps redaction text and merges board rows without the route partial", () => {
    const copied = chatPlainText([
      {
        id: "turn-1",
        events: [
          event({
            id: "runner:thread-1:person:2026-12-16T13:05:00.000Z",
            start: "2026-12-16T13:05:00.000Z",
            title: "Prompt",
            summary: "See [redacted]",
            actor: "person",
            agent: "claude",
          }),
        ],
      },
    ]);
    expect(copied).toContain("[redacted]");
    expect(copied.startsWith("You, 14:05\n")).toBe(true);
    const merged = mergeHistory(
      {
        days: {
          "2026-12-16": [
            event({
              id: "runner:thread-1:run-1",
              start: "2026-12-16T13:05:00.000Z",
              title: "Bakery order",
              agent: "claude",
            }),
          ],
        },
        partial: [
          { source: "board", reason: "that source is not read by this route" },
          { source: "note", reason: "notes log is not configured" },
        ],
      },
      [
        {
          id: "shelf",
          title: "Shelf planner",
          type: "webApp",
          done: false,
          updatedAt: Date.parse("2026-12-16T12:00:00.000Z"),
        },
      ],
      "2026-12-01",
      "2026-12-31",
    );
    expect(merged.partial.map((item) => item.source)).toEqual(["note"]);
    expect(merged.days["2026-12-16"]?.some((item) => item.id === "board:shelf")).toBe(true);
    expect(neverRecorded({}, [{ source: "runner", reason: "history is missing" }])).toBe(true);
    expect(parseHistoryPayload({ days: [], partial: [] })).toBeUndefined();
    const round = parseHistoryHash(
      formatHistoryHash({
        view: "week",
        day: "2026-12-14",
        via: "month",
        filters: { providers: ["grok"], sources: ["note"], important: true, pinned: false },
      }),
      "2026-12-01",
    );
    expect(round?.view).toBe("week");
    expect(round?.filters.providers).toEqual(["grok"]);
    expect(round?.filters.important).toBe(true);
  });

  it("adds no raw hex in the calendar files", () => {
    const source = ["archive/history/model.ts", "archive/history/HistoryView.tsx", "history-model.test.ts"]
      .map((name) => readFileSync(join(here, name), "utf8"))
      .join("\n");
    expect(source).not.toMatch(/#[0-9a-fA-F]{6}\b/);
    expect(source).not.toMatch(/#[0-9a-fA-F]{3}\b/);
  });
});
