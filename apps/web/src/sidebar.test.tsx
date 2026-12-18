import { render, screen } from "@testing-library/react";
import type { Handoff } from "@p10ns11y/sdk";
import { HandoffSummary } from "./features/board/QuestionsSidebar";

const handoff: Handoff = {
  model: "unset",
  answers: { what: "webApp", who: "team", hold: "records" },
  open: ["auth"],
  design: { settled: [] },
  template: "webApp",
  tools: [],
  sheets: [
    {
      id: "app",
      kind: "app",
      title: "App",
      items: [{ id: "f1", sheet: "app", kind: "frame", x: 0, y: 0, text: "Sign in" }],
    },
  ],
  screens: [{ id: "f1", sheet: "app", title: "Sign in", contents: [] }],
};

describe("handoff summary", () => {
  it("reads in plain words, with no JSON keys on show", () => {
    render(<HandoffSummary handoff={handoff} />);
    expect(screen.getByText("Web app")).toBeTruthy();
    expect(screen.getByText("Who is it for?")).toBeTruthy();
    expect(screen.getByText("A team")).toBeTruthy();
    expect(screen.getByText("Records")).toBeTruthy();
    expect(screen.getByText(/App: 1 item/)).toBeTruthy();
    expect(screen.getByText(/1 screen: Sign in/)).toBeTruthy();
    expect(screen.getByText("Still open: Do people need an account?")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/"settled"|"model"|unset/);
  });
});
