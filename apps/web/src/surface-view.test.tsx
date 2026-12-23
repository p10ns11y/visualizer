import { validateSurface } from "@p10ns11y/sdk";
import { createAgent } from "@ui-sdk/react/agent";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { SurfaceView, type SurfaceAction } from "./features/runner/SurfaceView";

const result = validateSurface({
  type: "A2UI_SURFACE",
  surfaceId: "plan",
  rootId: "root",
  nodes: [
    { id: "root", component: "Column", props: { children: ["note", "ask", "diff"] } },
    { id: "note", component: "Text", props: { text: "Touches one file", variant: "caption" } },
    {
      id: "ask",
      component: "Approval",
      props: { requestId: "p1", kind: "edit", title: "Edit README.md", detail: "README.md lines 1-9" },
    },
    { id: "diff", component: "Diff", props: { path: "README.md", added: 3, removed: 1 } },
  ],
});
if (!result.ok) throw new Error(result.detail);
const surface = result.surface;

function mustSurface(raw: unknown) {
  const res = validateSurface(raw);
  if (!res.ok) throw new Error(res.detail);
  return res.surface;
}

describe("surface view by device role", () => {
  it("draws every part, with detail, on desktop", () => {
    render(<SurfaceView surface={surface} deviceRole="desktop" onAction={() => {}} />);
    expect(screen.getByText("Touches one file")).toBeTruthy();
    expect(screen.getByText("README.md lines 1-9")).toBeTruthy();
    expect(screen.getByText("+3")).toBeTruthy();
  });

  it("drops what mobile does not support, and draws the compact variant", () => {
    const { container } = render(<SurfaceView surface={surface} deviceRole="mobile" onAction={() => {}} />);
    expect(container.querySelector('[data-variant="compact"]')).toBeTruthy();
    // Diff declares no mobile role, so it is left out.
    expect(screen.queryByText("+3")).toBeNull();
    expect(screen.queryByText("README.md lines 1-9")).toBeNull();
    expect(screen.queryByText("Touches one file")).toBeNull();
    // The ask, its spoken label and both answers stay.
    expect(screen.getByRole("group", { name: /The agent asks to edit: Edit README\.md/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Allow: Edit README.md" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Decline: Edit README.md" })).toBeTruthy();
  });

  it("keeps the children when the tree renders twice", () => {
    render(
      <StrictMode>
        <SurfaceView surface={surface} deviceRole="desktop" onAction={() => {}} />
      </StrictMode>,
    );
    expect(screen.getByText("Touches one file")).toBeTruthy();
    expect(screen.getByText("+3")).toBeTruthy();
  });
});

