import { validateSurface } from "@p10ns11y/sdk";
import { createAgent } from "@ui-sdk/react/agent";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import fc from "fast-check";
import { vi } from "vite-plus/test";
import { iframeSandboxIsScriptsOnly } from "./features/board/AppPreview";
import { ARTIFACT_SANDBOX, PromptBox, RunWorkspace, HarnessPicker } from "./features/runner/RunWorkspace";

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
    {
      id: "planning",
      component: "Step",
      props: { label: "Planning", status: "running", role: "visual", target: "Gemini 4 Neon" },
    },
    {
      id: "coding",
      component: "Step",
      props: { label: "Coding", status: "pending", role: "engineering", target: "Grok 4.7" },
    },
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
    {
      id: "open",
      component: "Button",
      props: { label: "Open in a new tab", variant: "primary", action: { event: { name: "open_artifact" } } },
    },
  ],
});

describe("run workspace", () => {
  it("highlights the running step and keeps the harness log beside it", () => {
    render(
      <RunWorkspace
        surfaces={[workflow]}
        messages={[{ id: "m", text: "Gemini 4 Neon is planning the workflow. This run is simulated." }]}
        prompt="Kanithanj"
        onAction={() => {}}
      />,
    );
    expect(document.querySelector('[data-step="planning"]')?.getAttribute("data-status")).toBe("running");
    expect(document.querySelector('[aria-label="Workflow"]')?.getAttribute("data-edges")).toBeNull();
    expect(document.querySelector('[data-step="planning"]')?.getAttribute("aria-current")).toBe("step");
    expect(screen.getByRole("complementary", { name: "Harness log" }).textContent).toMatch(/simulated/);
    expect(screen.getByRole("list", { name: "Harness log entries" }).getAttribute("tabindex")).toBe("0");
  });

  it("keeps the harness log keyboard reachable for generated message lists", () => {
    fc.assert(
      fc.property(fc.array(fc.string({ minLength: 1, maxLength: 24 }), { minLength: 1, maxLength: 6 }), (texts) => {
        const { unmount } = render(
          <RunWorkspace
            surfaces={[workflow]}
            messages={texts.map((text, index) => ({ id: `m${index}`, text }))}
            prompt="Kanithanj"
            onAction={() => {}}
          />,
        );
        const log = screen.getByRole("list", { name: "Harness log entries" });
        const reachable = log.getAttribute("tabindex") === "0";
        unmount();
        return reachable;
      }),
    );
  });

  it("shows a failed step and the edges between plan steps", () => {
    render(
      <RunWorkspace
        surfaces={[
          surface({
            type: "A2UI_SURFACE",
            surfaceId: "workflow",
            rootId: "root",
            nodes: [
              { id: "root", component: "Column", props: { children: ["graph"] } },
              {
                id: "graph",
                component: "Graph",
                props: {
                  children: ["step-0", "step-1", "step-2"],
                  edges: [
                    { from: "step-0", to: "step-1" },
                    { from: "step-1", to: "step-2" },
                  ],
                },
              },
              {
                id: "step-0",
                component: "Step",
                props: { label: "Plan", status: "done", role: "engineering", target: "Grok 4.7" },
              },
              {
                id: "step-1",
                component: "Step",
                props: { label: "Build", status: "failed", role: "engineering", target: "Grok 4.7" },
              },
              {
                id: "step-2",
                component: "Step",
                props: { label: "Review", status: "pending", role: "engineering", target: "Grok 4.7" },
              },
            ],
          }),
        ]}
        messages={[]}
        prompt="Kanithanj"
        onAction={() => {}}
      />,
    );
    expect(screen.getByRole("heading", { name: "Build" }).closest("article")?.textContent).toMatch(/Failed/);
    expect(document.querySelector('[aria-label="Workflow"]')?.getAttribute("data-edges")).toBe(
      "step-0>step-1 step-1>step-2",
    );
    expect(screen.queryByText("Skill selection")).toBeNull();
  });

  it("shows a plain before-and-after diff and the affected area on the built page", async () => {
    const user = userEvent.setup();
    render(
      <RunWorkspace
        surfaces={[workflow, decisions, preview]}
        messages={[]}
        prompt="Kanithanj shortlist"
        full
        onAction={() => {}}
      />,
    );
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
    expect(screen.getByRole("link", { name: "Open pull requests" }).getAttribute("href")).toBe(
      "https://github.com/p10ns11y/visualizer/pulls",
    );
  });

  it("opens Artifact HTML in a scripts-only sandbox and never a loopback blob popup", async () => {
    const user = userEvent.setup();
    const open = vi.fn();
    const createObjectURL = vi.fn(() => "blob:http://127.0.0.1:4317/artifact");
    vi.stubGlobal("open", open);
    vi.stubGlobal("URL", { ...URL, createObjectURL, revokeObjectURL: vi.fn() });
    render(
      <RunWorkspace
        surfaces={[workflow, decisions, preview]}
        messages={[]}
        prompt="Kanithanj shortlist"
        full
        onAction={() => {}}
      />,
    );
    await user.click(screen.getByRole("radio", { name: "Built page" }));
    const previewFrame = screen.getByTitle("Kanithanj");
    expect(previewFrame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(previewFrame.getAttribute("sandbox")).not.toContain("allow-same-origin");
    await user.click(screen.getByRole("button", { name: "Open in a new tab" }));
    const viewer = await screen.findByTitle("Built page preview");
    expect(viewer.tagName).toBe("IFRAME");
    expect(viewer.getAttribute("sandbox")).toBe("allow-scripts");
    expect(viewer.getAttribute("srcdoc") ?? viewer.getAttribute("srcDoc")).toContain("Kanithanj");
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(screen.queryByTitle("Built page preview")).toBeNull();
    vi.unstubAllGlobals();
  });

  it("keeps Artifact HTML on the scripts-only sandbox for every extra token", () => {
    expect(iframeSandboxIsScriptsOnly(ARTIFACT_SANDBOX)).toBe(true);
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom("allow-same-origin", "allow-top-navigation", "allow-popups", "allow-forms")),
        (extra) => {
          const sandbox = [ARTIFACT_SANDBOX, ...extra].join(" ");
          return extra.length === 0
            ? iframeSandboxIsScriptsOnly(sandbox)
            : iframeSandboxIsScriptsOnly(sandbox) === false;
        },
      ),
    );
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
              nodes: [
                {
                  id: "done",
                  component: "Step",
                  props: { label: "Done", status: "done", role: "visual", target: "Gemini 4 Neon" },
                },
              ],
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

  it("renders arbitrary validated A2UI surfaces, routes their actions, and filters invalid ones", async () => {
    const user = userEvent.setup();
    const received: { surfaceId: string; name: string; context: Record<string, unknown> }[] = [];
    const customForm = surface({
      type: "A2UI_SURFACE",
      surfaceId: "deploy-config",
      rootId: "root",
      dataModel: { target: "staging", canary: false },
      nodes: [
        { id: "root", component: "Column", props: { children: ["title", "controls", "apply"] } },
        { id: "title", component: "Text", props: { text: { path: "/target" }, variant: "h3" } },
        { id: "controls", component: "Row", props: { children: ["canary"] } },
        {
          id: "canary",
          component: "Switch",
          props: { label: "Canary rollout", checked: { path: "/canary" } },
        },
        {
          id: "apply",
          component: "Button",
          props: {
            label: "Save target",
            variant: "primary",
            action: {
              event: { name: "save_target", context: { target: { path: "/target" }, canary: { path: "/canary" } } },
            },
          },
        },
      ],
    });
    const invalidSurface = {
      surfaceId: "broken-surface",
      rootId: "missing-root",
      nodes: [{ id: "x", component: "Text", props: { id: "x", text: "Should not render", variant: "body" } }],
    } as unknown as ReturnType<typeof surface>;

    render(
      <RunWorkspace
        surfaces={[customForm, invalidSurface]}
        turns={[
          {
            index: 1,
            prompt: "Prepare rollout",
            messages: [],
            surfaces: [
              surface({
                type: "A2UI_SURFACE",
                surfaceId: "turn-summary",
                rootId: "note",
                nodes: [{ id: "note", component: "Text", props: { text: "Archived surface note", variant: "body" } }],
              }),
            ],
          },
        ]}
        messages={[]}
        prompt="Deploy settings"
        onAction={(action, surfaceId) => received.push({ surfaceId, name: action.name, context: action.context })}
      />,
    );

    expect(screen.getByText("Archived surface note")).toBeTruthy();
    expect(document.querySelector('[data-surface="deploy-config"]')).toBeTruthy();
    expect(screen.getByRole("heading", { name: "staging" })).toBeTruthy();
    expect(screen.queryByText("Should not render")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Root missing-root is missing.");
    expect(screen.queryByText("The graph appears when the run starts.")).toBeNull();

    await user.click(screen.getByRole("switch", { name: "Canary rollout" }));
    await user.click(screen.getByRole("button", { name: "Save target" }));
    expect(received).toEqual([
      { surfaceId: "deploy-config", name: "save_target", context: { target: "staging", canary: true } },
    ]);
  });

  it("renders role routing ownership sentences without a leading period before ACP", () => {
    render(<HarnessPicker cards={[]} onStart={() => {}} />);
    const visualRow = screen.getByText(/Workflow graph, canvas rendering, and the affected-area diagram/);
    expect(visualRow.textContent).toBe(
      "Workflow graph, canvas rendering, and the affected-area diagram. ACP when gemini is on this machine and signed in.",
    );
    expect(visualRow.textContent).not.toMatch(/^\.\s*ACP/);
  });
});
