import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { RunnerPanel } from "./RunnerPanel";
import { CONNECT_CHOICES, spawnPreview } from "./harnessConnect";

const cards = [
  {
    id: "claude-agent",
    label: "Claude Agent",
    place: "review",
    detail: "Claude via claude-agent-acp here.",
    reach: "installed" as const,
    reason: "Installed. Connect starts the ACP handshake for this harness.",
    role: "review" as const,
    spawn: "npx -y @agentclientprotocol/claude-agent-acp@0.114.0",
  },
  {
    id: "claude-mac-mini",
    label: "Claude Code",
    place: "mac-mini",
    detail: "The same Claude bridge, only on mac-mini.",
    reach: "missing" as const,
    reason: "This machine is not mac-mini.",
    role: null,
    spawn: "npx -y @agentclientprotocol/claude-agent-acp@0.114.0",
  },
  {
    id: "grok-4-7",
    label: "Grok 4.7",
    place: "engineering",
    detail: "grok agent stdio here as engineering.",
    reach: "installed" as const,
    reason: "Installed. Connect starts the ACP handshake for this harness.",
    role: "engineering" as const,
    spawn: "grok agent stdio",
  },
  {
    id: "gemini-4-neon",
    label: "Gemini 4 Neon",
    place: "visual",
    detail: "Gemini CLI over ACP here as visual.",
    reach: "installed" as const,
    reason: "Installed. Connect starts the ACP handshake for this harness.",
    role: "visual" as const,
    spawn: "npx -y @google/gemini-cli@0.74.0 --acp",
  },
];

function serve(start: { ok: boolean; error?: string } = { ok: true }) {
  const frames: { onmessage?: (message: { data: string }) => void }[] = [];
  const fetchMock = vi.fn(async (path: string, _init?: RequestInit) =>
    path === "/runner/start"
      ? { ok: start.ok, json: async () => (start.ok ? {} : { error: start.error }) }
      : { ok: true, json: async () => ({ agents: ["claude", "grok", "gemini"], harnesses: cards }) },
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
  return { frames, fetchMock };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("agent connect sidebar", () => {
  it("renders only harness status, selector, spawn preview, and Connect", async () => {
    serve();
    render(<RunnerPanel handoff="{}" />);
    expect((await screen.findByRole("status")).textContent).toBe("Not connected.");
    expect(screen.getByRole("radiogroup", { name: "Harness" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Grok/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Claude Code/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Claude Agent/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Gemini/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Connect" })).toBeTruthy();
    expect(screen.getByText("Starting grok agent stdio")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /web/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Workspace folder/ })).toBeNull();
    expect(screen.queryByText("Switch to path")).toBeNull();
    expect(screen.queryByText("Create folder")).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: "Permission mode" })).toBeNull();
    expect(screen.queryByRole("button", { name: "ACP" })).toBeNull();
    expect(screen.queryByRole("button", { name: "MCP" })).toBeNull();
    expect(screen.queryByRole("button", { name: "SDK" })).toBeNull();
    expect(screen.queryByRole("button", { name: "New session" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Send the handoff" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Grok 4\.7/ })).toBeNull();
  });

  it.each([
    ["Grok", "Starting grok agent stdio"],
    ["Claude Code", "Starting npx -y @agentclientprotocol/claude-agent-acp@0.114.0"],
    ["Claude Agent", "Starting npx -y @agentclientprotocol/claude-agent-acp@0.114.0"],
    ["Gemini", "Starting npx -y @google/gemini-cli@0.74.0 --acp"],
  ] as const)("shows the exact spawn command for %s before Connect", async (label, preview) => {
    serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await screen.findByRole("radio", { name: /Grok/ });
    await user.click(screen.getByRole("radio", { name: new RegExp(label) }));
    expect(screen.getByText(preview)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Connect" })).toBeTruthy();
  });

  it("posts the selected harness only after Connect", async () => {
    const { fetchMock } = serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await screen.findByRole("button", { name: "Connect" });
    expect(fetchMock.mock.calls.some(([path]) => path === "/runner/start")).toBe(false);
    await user.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([path]) => path === "/runner/start")).toBe(true));
    const start = fetchMock.mock.calls.find(([path]) => path === "/runner/start");
    const body = start?.[1]?.body;
    expect(JSON.parse(typeof body === "string" ? body : "{}")).toEqual({
      agent: "grok-4-7",
    });
  });

  it("keeps Connect disabled for Claude Code when this machine is not mac-mini", async () => {
    serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await user.click(await screen.findByRole("radio", { name: /Claude Code/ }));
    expect(screen.getByText("This machine is not mac-mini.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Connect" })).toHaveProperty("disabled", true);
  });

  it("shows Connected after the runner snapshot arrives", async () => {
    const { frames } = serve();
    const user = userEvent.setup();
    render(<RunnerPanel handoff="{}" />);
    await user.click(await screen.findByRole("button", { name: "Connect" }));
    frames[0]?.onmessage?.({
      data: JSON.stringify({
        type: "STATE_SNAPSHOT",
        snapshot: {
          agent: "grok-4-7",
          label: "Grok 4.7",
          session: {
            mode: "supervised",
            offered: ["supervised"],
            status: "idle",
            messages: [],
            tools: [],
            approvals: [],
          },
        },
      }),
    });
    expect(await screen.findByText("Connected.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Connect" })).toHaveProperty("disabled", true);
  });
});

describe("spawn preview helpers", () => {
  it("prefixes every harness command with Starting", () => {
    expect(CONNECT_CHOICES.map((choice) => choice.label)).toEqual(["Grok", "Claude Code", "Claude Agent", "Gemini"]);
    expect(spawnPreview("grok agent stdio")).toBe("Starting grok agent stdio");
  });
});
