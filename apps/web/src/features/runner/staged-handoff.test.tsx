import * as S from "@p10ns11y/sdk";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { BUNDLE_FILENAME, QuestionsSidebar } from "@/features/board/QuestionsSidebar";
import {
  STAGED_HANDOFF_KEY,
  admitStagedHandoff,
  forgetStagedHandoffForTests,
  readStagedHandoff,
} from "@/lib/workspaceStore";
import { RunnerPanel, handoffLine } from "./RunnerPanel";
import { getHandoffView, resetHandoffStageForTests, stageHandoff } from "./stagedHandoff";

const spec: S.ArchifyLiteSpec = {
  version: 1,
  id: "system-board",
  title: "Shop",
  type: "architecture",
  nodes: [
    { id: "web", label: "Web", role: "frontend" },
    { id: "api", label: "API", role: "backend" },
  ],
  edges: [{ id: "e1", from: "web", to: "api" }],
};

const handedOff = (text = "A shop"): S.Snapshot => ({
  ...S.emptySnapshot(),
  text,
  type: "webApp",
  flow: "handedOff",
  answers: { who: { choice: "users", by: "human" }, hold: { choice: "files", by: "human" } },
  diagramSpecs: { system: spec },
});

const cards = [
  {
    id: "grok-4-7",
    label: "Grok 4.7",
    place: "engineering",
    detail: "grok agent stdio here as engineering.",
    reach: "installed" as const,
    reason: "Installed.",
    role: "engineering" as const,
    spawn: "grok agent stdio",
  },
];

type Frame = { onmessage?: (message: { data: string }) => void };

function serve(prompt: { ok: boolean; status?: number; error?: string } = { ok: true }) {
  const frames: Frame[] = [];
  const posts: { path: string; body: Record<string, unknown> }[] = [];
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (init?.method === "POST")
      posts.push({ path, body: JSON.parse(typeof init.body === "string" ? init.body : "{}") });
    if (path === "/runner/prompt")
      return { ok: prompt.ok, status: prompt.status ?? 200, json: async () => ({ error: prompt.error }) };
    if (path === "/runner/agents") return { ok: true, json: async () => ({ agents: ["grok"], harnesses: cards }) };
    return { ok: true, json: async () => ({}) };
  });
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
  return { frames, posts };
}

const live = { mode: "supervised", offered: ["supervised"], status: "idle", messages: [], tools: [], approvals: [] };

function snapshot(frames: Frame[], session: Record<string, unknown> | undefined) {
  act(() => {
    frames.at(-1)?.onmessage?.({
      data: JSON.stringify({ type: "STATE_SNAPSHOT", snapshot: session ? { agent: "grok-4-7", session } : {} }),
    });
  });
}

