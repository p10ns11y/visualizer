import { render, screen } from "@testing-library/react";
import { validateSurface } from "@p10ns11y/sdk";
import { StrictMode } from "react";
import { SurfaceView } from "./features/runner/SurfaceView";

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
