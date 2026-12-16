import { validateSurface } from "@p10ns11y/sdk";
import { createAgent } from "@ui-sdk/react/agent";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PromptBox, RunWorkspace } from "./run-workspace";

function surface(raw: unknown) {
  const result = validateSurface(raw);
  if (!result.ok) throw new Error(result.detail);
  return result.surface;
}

const workflow = surface({
  type: "A2UI_SURFACE",
  surfaceId: "workflow",
  rootId: "root",
  nodes: [
    { id: "root", component: "Column", props: { children: ["graph"] } },
    { id: "graph", component: "Graph", props: { children: ["planning", "coding"] } },
    { id: "planning", component: "Step", props: { label: "Planning", status: "running", role: "visual", target: "Gemini 4 Neon" } },
    { id: "coding", component: "Step", props: { label: "Coding", status: "pending", role: "engineering", target: "Grok 4.7" } },
  ],
});

const decisions = surface({
  type: "A2UI_SURFACE",
  surfaceId: "decisions",
  rootId: "root",
  nodes: [
    { id: "root", component: "Column", props: { children: ["diff"] } },
    {
      id: "diff",
      component: "PlainDiff",
      props: {
        path: "decisions/sign-off.md",
        before: "The shortlist is sent when the run finishes.",
        after: "A person signs it before it is sent.",
      },
    },
  ],
});

const preview = surface({
  type: "A2UI_SURFACE",
  surfaceId: "preview",
  rootId: "root",
  nodes: [
    { id: "root", component: "Column", props: { children: ["page", "areas", "open"] } },
    { id: "page", component: "Artifact", props: { title: "Kanithanj", html: "<p>Kanithanj</p>" } },
    { id: "areas", component: "Schematic", props: { children: ["work"] } },
    { id: "work", component: "Region", props: { label: "Work", x: 28, y: 18, w: 72, h: 64, changed: true } },
    { id: "open", component: "Button", props: { label: "Open in a new tab", variant: "primary", action: { event: { name: "open_artifact" } } } },
  ],
});

describe("run workspace", () => {
  it("highlights the running step and keeps the harness log beside it", () => {
    render(<RunWorkspace surfaces={[workflow]} messages={[{ id: "m", text: "Gemini 4 Neon is planning the workflow. This run is simulated." }]} prompt="Kanithanj" onAction={() => {}} />);
    expect(document.querySelector('[data-step="planning"]')?.getAttribute("data-status")).toBe("running");
    expect(document.querySelector('[data-step="planning"]')?.getAttribute("aria-current")).toBe("step");
    expect(screen.getByRole("complementary", { name: "Harness log" }).textContent).toMatch(/simulated/);
  });

  it("shows a plain before-and-after diff and the affected area on the built page", async () => {
    const user = userEvent.setup();
    render(<RunWorkspace surfaces={[workflow, decisions, preview]} messages={[]} prompt="Kanithanj shortlist" full onAction={() => {}} />);
    await user.click(screen.getByRole("radio", { name: "Decisions" }));
    expect(screen.getByText("A person signs it before it is sent.")).toBeTruthy();
    expect(screen.getByText(/The shortlist is sent when the run finishes/)).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: "Built page" }));
    expect(screen.getByText(/This area changed/)).toBeTruthy();
    expect(screen.getByText("A person signs it before it is sent.")).toBeTruthy();
    expect(document.querySelector("pre")?.className ?? "").not.toMatch(/language-|hljs|shiki/);
    await user.click(screen.getByRole("switch", { name: "Plain diff" }));
    expect(screen.queryByText("A person signs it before it is sent.")).toBeNull();
    await user.click(screen.getByRole("switch", { name: "Affected area" }));
    expect(screen.queryByText(/This area changed/)).toBeNull();
    expect(screen.getByRole("button", { name: "Open in a new tab" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open pull requests" }).getAttribute("href")).toBe("https://github.com/p10ns11y/visualizer/pulls");
  });

  it("an agent can find the prompt, the run control, and the preview switches", () => {
    const agent = createAgent();
    render(
      <>
        <PromptBox value="A shortlist for Kanithanj" onValueChange={() => {}} onRun={() => {}} />
        <RunWorkspace
          surfaces={[
            surface({
              type: "A2UI_SURFACE",
              surfaceId: "workflow",
              rootId: "done",
              nodes: [{ id: "done", component: "Step", props: { label: "Done", status: "done", role: "visual", target: "Gemini 4 Neon" } }],
            }),
            decisions,
            preview,
          ]}
          messages={[]}
          prompt="Kanithanj"
          onAction={() => {}}
        />
      </>,
    );
    const names = JSON.stringify(agent.snapshot());
    expect(names).toMatch(/Prompt/);
    expect(names).toMatch(/Run/);
    expect(names).toMatch(/Plain diff/);
    expect(names).toMatch(/Affected area/);
  });
});
