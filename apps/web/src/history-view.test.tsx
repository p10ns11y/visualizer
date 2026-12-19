import { dayKey, type HistoryEvent } from "@p10ns11y/sdk";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./App";
import { monthHeading } from "./features/history/model";
import { HistoryView } from "./features/history/HistoryView";
import type { Project } from "./lib/storage";

vi.mock("./features/board/CanvasPane", () => ({
  CanvasPane: () => <div data-testid="canvas" />,
}));

function event(patch: Pick<HistoryEvent, "id" | "start" | "title"> & Partial<HistoryEvent>): HistoryEvent {
  return { source: "runner", kind: "session", important: false, links: [], ...patch };
}

function payload(days: Record<string, HistoryEvent[]>, partial: { source: string; reason: string }[] = []) {
  return { days, partial };
}

function respond(body: unknown, status = 200): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
  );
}

const bakery = event({
  id: "runner:thread-1:run-1",
  start: "2026-12-16T13:05:00.000Z",
  title: "Bakery order web app",
  agent: "claude",
  actor: "claude",
  summary: "A short reply",
});

describe("history view", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    window.location.hash = "#history/month/2026-12-16";
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith("/runner/history?"))
        return respond(
          payload({
            "2026-12-16": [bakery],
            "2026-12-17": [
              event({
                id: "runner:thread-2:run-2",
                start: "2026-12-16T23:30:00.000Z",
                title: "Late evening",
                agent: "grok",
              }),
            ],
          }),
        );
      return respond({ id: "", turns: [], partial: [] });
    });
  });

  afterEach(() => {
    window.location.hash = "";
    vi.unstubAllGlobals();
  });

  it("shows the month, Stockholm days, and opens a provider group", async () => {
    const user = userEvent.setup();
    render(<HistoryView projects={[]} onClose={vi.fn()} onOpenProject={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "December 2026" })).toBeTruthy();
    expect(screen.getByText("Loading history…")).toBeTruthy();
    const day = await screen.findByRole("button", { name: /16 December,.*1 item/ });
    expect(day.getAttribute("aria-label")).toMatch(/16 December/);
    const late = screen.getByRole("button", { name: /17 December/ });
    expect(late.getAttribute("aria-label")).toMatch(/1 item/);
    await user.click(day);
    expect(await screen.findByRole("heading", { name: "Wednesday 16 December 2026" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Claude, 1 session" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Claude, 14:05, Bakery order web app/ })).toBeTruthy();
  });

  it("filters with provider pills and keeps a zero count", async () => {
    const user = userEvent.setup();
    render(<HistoryView projects={[]} onClose={vi.fn()} onOpenProject={vi.fn()} />);
    await screen.findByRole("button", { name: /16 December,.*1 item/ });
    const gemini = screen.getByRole("button", { name: "Gemini, 0" });
    expect(gemini.getAttribute("aria-pressed")).toBe("false");
    await user.click(gemini);
    expect(gemini.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("No Gemini sessions in this month.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Show all" }));
    expect(screen.getByRole("button", { name: /16 December,.*1 item/ })).toBeTruthy();
  });

  it("names a missing source and keeps the loaded item", async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith("/runner/history?"))
        return respond(
          payload({ "2026-12-16": [bakery] }, [{ source: "note", reason: "notes log is not configured" }]),
        );
      return respond({ id: "", turns: [], partial: [] });
    });
    render(<HistoryView projects={[]} onClose={vi.fn()} onOpenProject={vi.fn()} />);
    expect(await screen.findByText("Notes could not be read.")).toBeTruthy();
    expect(screen.getByText("notes log is not configured")).toBeTruthy();
    expect(screen.getByRole("button", { name: /16 December,.*1 item/ })).toBeTruthy();
  });

  it("says when history could not be loaded and tries again", async () => {
    const user = userEvent.setup();
    let calls = 0;
    fetchMock.mockImplementation(() => {
      calls += 1;
      if (calls === 1) return respond({ error: "nope" }, 500);
      return respond(payload({ "2026-12-16": [bakery] }));
    });
    render(<HistoryView projects={[]} onClose={vi.fn()} onOpenProject={vi.fn()} />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/History could not be loaded/);
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: /16 December,.*1 item/ })).toBeTruthy();
  });

  it("recovers after offline or error and drops a stale span fetch", async () => {
    const user = userEvent.setup();
    let mode: "offline" | "error" | "ok" = "offline";
    const pending: { resolve: (value: Response) => void; url: string }[] = [];
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!url.startsWith("/runner/history?")) return respond({ id: "", turns: [], partial: [] });
      if (mode === "offline") return Promise.reject(new Error("offline"));
      if (mode === "error") return respond({ error: "nope" }, 500);
      return new Promise<Response>((resolve) => pending.push({ resolve, url }));
    });
    render(<HistoryView projects={[]} onClose={vi.fn()} onOpenProject={vi.fn()} />);
    expect((await screen.findAllByText("Start the app with visualizer start to see history.")).length).toBeGreaterThan(
      0,
    );
    mode = "error";
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect((await screen.findAllByText("History could not be loaded.")).length).toBeGreaterThan(0);
    mode = "ok";
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(pending.length).toBe(1));
    pending.shift()?.resolve(
      new Response(
        JSON.stringify(
          payload({
            "2027-01-16": [
              event({ id: "runner:jan:run", start: "2027-01-16T13:05:00.000Z", title: "January session" }),
            ],
          }),
        ),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    expect(await screen.findByRole("button", { name: /16 January,.*1 item/ })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(pending.length).toBe(1));
    const stale = pending.shift();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(pending.length).toBe(1));
    const fresh = pending.shift();
    stale?.resolve(
      new Response(
        JSON.stringify(
          payload({
            "2027-02-16": [event({ id: "runner:stale:run", start: "2027-02-16T13:05:00.000Z", title: "Stale month" })],
          }),
        ),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    fresh?.resolve(
      new Response(
        JSON.stringify(
          payload({
            "2027-03-16": [event({ id: "runner:fresh:run", start: "2027-03-16T13:05:00.000Z", title: "Fresh month" })],
          }),
        ),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    expect(await screen.findByRole("heading", { name: "March 2027" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /16 March,.*1 item/ }));
    expect(await screen.findByRole("button", { name: /Fresh month/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Stale month/ })).toBeNull();
  });

  it("tells the reader to start the app when the runner is unreachable and still shows board projects", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    const project = {
      id: "shelf",
      title: "Shelf planner",
      type: "webApp",
      done: false,
      updatedAt: Date.parse("2026-12-16T12:00:00.000Z"),
      snapshot: {},
    } as Project;
    render(<HistoryView projects={[project]} onClose={vi.fn()} onOpenProject={vi.fn()} />);
    expect((await screen.findAllByText("Start the app with visualizer start to see history.")).length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText("Board projects are the only source.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /16 December,.*1 item/ })).toBeTruthy();
  });

  it("opens a read-only chat with a speaker and a redacted chip", async () => {
    const user = userEvent.setup();
    const turns = Array.from({ length: 60 }, (_, index) => ({
      id: `turn-${index}`,
      events: [
        event({
          id: `runner:thread-1:person:2026-12-16T13:05:${String(index).padStart(2, "0")}.000Z`,
          start: "2026-12-16T13:05:00.000Z",
          title: `Prompt ${index}`,
          summary: index === 0 ? "Keep [redacted] in place" : `Turn ${index}`,
          actor: "person",
          agent: "claude",
        }),
      ],
    }));
    fetchMock.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith("/runner/history/thread")) return respond({ id: "thread-1", turns, partial: [] });
      if (url === "/runner/history/pin") return respond({ id: bakery.id, pinned: true });
      if (init?.method === "POST") return respond({ id: bakery.id, pinned: true });
      return respond(payload({ "2026-12-16": [bakery] }));
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(<HistoryView projects={[]} onClose={vi.fn()} onOpenProject={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: /16 December,.*1 item/ }));
    await user.click(await screen.findByRole("button", { name: /Claude, 14:05, Bakery order web app/ }));
    expect(await screen.findByRole("heading", { name: /Chat, Claude, 16 December 14:05/ })).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /Allow/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Decline/ })).toBeNull();
    expect(await screen.findByText("Showing 50 of 60 turns")).toBeTruthy();
    expect(screen.getAllByText("You").length).toBeGreaterThan(0);
    expect(screen.getByText("redacted").parentElement?.className).toMatch(/bg-muted/);
    expect(screen.getByRole("button", { name: "Show 50 more" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Copy chat" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const copied = String(writeText.mock.calls[0]?.[0]);
    expect(copied).toContain("[redacted]");
    expect(copied).toContain("You, 14:05");
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    const link = String(writeText.mock.calls[1]?.[0]);
    expect(link).toContain("#history/item/");
    expect(link).toContain("day=2026-12-16");
    expect(link).not.toContain("Keep");
    await user.click(screen.getByRole("button", { name: "Pin" }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([path, init]) =>
            String(path) === "/runner/history/pin" && (init as RequestInit | undefined)?.method === "POST",
        ),
      ).toBe(true),
    );
    expect(screen.queryByRole("region", { name: "Filters" })).toBeNull();
  });

  it("keeps one back button when the item is missing", async () => {
    window.location.hash = "#history/item/runner%3Amissing?day=2026-12-16";
    render(<HistoryView projects={[]} onClose={vi.fn()} onOpenProject={vi.fn()} />);
    expect(await screen.findByRole("heading", { name: "This item is no longer in history." })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Back to 16 December" })).toHaveLength(1);
    expect(screen.queryByRole("region", { name: "Filters" })).toBeNull();
    expect(screen.queryByText("Notes could not be read.")).toBeNull();
  });

  it("hides filters and the partial banner on an item", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith("/runner/history/thread")) return respond({ id: "thread-1", turns: [], partial: [] });
      if (url.startsWith("/runner/history?"))
        return respond(
          payload({ "2026-12-16": [bakery] }, [{ source: "note", reason: "notes log is not configured" }]),
        );
      return respond({ id: "", turns: [], partial: [] });
    });
    render(<HistoryView projects={[]} onClose={vi.fn()} onOpenProject={vi.fn()} />);
    expect(await screen.findByText("Notes could not be read.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /16 December,.*1 item/ }));
    await user.click(await screen.findByRole("button", { name: /Claude, 14:05, Bakery order web app/ }));
    expect(await screen.findByRole("heading", { name: /Chat, Claude, 16 December 14:05/ })).toBeTruthy();
    expect(screen.queryByText("Notes could not be read.")).toBeNull();
    expect(screen.queryByRole("region", { name: "Filters" })).toBeNull();
    expect(screen.queryByText("Days in Stockholm time")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Back to 16 December" })).toHaveLength(1);
  });

  it("collapses filters on a narrow screen and opens them from the hash", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(max-width: 767px)",
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }));
    render(<HistoryView projects={[]} onClose={vi.fn()} onOpenProject={vi.fn()} />);
    await screen.findByRole("button", { name: /16 December,.*1 item/ });
    const closed = screen.getByRole("button", { name: "Filters, 0" });
    expect(closed.getAttribute("aria-expanded")).toBe("false");
    expect(closed.getAttribute("aria-controls")).toBeNull();
    expect(document.getElementById("history-filters")).toBeNull();
    expect(screen.queryByRole("button", { name: "Gemini, 0" })).toBeNull();
    const previous = screen.getByRole("button", { name: "Previous" });
    const next = screen.getByRole("button", { name: "Next" });
    expect(previous.parentElement).toBe(next.parentElement);
    expect(previous.parentElement).toBe(screen.getByRole("button", { name: "Today" }).parentElement);
    expect(previous.parentElement?.className).toMatch(/flex-nowrap/);
    await user.click(closed);
    expect(closed.getAttribute("aria-expanded")).toBe("true");
    expect(closed.getAttribute("aria-controls")).toBe("history-filters");
    expect(document.getElementById("history-filters")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Gemini, 0" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("opens the filter disclosure when the hash sets a filter", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(max-width: 767px)",
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }));
    window.location.hash = "#history/month/2026-12-16?provider=claude";
    render(<HistoryView projects={[]} onClose={vi.fn()} onOpenProject={vi.fn()} />);
    const open = await screen.findByRole("button", { name: "Filters, 1" });
    expect(open.getAttribute("aria-expanded")).toBe("true");
    expect(open.getAttribute("aria-controls")).toBe("history-filters");
    expect(document.getElementById("history-filters")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Claude, 1" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("history entry", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.removeItem("visualizer:theme");
    localStorage.removeItem("visualizer:projects:v1");
    window.location.hash = "";
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        respond(
          payload({}, [
            { source: "runner", reason: "history is missing" },
            { source: "decision", reason: "decision source is not configured" },
            { source: "pulse", reason: "pulse pack is not configured" },
            { source: "note", reason: "notes log is not configured" },
          ]),
        ),
      ),
    );
  });

  afterEach(() => {
    window.location.hash = "";
    vi.unstubAllGlobals();
  });

  it("opens the month from History and returns focus on Escape", async () => {
    const user = userEvent.setup();
    render(<App />);
    const history = screen.getByRole("button", { name: "History" });
    await user.click(history);
    const today = dayKey(new Date().toISOString());
    expect(await screen.findByText("No history yet. Sessions are saved from now on.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: monthHeading(today) })).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("heading", { name: monthHeading(today) })).toBeNull();
    expect(document.activeElement).toBe(history);
  });
});