describe("reactive dataModel bindings and interactive A2UI controls", () => {
  const interactive = mustSurface({
    type: "A2UI_SURFACE",
    surfaceId: "deploy-form",
    rootId: "root",
    dataModel: {
      form: {
        title: "v1.0",
        notes: "Initial release",
        env: "staging",
        dryRun: true,
        section: "config",
      },
    },
    nodes: [
      { id: "root", component: "Column", props: { children: ["header-row", "tabs", "submit"] } },
      { id: "header-row", component: "Row", props: { gap: 2, children: ["live-title", "live-env"] } },
      { id: "live-title", component: "Text", props: { text: { path: "/form/title" }, variant: "h3" } },
      { id: "live-env", component: "Text", props: { text: { path: "/form/env" }, variant: "caption" } },
      {
        id: "tabs",
        component: "Tabs",
        props: {
          label: "Deployment tabs",
          value: { path: "/form/section" },
          tabs: [
            { value: "config", label: "Config", child: "config-grid" },
            { value: "notes", label: "Notes", child: "notes-field" },
          ],
          action: { event: { name: "switch_tab" } },
        },
      },
      {
        id: "config-grid",
        component: "Grid",
        props: { columns: 2, gap: 3, children: ["title-field", "env-select", "dry-run"] },
      },
      {
        id: "title-field",
        component: "Field",
        props: {
          label: "Release name",
          value: { path: "/form/title" },
          description: "Bound live to the header.",
          action: { event: { name: "edit_title" } },
        },
      },
      {
        id: "notes-field",
        component: "Field",
        props: {
          label: "Release notes",
          value: { path: "/form/notes" },
          multiline: true,
        },
      },
      {
        id: "env-select",
        component: "Select",
        props: {
          label: "Target environment",
          value: { path: "/form/env" },
          options: [
            { value: "staging", label: "Staging" },
            { value: "production", label: "Production" },
          ],
          action: { event: { name: "pick_env" } },
        },
      },
      {
        id: "dry-run",
        component: "Switch",
        props: {
          label: "Dry run",
          checked: { path: "/form/dryRun" },
          action: { event: { name: "toggle_dry_run" } },
        },
      },
      {
        id: "submit",
        component: "Button",
        props: {
          label: "Apply config",
          variant: "primary",
          action: {
            event: {
              name: "apply_config",
              context: {
                title: { path: "/form/title" },
                env: { path: "/form/env" },
                dryRun: { path: "/form/dryRun" },
              },
            },
          },
        },
      },
    ],
  });

  it("resolves live dataModel bindings across Text, Field, Select, Switch, Tabs, Row, Grid, and Button", async () => {
    const user = userEvent.setup();
    const actions: SurfaceAction[] = [];
    const changes: [string, unknown][] = [];
    const { rerender } = render(
      <SurfaceView
        surface={interactive}
        onAction={(a) => actions.push(a)}
        onDataModelChange={(path, value) => changes.push([path, value])}
      />,
    );

    expect(screen.getByRole("heading", { name: "v1.0" })).toBeTruthy();
    expect(screen.getByText("staging", { selector: "p" })).toBeTruthy();
    expect(screen.getByText("Bound live to the header.")).toBeTruthy();

    const input = screen.getByRole("textbox", { name: "Release name" });
    await user.clear(input);
    await user.type(input, "v2.0");
    expect(screen.getByRole("heading", { name: "v2.0" })).toBeTruthy();

    const dryRun = screen.getByRole("switch", { name: "Dry run" });
    expect(dryRun.getAttribute("aria-checked")).toBe("true");
    await user.click(dryRun);
    expect(dryRun.getAttribute("aria-checked")).toBe("false");

    const envTrigger = screen.getByRole("combobox", { name: "Target environment" });
    await user.click(envTrigger);
    await user.click(screen.getByRole("option", { name: "Production", hidden: true }));
    expect(screen.getByText("production", { selector: "p" })).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Notes" }));
    expect(screen.getByRole("textbox", { name: "Release notes" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Apply config" }));
    expect(actions.at(-1)).toEqual({
      name: "apply_config",
      context: { title: "v2.0", env: "production", dryRun: false },
    });
    expect(changes.some(([p, v]) => p === "/form/dryRun" && v === false)).toBe(true);
    expect(changes.some(([p, v]) => p === "/form/env" && v === "production")).toBe(true);
    expect(changes.some(([p, v]) => p === "/form/section" && v === "notes")).toBe(true);

    // Server dataModel update propagates into bound Text and controls immediately.
    rerender(
      <SurfaceView
        surface={{
          ...interactive,
          dataModel: { form: { title: "v3.0-rc1", notes: "Updated", env: "staging", dryRun: true, section: "config" } },
        }}
        onAction={(a) => actions.push(a)}
      />,
    );
    expect(screen.getByRole("heading", { name: "v3.0-rc1" })).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Dry run" }).getAttribute("aria-checked")).toBe("true");
  });

  it("exposes interactive controls to createAgent and collapses Grid on mobile", () => {
    const agent = createAgent();
    const { container } = render(<SurfaceView surface={interactive} deviceRole="mobile" onAction={() => {}} />);
    const grid = container.querySelector('[data-slot="grid"]');
    expect(grid?.className).toContain("grid-cols-1");
    expect(grid?.className).not.toContain("sm:grid-cols-2");

    const snap = JSON.stringify(agent.snapshot());
    expect(snap).toMatch(/Release name/);
    expect(snap).toMatch(/Target environment/);
    expect(snap).toMatch(/Dry run/);
    expect(snap).toMatch(/Apply config/);
  });
});
