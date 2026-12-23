import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { RunnerPanel, type RunnerSession } from "./RunnerPanel";
import type { HarnessCard } from "./RunWorkspace";

const ran = (status: RunnerSession["status"]): RunnerSession => ({
  mode: "supervised",
  offered: ["supervised"],
  status,
  messages: [],
  tools: [],
  approvals: [],
});

const cards: HarnessCard[] = [
  {
    id: "grok-4-7",
    label: "Grok 4.7",
    place: "engineering",
    detail: "grok agent stdio here as engineering.",
    reach: "live",
    reason: "Installed and signed in.",
    role: "engineering",
  },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("RunnerPanel handoff", () => {
  it("keeps Send the handoff reachable with and without a selected harness", async () => {
    const frames: { onmessage?: (message: { data: string }) => void }[] = [];
    const fetchMock = vi.fn(async (...args: unknown[]) =>
      args[0] === "/runner/agents"
        ? { ok: true, json: async () => ({ agents: ["grok"], harnesses: cards }) }
        : { ok: true, json: async () => ({}) },
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal(
      "EventSource",
      class {
        onmessage?: (message: { data: string }) => void;
        constructor() {
          frames.push(this);
        }
        close() {}
      },
    );

    const user = userEvent.setup();
    const first = render(
      <RunnerPanel handoff='{"template":"website"}' images={[{ mimeType: "image/png", data: "abc" }]} />,
    );
    await screen.findByRole("button", { name: /Grok 4\.7/ });
    act(() =>
      frames[0]?.onmessage?.({
        data: JSON.stringify({
          type: "STATE_SNAPSHOT",
          snapshot: { agent: undefined, label: "", session: ran("idle") },
        }),
      }),
    );
    expect(await screen.findByRole("button", { name: "Send the handoff" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Send the handoff" }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          (call) =>
            call[0] === "/runner/prompt" &&
            JSON.parse(String((call[1] as { body?: string } | undefined)?.body ?? "{}")).text ===
              '{"template":"website"}' &&
            JSON.stringify(JSON.parse(String((call[1] as { body?: string } | undefined)?.body ?? "{}")).images) ===
              JSON.stringify([{ mimeType: "image/png", data: "abc" }]),
        ),
      ).toBe(true),
    );
    first.unmount();

    const secondFrames: { onmessage?: (message: { data: string }) => void }[] = [];
    vi.stubGlobal(
      "EventSource",
      class {
        onmessage?: (message: { data: string }) => void;
        constructor() {
          secondFrames.push(this);
        }
        close() {}
      },
    );
    render(<RunnerPanel handoff='{"template":"website"}' images={[{ mimeType: "image/png", data: "abc" }]} />);
    await screen.findByRole("button", { name: /Grok 4\.7/ });
    act(() =>
      secondFrames[0]?.onmessage?.({
        data: JSON.stringify({
          type: "STATE_SNAPSHOT",
          snapshot: { agent: "grok-4-7", label: "Grok 4.7", session: ran("idle") },
        }),
      }),
    );
    const send = await screen.findByRole("button", { name: "Send the handoff" });
    expect(send).toBeTruthy();
    expect(screen.getByRole("button", { name: "Run" })).toBeTruthy();
    await user.click(send);
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.filter(
          (call) =>
            call[0] === "/runner/prompt" &&
            JSON.parse(String((call[1] as { body?: string } | undefined)?.body ?? "{}")).text ===
              '{"template":"website"}' &&
            JSON.stringify(JSON.parse(String((call[1] as { body?: string } | undefined)?.body ?? "{}")).images) ===
              JSON.stringify([{ mimeType: "image/png", data: "abc" }]),
        ).length,
      ).toBeGreaterThan(1),
    );
  });
});