beforeEach(() => {
  localStorage.clear();
  forgetStagedHandoffForTests();
  resetHandoffStageForTests();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Questions: two-flow handoff actions (VIS-10)", () => {
  it("exports one bundle with the IR, Q&A, system SVG and Mermaid, and keeps the JSON downloads", () => {
    const onDownload = vi.fn();
    const onCopy = vi.fn();
    const state = handedOff();
    render(
      <QuestionsSidebar state={state} commit={vi.fn()} onClear={vi.fn()} onCopy={onCopy} onDownload={onDownload} />,
    );
    expect(screen.queryByRole("button", { name: /Start in agent/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Export handoff/ }));
    const [name, text, mime] = onDownload.mock.calls[0] as [string, string, string];
    expect(name).toBe(BUNDLE_FILENAME);
    expect(mime).toBe("application/json");
    const archive = JSON.parse(text) as { files: { path: string }[]; manifest: unknown[] };
    expect(archive.files.map((f) => f.path)).toEqual(
      expect.arrayContaining(["handoff.json", "questions.json", "system.svg", "system.mmd", "prompt.md"]),
    );
    expect(archive.manifest).toHaveLength(archive.files.length);
    fireEvent.click(screen.getByRole("button", { name: "Copy JSON" }));
    expect(onCopy).toHaveBeenCalledWith(S.handoffOf(state).json);
    expect(screen.getByRole("button", { name: "Download JSON" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Download skeleton" })).toBeTruthy();
  });

  it("Start in agent hands the sealed bundle to the host without pictures", () => {
    const onStart = vi.fn();
    render(
      <QuestionsSidebar
        state={handedOff()}
        commit={vi.fn()}
        onClear={vi.fn()}
        onCopy={vi.fn()}
        onDownload={vi.fn()}
        onStartInAgent={onStart}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Start in agent/ }));
    const bundle = onStart.mock.calls[0]?.[0] as S.HandoffBundle;
    expect(S.admitHandoffBundle(bundle)).toEqual(bundle);
    expect(bundle.files.some((f) => f.path.startsWith("images/"))).toBe(false);
  });
});

describe("Local agent: staged handoff (VIS-10)", () => {
  it("shows the attached artifacts before Connect, holds them back, and clears", async () => {
    serve();
    stageHandoff(S.buildHandoffBundle(handedOff()));
    render(<RunnerPanel />);
    const card = await screen.findByRole("region", { name: "Staged handoff" });
    expect(card.textContent).toContain("Handoff attached");
    const list = screen.getByRole("list", { name: "Attached artifacts" });
    expect(list.textContent).toContain("system.mmd");
    expect(list.textContent).toContain("questions.json");
    fireEvent.click(screen.getByRole("switch", { name: /Send to .* on connect/ }));
    expect(card.textContent).toContain("Handoff held back");
    expect(readStagedHandoff()?.phase).toBe("detached");
    fireEvent.click(screen.getByRole("button", { name: "Clear the staged handoff" }));
    expect(screen.queryByRole("region", { name: "Staged handoff" })).toBeNull();
    expect(localStorage.getItem(STAGED_HANDOFF_KEY)).toBeNull();
  });

  it("delivers the bundle once on connect, then Update sends only the change record", async () => {
    const { frames, posts } = serve();
    const first = handedOff();
    stageHandoff(S.buildHandoffBundle(first));
    let board = first;
    render(<RunnerPanel buildBundle={() => S.buildHandoffBundle(board)} folderOpen />);
    await screen.findByRole("region", { name: "Staged handoff" });
    snapshot(frames, live);
    await waitFor(() => expect(getHandoffView().stage).toBe("delivered"));
    const prompts = posts.filter((p) => p.path === "/runner/prompt");
    expect(prompts).toHaveLength(1);
    expect(String(prompts[0]?.body.text)).toMatch(/^Visualizer handoff [0-9a-f]{16}/);
    expect(String(prompts[0]?.body.text)).toContain(".visualizer/handoff.json");
    expect(posts.filter((p) => p.path === "/runner/folder/handoff")).toHaveLength(1);
    expect(await screen.findByText("Handoff revision 1 delivered.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Update handoff" }));
    expect(await screen.findByText("Nothing changed since revision 1.")).toBeTruthy();
    expect(posts.filter((p) => p.path === "/runner/prompt")).toHaveLength(1);

    board = handedOff("A shop with carts");
    fireEvent.click(screen.getByRole("button", { name: "Update handoff" }));
    expect(await screen.findByText("Sent revision 2.")).toBeTruthy();
    const update = posts.filter((p) => p.path === "/runner/prompt").at(-1);
    expect(String(update?.body.text)).toMatch(/revision 2 .*Patch your work/);
    const folder = posts.filter((p) => p.path === "/runner/folder/handoff").at(-1);
    expect(folder?.body.change).toMatchObject({ kind: S.CHANGE_KIND, revision: 2 });
    expect(readStagedHandoff()).toMatchObject({ phase: "delivered", revision: 2 });
    expect(readStagedHandoff()?.changes).toHaveLength(1);
  });

  it("Start in agent while a session holds the handoff waits as the next Update, not a second full handoff", async () => {
    const { frames, posts } = serve();
    const first = S.buildHandoffBundle(handedOff());
    stageHandoff(first);
    render(<RunnerPanel buildBundle={() => S.buildHandoffBundle(handedOff())} />);
    await screen.findByRole("region", { name: "Staged handoff" });
    snapshot(frames, live);
    await waitFor(() => expect(getHandoffView().stage).toBe("delivered"));
    const later = S.buildHandoffBundle(handedOff("A shop with carts"));
    act(() => stageHandoff(later));
    expect(getHandoffView().stage).toBe("delivered");
    expect(readStagedHandoff()).toMatchObject({ phase: "delivered", revision: 1 });
    expect(readStagedHandoff()?.bundle.digest).toBe(later.digest);
    expect(readStagedHandoff()?.delivered?.digest).toBe(first.digest);
    expect(posts.filter((p) => p.path === "/runner/prompt")).toHaveLength(1);
  });

  it("keeps a failed delivery staged with the reason, and re-stages when the session ends", async () => {
    const { frames, posts } = serve({ ok: false, status: 409, error: "The agent is still working." });
    stageHandoff(S.buildHandoffBundle(handedOff()));
    render(<RunnerPanel />);
    await screen.findByRole("region", { name: "Staged handoff" });
    snapshot(frames, live);
    await waitFor(() => expect(getHandoffView().context.error).toBe("The agent is still working."));
    expect(getHandoffView().stage).toBe("staged");
    expect(posts.filter((p) => p.path === "/runner/prompt")).toHaveLength(1);
    fireEvent.click(await screen.findByRole("button", { name: "Send handoff" }));
    await waitFor(() => expect(posts.filter((p) => p.path === "/runner/prompt")).toHaveLength(2));
    snapshot(frames, undefined);
    expect(getHandoffView().stage).toBe("staged");
  });

  it("restores a delivered slot after a reload and re-stages it when no session is live", async () => {
    const bundle = S.buildHandoffBundle(handedOff());
    localStorage.setItem(
      STAGED_HANDOFF_KEY,
      JSON.stringify({ phase: "delivered", bundle, delivered: bundle, revision: 3, changes: [] }),
    );
    expect(getHandoffView()).toMatchObject({ stage: "delivered", context: { revision: 3 } });
    const { frames } = serve();
    render(<RunnerPanel />);
    await screen.findByRole("button", { name: "Connect" });
    snapshot(frames, undefined);
    await waitFor(() => expect(getHandoffView().stage).toBe("staged"));
    expect(readStagedHandoff()).toMatchObject({ phase: "staged", revision: 0 });
  });

  it("admits only an intact stored slot", () => {
    const bundle = S.buildHandoffBundle(handedOff());
    expect(admitStagedHandoff(null)).toBeNull();
    expect(admitStagedHandoff({ phase: "staged", bundle: { ...bundle, digest: "0".repeat(16) } })).toBeNull();
    expect(admitStagedHandoff({ phase: "delivered", bundle, revision: 1 })).toBeNull();
    expect(admitStagedHandoff({ phase: "other", bundle })).toBeNull();
    expect(admitStagedHandoff({ phase: "staged", bundle, revision: -2, changes: [{}] })).toEqual({
      phase: "staged",
      bundle,
      revision: 0,
      changes: [],
    });
    localStorage.setItem(STAGED_HANDOFF_KEY, "{not json");
    forgetStagedHandoffForTests();
    expect(readStagedHandoff()).toBeNull();
  });

  it("words the handoff line for every stage", () => {
    expect(handoffLine("delivering", 0, "")).toBe("Sending the handoff.");
    expect(handoffLine("updating", 2, "")).toBe("Sending revision 3.");
    expect(handoffLine("detached", 0, "")).toBe("Handoff held back.");
    expect(handoffLine("staged", 0, "")).toBe("Handoff waits for the session.");
    expect(handoffLine("staged", 0, "busy")).toBe("busy");
    expect(handoffLine("delivered", 2, "")).toBe("Handoff revision 2 delivered.");
  });
});
