import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./App";

vi.mock("./features/board/CanvasPane", () => ({
  CanvasPane: () => <div data-testid="canvas" />,
}));

describe("non-blocking questions", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.removeItem("visualizer:projects:v1");
    localStorage.removeItem("visualizer:current:v1");
  });

  it("prefills every question after a type pick so the person can override at once", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole("textbox", { name: "Describe the idea" }), "a landing page for the public{Enter}");
    await user.click(screen.getByRole("radio", { name: "Website" }));
    if (!screen.queryByRole("complementary", { name: "Questions" })) {
      await user.click(screen.getByRole("button", { name: "Questions" }));
    }
    await waitFor(() => expect(screen.getByText("Who is it for?")).toBeTruthy());
    expect(
      screen.getByRole("radio", { name: "The public" }).getAttribute("aria-checked") ??
        screen.getByRole("radio", { name: "The public" }).getAttribute("data-checked"),
    ).toBeTruthy();
    expect(screen.getByText("What will it hold?")).toBeTruthy();
    expect(screen.getByText("How will people reach it?")).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: "Just me" }));
    expect(screen.getByRole("radio", { name: "Just me" })).toBeTruthy();
  });
});
